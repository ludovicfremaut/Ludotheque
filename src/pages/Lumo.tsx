import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import releasesJson from '../data/releases.json';
import { buyLinks, uid, slugify, collectionStats, describeCriteria, draw, fold, parseQuery, suggest, daysSince, lastPlayed, type Game, type Play, type Release } from '../core';
import { askLumo, resolveLumoEndpoint, type ChatMessage } from '../services/lumoClient';
import { store, useStore } from '../services/store';
import { Cover, MiniMarkdown, toast } from '../ui/components';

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

function offlineAnswer(q: string, games: Game[], plays: Play[]): string {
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
      return `Ces jeux s’ennuient sur l’étagère :\n${list.map(({ g, d }) => `• **${g.name}** ${d === Infinity ? '(jamais joué !)' : `(${d} jours)`}`).join('\n')}`;
    }
    case 'stats': {
      const s = collectionStats(games, plays);
      return `📚 ${s.owned} jeux, ${s.plays} parties, environ ${s.hours} h de jeu.\n${s.topPlayed[0] ? `Le plus joué : **${s.topPlayed[0].game.name}** (${s.topPlayed[0].count} fois).\n` : ''}${s.champions[0] ? `Champion·ne toutes catégories : 🏆 ${s.champions[0][0]} (${s.champions[0][1]} victoires).` : ''}`;
    }
    case 'news': {
      const r = rankReleases(games).slice(0, 4);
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
  const endpoint = resolveLumoEndpoint(useStore((s) => s.settings.lumoEndpoint));
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Bonsoir, je suis **Lumo** 🔮, votre compagnon de table. Dites-moi combien vous êtes, le temps dont vous disposez, ou demandez-moi les nouveautés à acheter.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    let reply: string;
    try {
      reply = endpoint ? await askLumo(endpoint, next.slice(1), games) : offlineAnswer(text, games, plays);
    } catch {
      reply = `${offlineAnswer(text, games, plays)}\n\n_(mode hors ligne : le service IA ne répond pas)_`;
    }
    await new Promise((r) => setTimeout(r, endpoint ? 0 : 450));
    setMessages((m) => [...m, { role: 'assistant', content: reply }]);
    setBusy(false);
  };

  const ranked = rankReleases(games);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <div className="lumo-avatar">🔮</div>
        <div>
          <span className="eyebrow">{endpoint ? 'IA connectée · recherche web' : 'Mode hors ligne · tout reste sur l’appareil'}</span>
          <h1>Lumo</h1>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <section className="glass card stack">
          <div className="chat" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role === 'user' ? 'me' : 'lumo'}`}>
                <MiniMarkdown text={m.content} />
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
          {!endpoint && (
            <p className="faint">
              Branchez Lumo à son IA gratuite (nouveautés Philibert en direct, reconnaissance des boîtes) dans les <Link to="/reglages">Réglages</Link>.
            </p>
          )}
        </section>

        <section className="stack">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Sélection de Lumo</span>
              <h2>Nouveautés pour vous</h2>
            </div>
          </div>
          {ranked.slice(0, 8).map((r) => (
            <article key={r.name} className="glass release">
              <Cover game={{ name: r.name }} />
              <div className="stack" style={{ gap: 6 }}>
                <div className="row between" style={{ flexWrap: 'nowrap' }}>
                  <h3>{r.name}</h3>
                  <span className="tag teal">{r.year}</span>
                </div>
                <span className="faint">
                  {r.kind} · 👥 {r.minPlayers === r.maxPlayers ? r.minPlayers : `${r.minPlayers}-${r.maxPlayers}`} · ⏱ {r.duration} min · {r.age}+
                </span>
                <p className="muted" style={{ fontSize: '.92rem' }}>
                  {r.pitch}
                </p>
                <div className="row" style={{ gap: 8 }}>
                  <a className="btn primary sm" href={buyLinks(r.name)[0].url} target="_blank" rel="noopener noreferrer">
                    Acheter sur Philibert ↗
                  </a>
                  <button
                    className="btn sm"
                    onClick={() => {
                      store.upsertGame({ id: `${slugify(r.name)}-${uid().slice(0, 4)}`, name: r.name, year: r.year, minPlayers: r.minPlayers, maxPlayers: r.maxPlayers, minDuration: r.duration, maxDuration: r.duration, age: r.age, categories: r.tags, mechanics: [], description: r.pitch, status: 'wishlist', addedAt: new Date().toISOString() });
                      toast(`${r.name} ajouté à vos envies 💜`);
                    }}
                  >
                    💜 Envie
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
