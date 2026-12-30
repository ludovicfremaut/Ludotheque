import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { atHome, buyLinks, collectionStats, daysSince, describeCriteria, draw, durationLabel, ideas, lastPlayed, parseQuery, playersLabel, plural, sheetOf, suggest, uid, type Catalog, type CatalogGame, type Game, type Loan, type Play } from '../core';
import { chat, useAi } from '../services/ai';
import { ConsentError } from '../services/consent';
import { useCatalog } from '../services/catalog';
import { reportAnswer, SERVICE_URL, type ChatMessage } from '../services/online';
import { useSession } from '../services/session';
import { store, useStore } from '../services/store';
import { ask, Cover, MiniMarkdown, toast } from '../ui/components';
import { emptyGame } from '../ui/GameForm';
import { Pager, usePaged } from '../ui/paging';

function offlineAnswer(q: string, all: Game[], plays: Play[], loans: Loan[], catalog?: Catalog): string {
  const games = atHome(all, loans);
  const { intent, criteria } = parseQuery(q);
  const owned = games.filter((g) => g.status === 'owned');
  if (!owned.length && intent !== 'news') return 'Votre étagère est vide pour l’instant. Ajoutez quelques jeux et je vous conseillerai !';
  switch (intent) {
    case 'help':
      return 'Demandez-moi par exemple :\n• « un jeu coop pour 3 en 45 minutes »\n• « surprends-moi, on est deux »\n• « quels jeux ressortir ? »\n• « quel jeu découvrir ? »\n• « mes stats »';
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
      const list = catalog ? ideas(catalog, all, 4) : [];
      if (!list.length) return 'Je n’ai pas d’idée nouvelle pour l’instant. Demandez-moi plutôt quel jeu ressortir !';
      return `Des jeux récents, proches de vos goûts :\n${list.map((x) => `• **${x.name}** (${x.year}, ${playersLabel(x.minPlayers!, x.maxPlayers!)} j.) [Chercher chez Philibert](${buyLinks(x.name)[0].url})`).join('\n')}`;
    }
    default: {
      const res = suggest(games, criteria, plays, 3);
      if (!res.length) return `Je ne trouve rien pour ${describeCriteria(criteria) || 'ces critères'}. Essayez avec un peu plus de temps ?`;
      const c = describeCriteria(criteria);
      return `${c ? `Pour ${c}, ` : ''}je vous propose :\n${res.map((s, i) => `${['🥇', '🥈', '🥉'][i]} **${s.game.name}** (${s.score}%) : ${s.reasons.slice(0, 2).join(', ').toLowerCase()}`).join('\n')}`;
    }
  }
}

export default function Companion() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const endpoint = SERVICE_URL;
  const { engine } = useAi();
  const [messages, setMessages] = useSession<ChatMessage[]>('compagnon:messages', [
    { role: 'assistant', content: 'Bonsoir, je suis **Gobelune** 🔮, votre compagnon de table. Dites-moi combien vous êtes, le temps dont vous disposez, ou demandez-moi un jeu à découvrir.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useSession('compagnon:attente', false);
  const catalog = useCatalog();
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(messages);
  useEffect(() => {
    if (seen.current === messages) return; // pas de saut à l'ouverture de l'écran
    seen.current = messages;
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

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
      reply = offlineAnswer(text, games, plays, loans, catalog) + (note && `\n\n(${note})`);
      if (!note) await new Promise((r) => setTimeout(r, 450));
    }
    setMessages((m) => [...m, { role: 'assistant', content: reply, ai }]);
    setBusy(false);
  };

  const flag = async (i: number) => {
    if (!(await ask('Envoyer cette réponse de Gobelune et votre question à l’équipe de l’app, pour qu’elle la corrige ?', { title: 'Signaler cette réponse', ok: 'Signaler' }))) return;
    try {
      await reportAnswer(messages[i - 1]?.content ?? '', messages[i].content);
      setMessages((all) => all.map((m, j) => (j === i ? { ...m, ai: false } : m)));
      toast('Merci, la réponse est signalée');
    } catch {
      toast('Signalement impossible pour l’instant, réessayez');
    }
  };

  const news = useMemo(() => (catalog ? ideas(catalog, games) : []), [catalog, games]);
  const { page, pages, slice, setPage } = usePaged('decouvrir', news, 6, 'local');
  const newsTop = useRef<HTMLElement>(null);
  const nav = useNavigate();
  const wish = (n: CatalogGame) => {
    if (!n.minPlayers || !n.minDuration) return void nav('/ajouter', { state: { wish: n } });
    store.upsertGame({ ...emptyGame(sheetOf(n)), id: `${n.id}-${uid().slice(0, 4)}`, status: 'wishlist' });
    toast(`${n.name} ajouté à vos envies 💜`);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <div className="avatar">🔮</div>
        <div>
          <span className="eyebrow">{{ own: 'Votre IA', phone: 'IA de votre téléphone · privée', server: 'IA connectée', none: 'Compagnon de table' }[engine]}</span>
          <h1>Gobelune</h1>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))' }}>
        <section className="glass card stack">
          <div className="chat" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role === 'user' ? 'me' : 'bot'}`}>
                <MiniMarkdown text={m.content} />
                {m.ai && endpoint && (
                  <button className="report" onClick={() => void flag(i)}>
                    ⚑ Signaler
                  </button>
                )}
              </div>
            ))}
            {busy && (
              <div className="bubble bot typing" aria-label="Gobelune réfléchit">
                <span />
                <span />
                <span />
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="row" style={{ gap: 6 }}>
            {['Un coop à 3 en 45 min', 'Surprends-moi, on est deux', 'Un jeu à découvrir ?', 'Quels jeux ressortir ?', 'Mes stats'].map((s) => (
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
            <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Demandez à Gobelune…" aria-label="Message à Gobelune" />
            <button className="btn primary" type="submit" disabled={busy}>
              Envoyer
            </button>
          </form>
          <p className="faint">
            {engine === 'none' ? 'Gobelune répond sans IA.' : 'Gobelune est une intelligence artificielle : elle peut se tromper.'} <Link to="/reglages">Choisir l’IA</Link>
          </p>
        </section>

        <section className="stack" ref={newsTop} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <div>
              <span className="eyebrow">Idées</span>
              <h2>À découvrir</h2>
            </div>
          </div>
          <p className="faint">Des jeux récents que vous n’avez pas, les plus proches de votre collection d’abord.</p>
          {slice.map((n) => (
            <article key={n.id} className="glass release">
              <Cover game={n} />
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}>
                  <h3 style={{ minWidth: 0 }}>{n.name}</h3>
                  <span className="tag teal">{n.year}</span>
                </div>
                <span className="faint">
                  👥 {playersLabel(n.minPlayers!, n.maxPlayers!)}
                  {n.minDuration ? ` · ⏱ ${durationLabel(n.minDuration, n.maxDuration!)}` : ''}
                  {n.age ? ` · ${n.age}+` : ''}
                  {n.categories.length ? ` · ${n.categories.slice(0, 2).join(', ')}` : ''}
                </span>
                <div className="row" style={{ gap: 8 }}>
                  <a className="btn primary sm" href={buyLinks(n.name)[0].url} target="_blank" rel="noopener noreferrer">
                    Philibert ↗
                  </a>
                  <button className="btn sm" onClick={() => wish(n)}>
                    💜 Envie
                  </button>
                </div>
              </div>
            </article>
          ))}
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), newsTop.current?.scrollIntoView({ block: 'start' }))} label="Pages d’idées" />
        </section>
      </div>
    </div>
  );
}
