/**
 * Compteurs de l'IA : partage équitable de l'IA et plafond de dépense à zéro euro.
 *
 * L'offre gratuite de Workers AI donne 10 000 « neurones » par jour pour TOUS les utilisateurs réunis.
 * On s'arrête un peu avant (rien n'est donc jamais facturé, même si le compte passe un jour sur une offre
 * payante) et on limite chaque personne pour que quelques-unes ne consomment pas la part de tout le monde.
 *
 * Aucune adresse IP n'est conservée : elle est hachée avec un sel aléatoire, renouvelé et effacé chaque jour.
 */
import { DurableObject } from 'cloudflare:workers';
import { neuronsOf, PERSON_LIMIT_MESSAGE, TOTAL_LIMIT_MESSAGE, verdict, dayOf, networkOf } from './quota-core';

export type Take = { ok: true; day: string; who: string } | { ok: false; error: string };

const REPORT_DAYS = 180;
const MAX_REPORTS = 2000;

/** Ce nom désigne les compteurs déjà enregistrés chez Cloudflare : le changer les perdrait. */
export class LumoCounter extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT, who TEXT, neurons REAL, PRIMARY KEY (day, who))');
    sql.exec('CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS signalements (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, question TEXT, reponse TEXT)');
  }

  private neurons(day: string, who: string) {
    return Number(this.ctx.storage.sql.exec('SELECT neurons FROM usage WHERE day = ? AND who = ?', day, who).toArray()[0]?.neurons ?? 0);
  }

  private add(day: string, who: string, n: number) {
    this.ctx.storage.sql.exec('INSERT INTO usage VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET neurons = max(0, neurons + excluded.neurons)', day, who, n);
  }

  /** Réserve `estimate` neurones avant l'appel à l'IA, ou refuse. */
  async take(ip: string, estimate: number, personLimit: number, totalLimit: number): Promise<Take> {
    const sql = this.ctx.storage.sql;
    const day = dayOf(new Date());
    let salt = sql.exec('SELECT salt FROM salts WHERE day = ?', day).toArray()[0]?.salt as string | undefined;
    if (!salt) {
      // Nouveau jour : les compteurs et le sel de la veille disparaissent.
      salt = crypto.randomUUID();
      sql.exec('DELETE FROM usage WHERE day <> ?', day);
      sql.exec('DELETE FROM salts');
      sql.exec('INSERT INTO salts VALUES (?, ?)', day, salt);
    }
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${networkOf(ip)}`));
    const who = [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const v = verdict({ person: this.neurons(day, who), total: this.neurons(day, 'total'), estimate, personLimit, totalLimit });
    if (v !== 'ok') return { ok: false, error: v === 'total' ? TOTAL_LIMIT_MESSAGE : PERSON_LIMIT_MESSAGE };
    this.add(day, who, estimate);
    this.add(day, 'total', estimate);
    return { ok: true, day, who };
  }

  /** Remplace l'estimation par la consommation réelle, une fois la réponse reçue. */
  settle(day: string, who: string, delta: number) {
    if (dayOf(new Date()) !== day) return;
    this.add(day, who, delta);
    this.add(day, 'total', delta);
  }

  /** Signalement d'une réponse de l'IA (règle Google Play et App Store). Lisible dans Cloudflare → Data Studio. */
  report(question: string, reponse: string) {
    const sql = this.ctx.storage.sql;
    const limit = new Date(Date.now() - REPORT_DAYS * 86_400_000).toISOString();
    sql.exec('DELETE FROM signalements WHERE date < ?', limit);
    sql.exec('INSERT INTO signalements (date, question, reponse) VALUES (?, ?, ?)', new Date().toISOString(), question, reponse);
    sql.exec('DELETE FROM signalements WHERE id <= (SELECT max(id) FROM signalements) - ?', MAX_REPORTS);
  }
}

export interface QuotaEnv {
  AI: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  COUNTER: DurableObjectNamespace<LumoCounter>;
  /** Neurones par personne et par jour. */
  PERSON_LIMIT?: string;
  /** Neurones par jour, tous utilisateurs réunis (l'offre gratuite en donne 10 000). */
  TOTAL_LIMIT?: string;
}

export class QuotaError extends Error {}

export const counterOf = (env: QuotaEnv) => env.COUNTER.get(env.COUNTER.idFromName('lumo'));

/** Appelle l'IA en respectant les quotas. Toutes les requêtes à Workers AI passent par ici. */
export async function runAi(env: QuotaEnv, ip: string, model: string, input: Record<string, unknown>, estimate: number): Promise<unknown> {
  const counter = counterOf(env);
  const slot = await counter.take(ip, estimate, Number(env.PERSON_LIMIT) || 1500, Number(env.TOTAL_LIMIT) || 9000);
  if (!slot.ok) throw new QuotaError(slot.error);
  let used = estimate; // en cas d'erreur, l'estimation reste comptée : le plafond ne peut pas être dépassé
  try {
    const out = await env.AI.run(model, input);
    used = neuronsOf(model, out) ?? estimate;
    return out;
  } finally {
    if (used !== estimate) await counter.settle(slot.day, slot.who, used - estimate);
  }
}
