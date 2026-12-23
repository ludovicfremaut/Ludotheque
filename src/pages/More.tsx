import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { collectionStats, exportCsv, lastMonths, localDay, plural } from '../core';
import { download } from '../services/image';
import { store, useStore, type State } from '../services/store';
import { DEFAULT_LUMO_ENDPOINT, resolveLumoEndpoint } from '../services/lumoClient';
import { ask, Cover, Empty, GameCard, GameRow, toast } from '../ui/components';
import { Pager, Shelf, useIsMobile, usePaged } from '../ui/paging';

const LINKS = [
  ['/ce-soir', '✨', 'Ce soir on joue', 'Suggestions avec score de correspondance'],
  ['/ajouter', '➕', 'Ajouter un jeu', 'Saisie, code-barres, photo, CSV'],
  ['/envies', '💜', 'Liste d’envies', 'Les jeux qui vous font de l’œil'],
  ['/prets', '🤝', 'Prêts', 'Qui a emprunté quoi'],
  ['/stats', '📈', 'Statistiques', 'Parties, champions, répartition'],
  ['/reglages', '⚙️', 'Réglages', 'Profil, Lumo IA, sauvegarde'],
];

export default function More() {
  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Plus</h1>
      <div className="stack" style={{ gap: 10 }}>
        {LINKS.map(([to, i, t, d]) => (
          <Link key={to} to={to} className="glass card row" style={{ textDecoration: 'none', flexWrap: 'nowrap' }}>
            <span style={{ fontSize: '1.6rem' }}>{i}</span>
            <div className="grow">
              <b>{t}</b>
              <p className="faint">{d}</p>
            </div>
            <span className="faint">›</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Wishlist() {
  const all = useStore((s) => s.games);
  const wish = all.filter((g) => g.status === 'wishlist' || g.status === 'preordered');
  const { page, pages, slice, setPage } = usePaged('envies', wish, useIsMobile() ? 12 : 24);
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Envies</span>
        <h1>Liste d’envies</h1>
      </div>
      {wish.length ? (
        <>
          <div className="grid">
            {slice.map((g) => (
              <GameCard key={g.id} game={g} />
            ))}
          </div>
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), window.scrollTo({ top: 0 }))} />
        </>
      ) : (
        <Empty icon="💜" title="Aucune envie pour l’instant">
          <p className="faint">Ajoutez un jeu avec le statut « Liste d’envies », ou piochez dans les nouveautés de Lumo.</p>
          <Link to="/lumo" className="btn">
            Voir les nouveautés
          </Link>
        </Empty>
      )}
    </div>
  );
}

