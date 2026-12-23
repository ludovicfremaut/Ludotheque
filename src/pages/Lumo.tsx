import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import releasesJson from '../data/releases.json';
import { atHome, buyLinks, durationLabel, plural, playersLabel, uid, slugify, collectionStats, describeCriteria, draw, fold, parseQuery, suggest, daysSince, lastPlayed, type Game, type Loan, type Play, type Release } from '../core';
import { chat, useAi } from '../services/ai';
import { ConsentError } from '../services/consent';
import { fetchNews, LUMO_ENDPOINT, reportAnswer, type ChatMessage, type OnlineHit } from '../services/lumoClient';
import { useSession } from '../services/session';
import { store, useStore } from '../services/store';
import { ask, Cover, MiniMarkdown, toast } from '../ui/components';
import { Pager, usePaged } from '../ui/paging';

const releases = releasesJson as Release[];

/** Nouveautés du flux intégré triées selon les goûts de la collection. */
function rankReleases(games: Game[]) {
  const owned = new Set(games.map((g) => fold(g.name)));
  const taste = new Map<string, number>();
  for (const g of games) for (const c of g.categories) taste.set(fold(c), (taste.get(fold(c)) ?? 0) + 1);
  return releases
    .filter((r) => !owned.has(fold(r.name)))
    .map((r) => ({ r, s: r.tags.reduce((a, t) => a + (taste.get(fold(t)) ?? 0), 0) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.r);
}

/** Une nouveauté affichable : lue en direct chez Philibert, ou tirée de la sélection intégrée. */
interface NewsCard {
  name: string;
  url: string;
  minPlayers: number;
  maxPlayers: number;
  minDuration: number;
  maxDuration: number;
  age?: number;
  image?: string;
  ean?: string;
  year?: number;
  kind?: string;
  pitch?: string;
  tags: string[];
}
const fromRelease = (r: Release): NewsCard => ({ ...r, url: buyLinks(r.name)[0].url, minDuration: r.duration, maxDuration: r.duration });
const fromShop = (h: OnlineHit): NewsCard => ({ name: h.name, url: h.url!, image: h.image, ean: h.ean, age: h.age, minPlayers: h.minPlayers!, maxPlayers: h.maxPlayers!, minDuration: h.minDuration!, maxDuration: h.maxDuration ?? h.minDuration!, tags: [] });

function offlineAnswer(q: string, all: Game[], plays: Play[], loans: Loan[]): string {
  const games = atHome(all, loans);
  const { intent, criteria } = parseQuery(q);
  const owned = games.filter((g) => g.status === 'owned');
  if (!owned.length && intent !== 'news') return 'Votre étagère est vide pour l’instant. Ajoutez quelques jeux et je vous conseillerai !';
  switch (intent) {
    case 'help':
      return 'Demandez-moi par exemple :\n• « un jeu coop pour 3 en 45 minutes »\n• « surprends-moi, on est deux »\n• « quels jeux ressortir ? »\n• « quelles nouveautés acheter ? »\n• « mes stats »';
    case 'random': {
      const g = draw(games, criteria, 'equitable', plays);
      return g ? `🎲 Le hasard a choisi **${g.name}** ${criteria.players ? `(parfait à ${criteria.players})` : ''}. Bonne partie !` : 'Aucun jeu ne correspond, même le hasard sèche. Élargissez un peu ?';
    }
    case 'forgotten': {
      const list = owned
        .map((g) => ({ g, d: daysSince(lastPlayed(g.id, plays)) }))
        .sort((a, b) => b.d - a.d)
        .slice(0, 4);
      return `Ces jeux s’ennuient sur l’étagère :\n${list.map(({ g, d }) => `• **${g.name}** ${d === Infinity ? '(jamais joué !)' : `(${plural(Math.max(d, 0), 'jour')})`}`).join('\n')}`;
    }
    case 'stats': {
      const s = collectionStats(all, plays);
      return `📚 ${plural(s.owned, 'jeu', 'jeux')}, ${plural(s.plays, 'partie')}, environ ${s.hours} h de jeu.\n${s.topPlayed[0] ? `Le plus joué : **${s.topPlayed[0].game.name}** (${s.topPlayed[0].count} fois).\n` : ''}${s.champions[0] ? `Champion·ne toutes catégories : 🏆 ${s.champions[0][0]} (${plural(s.champions[0][1], 'victoire')}).` : ''}`;
    }
    case 'news': {
      const r = rankReleases(all).slice(0, 4);
      return `Voici des nouveautés qui collent à vos goûts :\n${r.map((x) => `• **${x.name}** (${x.minPlayers}-${x.maxPlayers} j., ${x.duration} min) : ${x.pitch} [Voir sur Philibert](${buyLinks(x.name)[0].url})`).join('\n')}`;
    }
    default: {
      const res = suggest(games, criteria, plays, 3);
      if (!res.length) return `Je ne trouve rien pour ${describeCriteria(criteria) || 'ces critères'}. Essayez avec un peu plus de temps ?`;
      const c = describeCriteria(criteria);
      return `${c ? `Pour ${c}, ` : ''}je vous propose :\n${res.map((s, i) => `${['🥇', '🥈', '🥉'][i]} **${s.game.name}** (${s.score}%) : ${s.reasons.slice(0, 2).join(', ').toLowerCase()}`).join('\n')}`;
    }
  }
}

export default function Lumo() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const endpoint = LUMO_ENDPOINT;
  const { engine } = useAi();
  const [messages, setMessages] = useSession<ChatMessage[]>('lumo:messages', [
    { role: 'assistant', content: 'Bonsoir, je suis **Lumo** 🔮, votre compagnon de table. Dites-moi combien vous êtes, le temps dont vous disposez, ou demandez-moi les nouveautés à acheter.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useSession('lumo:attente', false);
  const [live, setLive] = useSession<NewsCard[] | null>('lumo:nouveautes', null);
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(messages);
  useEffect(() => {
    if (seen.current === messages) return; // pas de saut à l'ouverture de l'écran
    seen.current = messages;
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);
  useEffect(() => {
    if (!endpoint || live) return;
    fetchNews(endpoint)
      .then((items) => items.length && setLive(items.map(fromShop)))
      .catch(() => undefined); // hors ligne : la sélection intégrée reste affichée
  }, [endpoint, live, setLive]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    let reply: string | null = null;
    let note = '';
    try {
      reply = await chat(next.slice(1), { games, plays, loans });
    } catch (e) {
      // Pas d'accord, plus de quota ou pas de réseau : le moteur intégré répond toujours.
      const why = (e as Error).message;
      note = e instanceof ConsentError ? 'Réponse sans IA. Vous pouvez l’activer dans les Réglages.' : /demain|patientez|Clé|compte|service IA/.test(why) ? why : 'Réponse sans IA : elle est injoignable pour l’instant.';
    }
    const ai = reply !== null;
    if (reply === null) {
      reply = offlineAnswer(text, games, plays, loans) + (note && `\n\n(${note})`);
      if (!note) await new Promise((r) => setTimeout(r, 450));
    }
    setMessages((m) => [...m, { role: 'assistant', content: reply, ai }]);
    setBusy(false);
  };

  const flag = async (i: number) => {
    if (!(await ask('Envoyer cette réponse de Lumo et votre question à l’équipe de l’app, pour qu’elle la corrige ?', { title: 'Signaler cette réponse', ok: 'Signaler' }))) return;
    try {
      await reportAnswer(endpoint, messages[i - 1]?.content ?? '', messages[i].content);
      setMessages((all) => all.map((m, j) => (j === i ? { ...m, ai: false } : m)));
      toast('Merci, la réponse est signalée');
    } catch {
      toast('Signalement impossible pour l’instant, réessayez');
    }
  };

  const owned = new Set(games.map((g) => fold(g.name)));
  const news = live?.filter((n) => !owned.has(fold(n.name))) ?? rankReleases(games).map(fromRelease);
  const { page, pages, slice, setPage } = usePaged('nouveautes', news, 6, live ? 'live' : 'local');
  const newsTop = useRef<HTMLElement>(null);
  const wish = (n: NewsCard) => {
    store.upsertGame({ id: `${slugify(n.name)}-${uid().slice(0, 4)}`, name: n.name, year: n.year, ean: n.ean, image: n.image, minPlayers: n.minPlayers, maxPlayers: n.maxPlayers, minDuration: n.minDuration, maxDuration: n.maxDuration, age: n.age, categories: n.tags, mechanics: [], description: n.pitch, status: 'wishlist', addedAt: new Date().toISOString() });
    toast(`${n.name} ajouté à vos envies 💜`);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <div className="lumo-avatar">🔮</div>
        <div>
          <span className="eyebrow">{{ own: 'Votre IA', phone: 'IA de votre téléphone · privée', server: 'IA connectée', none: 'Compagnon de table' }[engine]}</span>
          <h1>Lumo</h1>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))' }}>
        <section className="glass card stack">
          <div className="chat" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role === 'user' ? 'me' : 'lumo'}`}>
                <MiniMarkdown text={m.content} />
                {m.ai && endpoint && (
                  <button className="report" onClick={() => void flag(i)}>
                    ⚑ Signaler
                  </button>
                )}
              </div>
            ))}
            {busy && (
              <div className="bubble lumo typing" aria-label="Lumo réfléchit">
                <span />
                <span />
                <span />
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="row" style={{ gap: 6 }}>
            {['Un coop à 3 en 45 min', 'Surprends-moi, on est deux', 'Quelles nouveautés acheter ?', 'Quels jeux ressortir ?', 'Mes stats'].map((s) => (
              <button key={s} className="chip" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
          <form
            className="row"
            style={{ flexWrap: 'nowrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Demandez à Lumo…" aria-label="Message à Lumo" />
            <button className="btn primary" type="submit" disabled={busy}>
              Envoyer
            </button>
          </form>
          <p className="faint">
            {engine === 'none' ? 'Lumo répond sans IA.' : 'Lumo est une intelligence artificielle : il peut se tromper.'} <Link to="/reglages">Choisir l’IA</Link>
          </p>
        </section>

        <section className="stack" ref={newsTop} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">{live ? 'En direct de Philibert' : 'Sélection de Lumo'}</span>
              <h2>{live ? 'Nouveautés et sorties à venir' : 'Nouveautés pour vous'}</h2>
            </div>
          </div>
          {slice.map((n) => (
            <article key={n.url} className="glass release">
              <Cover game={n} />
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}>
                  <h3 style={{ minWidth: 0 }}>{n.name}</h3>
                  {n.year && <span className="tag teal">{n.year}</span>}
                </div>
                <span className="faint">
                  {n.kind && `${n.kind} · `}👥 {playersLabel(n.minPlayers, n.maxPlayers)} · ⏱ {durationLabel(n.minDuration, n.maxDuration)}
                  {n.age ? ` · ${n.age}+` : ''}
                </span>
                {n.pitch && (
                  <p className="muted" style={{ fontSize: '.92rem' }}>
                    {n.pitch}
                  </p>
                )}
                <div className="row" style={{ gap: 8 }}>
                  <a className="btn primary sm" href={n.url} target="_blank" rel="noopener noreferrer">
                    Philibert ↗
                  </a>
                  <button className="btn sm" onClick={() => wish(n)}>
                    💜 Envie
                  </button>
                </div>
              </div>
            </article>
          ))}
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), newsTop.current?.scrollIntoView({ block: 'start' }))} label="Pages de nouveautés" />
        </section>
      </div>
    </div>
  );
}
