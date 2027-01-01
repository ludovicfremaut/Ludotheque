import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { atHome, buyLinks, collectionStats, daysSince, describeCriteria, draw, durationLabel, ideas, lastPlayed, parseQuery, playersLabel, plural, sheetOf, suggest, uid, type Catalog, type CatalogGame, type Game, type Loan, type Play } from '../core';
import { chat, useAi } from '../services/ai';
import { ConsentError } from '../services/consent';
import { useCatalog } from '../services/catalog';
import { reportAnswer, SERVICE_URL, type ChatMessage } from '../services/online';
import { useSession } from '../services/session';
import { store, useStore } from '../services/store';
import { ask, Cover, MiniMarkdown, PageHead, toast } from '../ui/components';
import { Gobelin, Icon } from '../ui/Icon';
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
      return g ? `Le hasard a choisi **${g.name}** ${criteria.players ? `(parfait à ${criteria.players})` : ''}. Bonne partie !` : 'Aucun jeu ne correspond, même le hasard sèche. Élargissez un peu ?';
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
      return `${plural(s.owned, 'jeu', 'jeux')}, ${plural(s.plays, 'partie')}, environ ${s.hours} h de jeu.\n${s.topPlayed[0] ? `Le plus joué : **${s.topPlayed[0].game.name}** (${s.topPlayed[0].count} fois).\n` : ''}${s.champions[0] ? `Champion·ne toutes catégories : ${s.champions[0][0]} (${plural(s.champions[0][1], 'victoire')}).` : ''}`;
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
      return `${c ? `Pour ${c}, ` : ''}je vous propose :\n${res.map((s, i) => `${i + 1}. **${s.game.name}** (${s.score}%) : ${s.reasons.slice(0, 2).join(', ').toLowerCase()}`).join('\n')}`;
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
    { role: 'assistant', content: 'Bonsoir, je suis **Gobelune**, votre compagnon de table. Dites-moi combien vous êtes, le temps dont vous disposez, ou demandez-moi un jeu à découvrir.' },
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
    toast(`${n.name} ajouté à vos envies`);
  };

  return (
    <>
      <PageHead title="Gobelune">
        Demandez un conseil à Gobelune, votre compagnon de table, ou découvrez un jeu que vous n’avez pas.
      </PageHead>
      <div className="page">
      <div className="cols talk">
        <section className="sheet">
          <div className="table-talk">
          <Gobelin size={104} className="host" />
          <div className="chat" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role === 'user' ? 'me' : 'bot'}`}>
                <MiniMarkdown text={m.content} />
                {m.ai && endpoint && (
                  <button className="report" onClick={() => void flag(i)}>
                    <Icon n="signaler" size={16} /> Signaler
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
            <span className="engine">{{ own: 'Votre IA', phone: 'IA de votre téléphone, privée', server: 'IA connectée', none: 'Sans IA' }[engine]}</span>. {engine === 'none' ? 'Gobelune répond avec le moteur de l’app.' : 'Gobelune est une intelligence artificielle : elle peut se tromper.'} <Link to="/reglages">Choisir l’IA</Link>
          </p>
        </section>

        <section className="stack" ref={newsTop} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
          <h2>À découvrir</h2>
          <p>Des jeux récents que vous n’avez pas, les plus proches de votre collection d’abord.</p>
          {slice.map((n) => (
            <article key={n.id} className="release">
              <Cover game={n} />
              <div className="stack" style={{ gap: 7, minWidth: 0 }}>
                <h3>{n.name}</h3>
                <p className="faint">
                  {[n.year, `${playersLabel(n.minPlayers!, n.maxPlayers!)} joueurs`, n.minDuration && durationLabel(n.minDuration, n.maxDuration!), n.age && `dès ${n.age} ans`, ...n.categories.slice(0, 2)].filter(Boolean).join(', ')}
                </p>
                <div className="row" style={{ gap: 8 }}>
                  <a className="btn soft sm" href={buyLinks(n.name)[0].url} target="_blank" rel="noopener noreferrer">
                    Philibert <Icon n="dehors" size={17} />
                  </a>
                  <button className="btn soft sm" onClick={() => wish(n)}>
                    <Icon n="envies" size={17} /> Je le veux
                  </button>
                </div>
              </div>
            </article>
          ))}
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), newsTop.current?.scrollIntoView({ block: 'start' }))} label="Pages d’idées" />
        </section>
      </div>
      </div>
    </>
  );
}