export function Loans() {
  const loans = useStore((s) => s.loans);
  const games = useStore((s) => s.games);
  const active = loans.filter((l) => !l.returnedAt);
  const past = loans.filter((l) => l.returnedAt);
  const history = usePaged('prets', past, 10);
  const g = (id: string) => games.find((x) => x.id === id);
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Prêts</span>
        <h1>Jeux prêtés</h1>
      </div>
      {active.length ? (
        <div className="glass" style={{ padding: 8 }}>
          {active.map((l) => {
            const game = g(l.gameId);
            if (!game) return null;
            const days = Math.floor((Date.now() - new Date(l.since).getTime()) / 86_400_000);
            return (
              <div key={l.id} className="row" style={{ paddingRight: 8 }}>
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <GameRow game={game} right={<span className={`tag ${days > 30 ? 'amber' : ''}`}>{l.borrower} · {days} j</span>} />
                </div>
                <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => (store.giveBack(l.id), toast('Retour enregistré'))}>
                  Rendu
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty icon="🤝" title="Aucun jeu prêté">
          <p className="faint">Depuis la fiche d’un jeu, touchez « Prêter » pour suivre qui l’a emprunté.</p>
        </Empty>
      )}
      {past.length > 0 && (
        <section className="glass card stack">
          <h3>Historique</h3>
          <table className="table">
            <tbody>
              {history.slice.map((l) => (
                <tr key={l.id}>
                  <td>{g(l.gameId)?.name}</td>
                  <td className="faint">{l.borrower}</td>
                  <td className="faint">rendu le {new Date(l.returnedAt!).toLocaleDateString('fr-FR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager compact page={history.page} pages={history.pages} onChange={history.setPage} />
        </section>
      )}
    </div>
  );
}

export function Stats() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const s = collectionStats(games, plays);
  const maxFam = Math.max(1, ...s.families.map((f) => f.count));
  const months = new Map<string, number>();
  for (const p of plays) {
    const k = localDay(new Date(p.date)).slice(0, 7);
    months.set(k, (months.get(k) ?? 0) + 1);
  }
  const recentMonths = lastMonths(6).map((d) => {
    const k = localDay(d).slice(0, 7);
    return { k, label: d.toLocaleDateString('fr-FR', { month: 'short' }), n: months.get(k) ?? 0 };
  });
  const maxM = Math.max(1, ...recentMonths.map((m) => m.n));

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Statistiques</span>
        <h1>Votre vie ludique</h1>
      </div>
      <div className="stats">
        <div className="glass stat">
          <b>{s.owned}</b>
          <span>jeux</span>
        </div>
        <div className="glass stat">
          <b>{s.plays}</b>
          <span>parties</span>
        </div>
        <div className="glass stat">
          <b>{s.hours} h</b>
          <span>de jeu</span>
        </div>
        <div className="glass stat">
          <b>{s.owned ? Math.round((1 - s.neverPlayed.length / s.owned) * 100) : 0}%</b>
          <span>de la collection jouée</span>
        </div>
      </div>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="glass card stack">
          <h3>Parties par mois</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, alignItems: 'end', height: 160 }}>
            {recentMonths.map((m) => (
              <div key={m.k} className="stack" style={{ gap: 6, alignItems: 'center', height: '100%', justifyContent: 'end' }}>
                <span className="faint">{m.n || ''}</span>
                <div style={{ width: '100%', height: `${(m.n / maxM) * 100}%`, minHeight: 4, borderRadius: 8, background: 'linear-gradient(180deg, var(--teal), var(--violet-2))' }} />
                <span className="faint">{m.label}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="glass card stack">
          <h3>Répartition par type (classement auto)</h3>
          {s.families.map((f) => (
            <div key={f.key} className="stack" style={{ gap: 4 }}>
              <div className="row between">
                <span>{f.label}</span>
                <span className="faint">{f.count}</span>
              </div>
              <div className="bar">
                <i style={{ width: `${(f.count / maxFam) * 100}%` }} />
              </div>
            </div>
          ))}
        </section>
        <section className="glass card stack">
          <h3>Les plus joués</h3>
          {s.topPlayed.length ? (
            s.topPlayed.map(({ game, count }) => <GameRow key={game.id} game={game} right={<b>{count}×</b>} />)
          ) : (
            <p className="faint">Notez vos parties pour voir apparaître le podium.</p>
          )}
        </section>
        <section className="glass card stack">
          <h3>🏆 Champions</h3>
          {s.champions.length ? (
            <table className="table">
              <tbody>
                {s.champions.map(([name, n], i) => (
                  <tr key={name}>
                    <td>{['🥇', '🥈', '🥉', '4', '5'][i]}</td>
                    <td>{name}</td>
                    <td className="faint">{plural(n, 'victoire')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="faint">Indiquez le gagnant de vos parties.</p>
          )}
          {s.neverPlayed.length > 0 && (
            <>
              <h3>Jamais joués ({s.neverPlayed.length})</h3>
              <Shelf id="jamais-joues" min={110}>
                {s.neverPlayed.map((g) => (
                  <Link key={g.id} to={`/jeu/${g.id}`} style={{ textDecoration: 'none' }}>
                    <Cover game={g} />
                    <span className="faint shelf-name">{g.name}</span>
                  </Link>
                ))}
              </Shelf>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function Settings() {
  const settings = useStore((s) => s.settings);
  const state = useStore((s) => s);
  const [name, setName] = useState(settings.playerName);
  const [endpoint, setEndpoint] = useState(settings.lumoEndpoint);
  const [testing, setTesting] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const test = async () => {
    setTesting('Test en cours…');
    try {
      const r = await fetch(resolveLumoEndpoint(endpoint).replace(/\/$/, ''), { method: 'GET' });
      const d = await r.json();
      setTesting(d?.name === 'Lumo' ? '✅ Lumo répond' : '⚠️ Réponse inattendue');
    } catch {
      setTesting('❌ Injoignable');
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Réglages</span>
        <h1>Réglages</h1>
      </div>
      <section className="glass card stack">
        <h3>Profil</h3>
        <label className="field">
          Votre prénom
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => store.updateSettings({ playerName: name })} />
        </label>
        <label className="field">
          Partenaires de jeu habituels (séparés par des virgules)
          <input className="input" defaultValue={settings.friends.join(', ')} onBlur={(e) => store.updateSettings({ friends: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
        </label>
      </section>
      <section className="glass card stack">
        <h3>🔮 Lumo IA (gratuite)</h3>
        <p className="faint">
          {DEFAULT_LUMO_ENDPOINT ? 'Lumo est branché par défaut sur son IA gratuite (Cloudflare Workers AI) : nouveautés Philibert en direct et reconnaissance des boîtes en photo. Laissez le champ vide pour garder ce service, ou collez l’adresse de votre propre Worker.' : 'Sans réglage, Lumo fonctionne hors ligne. Pour les nouveautés Philibert en direct et la reconnaissance des boîtes en photo, déployez le Worker gratuit fourni (dossier worker/, Cloudflare Workers AI, aucune clé API) et collez son adresse ici.'}
        </p>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input className="input" placeholder={DEFAULT_LUMO_ENDPOINT || 'https://ludotheque-lumo.votre-compte.workers.dev'} value={endpoint} onChange={(e) => setEndpoint(e.target.value)} />
          <button
            className="btn primary"
            onClick={() => {
              store.updateSettings({ lumoEndpoint: endpoint.trim() });
              toast(endpoint.trim() ? 'Lumo connecté' : DEFAULT_LUMO_ENDPOINT ? 'Lumo utilise le service par défaut' : 'Lumo repasse hors ligne');
            }}
          >
            Enregistrer
          </button>
        </div>
        {resolveLumoEndpoint(endpoint) && (
          <button className="btn sm" style={{ width: 'fit-content' }} onClick={test}>
            Tester la connexion
          </button>
        )}
        {testing && <p className="faint">{testing}</p>}
      </section>
      <section className="glass card stack">
        <h3>Sauvegarde & export</h3>
        <p className="faint">Vos données sont stockées uniquement sur cet appareil. Exportez-les régulièrement.</p>
        <div className="row">
          <button className="btn" onClick={() => download(`ludotheque-${localDay()}.csv`, exportCsv(state.games), 'text/csv;charset=utf-8')}>
            📄 Exporter en CSV
          </button>
          <button
            className="btn"
            onClick={() => {
              const { ready: _r, ...data } = state as State;
              download(`ludotheque-sauvegarde-${localDay()}.json`, JSON.stringify(data, null, 1), 'application/json');
            }}
          >
            💾 Sauvegarde complète (JSON)
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            ♻️ Restaurer une sauvegarde
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const data = JSON.parse(await f.text());
                if (!Array.isArray(data.games)) throw new Error();
                if (await ask(`Remplacer la ludothèque actuelle par cette sauvegarde (${data.games.length} jeux) ?`)) {
                  store.replaceAll(data);
                  toast('Sauvegarde restaurée');
                }
              } catch {
                toast('Fichier de sauvegarde invalide');
              }
            }}
          />
        </div>
      </section>
      <section className="glass card stack">
        <h3>Zone sensible</h3>
        <div className="row">
          <button className="btn" onClick={async () => (await ask('Charger la collection de démo ? Vos jeux actuels seront remplacés.')) && store.loadDemo()}>
            ✨ Charger la démo
          </button>
          <button className="btn danger" onClick={async () => { if (await ask('Tout effacer ? Cette action est irréversible.')) { store.replaceAll({}); toast('Ludothèque vidée'); } }}>
            🗑 Tout effacer
          </button>
        </div>
      </section>
    </div>
  );
}
