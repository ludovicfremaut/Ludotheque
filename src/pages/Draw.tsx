import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { atHome, candidates, draw, DRAW_MODES, durationLabel, minutesLabel, ownImage, playersLabel, plural, reel, type Criteria, type DrawMode, type Family, type Game } from '../core';
import { useSession } from '../services/session';
import { store, useStore } from '../services/store';
import { colourOf, Confetti, Cover, Empty, FamilyTags, PageHead, Pawns, Segment, Spine, Stepper, toast } from '../ui/components';
import { Die, Icon } from '../ui/Icon';
import { Dropdown, FamilyPicker } from '../ui/paging';

const TIMES = [15, 30, 45, 60, 90, 120, 0];
/** Hauteur d'une boîte qui défile, et de la fenêtre où elle passe. */
const STEP = 60;
const WINDOW = 294;
/** Le résultat prend le curseur : un lecteur d'écran l'annonce, et le clavier repart de là. */
const said = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const at = (i: number) => WINDOW / 2 - 28 - i * STEP;

export default function Draw() {
  const all = useStore((s) => s.games);
  const loans = useStore((s) => s.loans);
  const games = useMemo(() => atHome(all, loans), [all, loans]);
  const lent = all.filter((g) => g.status === 'owned').length - games.filter((g) => g.status === 'owned').length;
  const plays = useStore((s) => s.plays);
  const friends = useStore((s) => s.settings.friends);
  const [players, setPlayers] = useSession('tirage:joueurs', 4);
  const [time, setTime] = useSession('tirage:temps', 60);
  const [youngest, setYoungest] = useSession('tirage:age', 0);
  const [fams, setFams] = useSession<Family[]>('tirage:types', []);
  const [mode, setMode] = useSession<DrawMode>('tirage:mode', 'equitable');
  const [vetoed, setVetoed] = useSession<string[]>('tirage:vetos', []);
  const [present, setPresent] = useSession<string[]>('tirage:presents', []);
  const [items, setItems] = useState<Game[]>([]);
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [played, setPlayed] = useState(false);
  const [winner, setWinner] = useState<Game | null>(null);
  const [burst, setBurst] = useState(0);
  // Chaque façon de tirer a son adresse : #/tirage?avec=tournoi
  const [params, setParams] = useSearchParams();
  const asked = params.get('avec');
  const tab = asked === 'tournoi' || asked === 'premier' ? asked : 'tirage';
  const setTab = (t: string) => setParams(t === 'tirage' ? {} : { avec: t }, { replace: true });
  useEffect(() => setBurst(0), [tab]); // le menu change aussi d'onglet, sans passer par les boutons
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const criteria: Criteria = { players, time: time || undefined, youngest: youngest || undefined, families: fams.length ? fams : undefined };
  const pool = useMemo(() => candidates(games, criteria, mode, plays, vetoed), [games, plays, players, time, youngest, fams, mode, vetoed]); // eslint-disable-line

  /** La pile au repos, avant le premier lancer. */
  const waiting = Array.from({ length: 8 }, (_, i) => pool[i % pool.length]).filter(Boolean);

  const roll = () => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = draw(games, criteria, mode, plays, vetoed);
    if (!w) return toast('Aucun jeu ne correspond : élargissez les critères');
    const base = reel(pool, w, Math.min(34, 14 + pool.length * 2));
    const tail = Array.from({ length: 3 }, () => pool[Math.floor(Math.random() * pool.length)]);
    const seq = [...base, ...tail];
    const target = base.length - 1;
    setWinner(null);
    setPlayed(false);
    setRolling(true);
    setAnimating(false);
    setItems(seq);
    setOffset(at(1));
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setAnimating(true);
        setOffset(at(target));
      }),
    );
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setWinner(w);
      setRolling(false);
      setBurst((b) => b + 1);
      navigator.vibrate?.(60);
    }, still ? 400 : 3700);
  };

  const togglePresent = (f: string) =>
    setPresent((p) => {
      const next = p.includes(f) ? p.filter((x) => x !== f) : [...p, f];
      if (next.length) setPlayers(next.length);
      return next;
    });

  if (!all.some((g) => g.status === 'owned'))
    return (
      <>
        <PageHead title="Tirage au sort">Réglez la soirée, puis lancez : le dé choisit un jeu parmi ceux qui conviennent.</PageHead>
        <div className="page">
          <Empty title="Le dé attend des boîtes">
            <p>Ajoutez au moins un jeu à votre collection pour pouvoir tirer au sort.</p>
            <Link to="/ajouter" className="btn primary">
              Ajouter un jeu
            </Link>
          </Empty>
        </div>
      </>
    );

  return (
    <>
      <PageHead
        title="Tirage au sort"
        action={
          <Segment
            value={tab}
            onChange={setTab}
            options={[
              { value: 'tirage', label: 'Le dé' },
              { value: 'tournoi', label: 'Tournoi' },
              { value: 'premier', label: 'Qui commence ?' },
            ]}
          />
        }
      >
        {tab === 'tirage' ? 'Réglez la soirée, puis lancez : le dé choisit un jeu parmi ceux qui conviennent.' : tab === 'tournoi' ? 'Vos jeux s’affrontent deux par deux : touchez celui qui vous tente, jusqu’au dernier.' : 'Écrivez les prénoms autour de la table : l’app désigne le premier joueur.'}
      </PageHead>
      <div className="page">

      {tab === 'tirage' && (
        <div className="draw">
          <section className="scene">
            <Confetti burst={burst} />
            {winner ? (
              <div id="winner" className="winner">
                <Cover game={winner} />
                <div className="stack">
                  <p>Le dé a parlé. Ce soir, vous jouez à</p>
                  <h2 tabIndex={-1} ref={said}>{winner.name}</h2>
                  <p>
                    {playersLabel(winner.minPlayers, winner.maxPlayers)} joueurs, {durationLabel(winner.minDuration, winner.maxDuration)}
                  </p>
                  <FamilyTags game={winner} max={3} />
                  <div className="row">
                    <button
                      className="btn primary"
                      disabled={played}
                      onClick={() => {
                        setPlayed(true);
                        store.addPlay({ gameId: winner.id, date: new Date().toISOString(), players: present });
                        toast('Partie notée. Bon jeu !');
                      }}
                    >
                      <Icon n="ok" /> {played ? 'Partie notée' : 'On y joue'}
                    </button>
                    <button className="btn" onClick={roll}>
                      <Icon n="relancer" /> Relancer
                    </button>
                    <button
                      className="btn soft"
                      onClick={() => {
                        setVetoed((v) => [...v, winner.id]);
                        setWinner(null);
                        setItems([]);
                        toast(`${winner.name} est mis de côté pour ce soir`);
                      }}
                    >
                      <Icon n="veto" /> Pas celui-là
                    </button>
                    <Link to={`/jeu/${winner.id}`} className="btn ghost">
                      Voir sa fiche
                    </Link>
                  </div>
                </div>
              </div>
            ) : !pool.length ? (
              <Empty title="Aucune boîte ne convient à cette soirée">
                <p>Donnez plus de temps, ou changez le nombre de joueurs.{lent > 0 && ` ${plural(lent, 'jeu prêté manque', 'jeux prêtés manquent')} sur l’étagère.`}</p>
              </Empty>
            ) : (
              <>
                <div className="reel" aria-hidden={!rolling}>
                  <div className="reel-track" style={{ transform: `translateY(${items.length ? offset : at(2)}px)`, transition: animating ? 'transform 3.6s cubic-bezier(.12,.75,.12,1)' : 'none' }}>
                    {(items.length ? items : waiting).map((g, i) => (
                      <Spine key={i} game={g} level={1} still />
                    ))}
                  </div>
                </div>
                <button className={`die-btn ${rolling ? 'rolling' : ''}`} onClick={roll} disabled={rolling}>
                  <Die size={104} />
                  {rolling ? 'Le dé roule' : 'Lancer le tirage'}
                </button>
                <p style={{ textAlign: 'center' }} aria-live="polite">
                  <b>{plural(pool.length, 'jeu', 'jeux')}</b> en lice. {DRAW_MODES[mode].hint}.
                  {lent > 0 && ` ${plural(lent, 'jeu prêté est mis', 'jeux prêtés sont mis')} de côté.`}
                </p>
              </>
            )}
          </section>

          <section className="sheet">
            <h2>La soirée</h2>
            {friends.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <span>Qui est là ? Le nombre de joueurs suit.</span>
                <div className="row" style={{ gap: 6 }}>
                  {friends.map((f) => (
                    <button key={f} className={`chip ${present.includes(f) ? 'on' : ''}`} onClick={() => togglePresent(f)}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="filters">
              <div className="field">
                Joueurs
                <Stepper label="Joueurs" value={players} onChange={setPlayers} max={20} />
              </div>
              <div className="field">
                Âge du plus jeune
                <Stepper label="Âge du plus jeune" value={youngest} onChange={setYoungest} min={0} max={18} format={(n) => (n ? `${n} an${n > 1 ? 's' : ''}` : 'Adultes')} />
              </div>
              <Dropdown label="Temps disponible" value={time} onChange={setTime} options={TIMES.map((t) => ({ value: t, label: t ? minutesLabel(t) : 'Illimité' }))} />
              <Dropdown<DrawMode> label="Mode de tirage" value={mode} onChange={setMode} options={(Object.keys(DRAW_MODES) as DrawMode[]).map((m) => ({ value: m, label: DRAW_MODES[m].label }))} />
              <FamilyPicker label="Envie de…" value={fams} onChange={setFams} />
            </div>
            {vetoed.length > 0 && (
              <button className="btn sm" style={{ width: 'fit-content' }} onClick={() => setVetoed([])}>
                Remettre {plural(vetoed.length, 'jeu écarté', 'jeux écartés')} dans le tirage
              </button>
            )}
          </section>
        </div>
      )}

      {tab === 'tournoi' && <Tournament pool={pool} onWin={() => setBurst((b) => b + 1)} burst={burst} />}
      {tab === 'premier' && <FirstPlayer friends={present.length ? present : friends} />}
      </div>
    </>
  );
}

function Tournament({ pool, onWin, burst }: { pool: Game[]; onWin: () => void; burst: number }) {
  const [round, setRound] = useState<Game[]>([]);
  const [next, setNext] = useState<Game[]>([]);
  const [champion, setChampion] = useState<Game | null>(null);

  // Tirés avant de commencer : les boîtes montrées sont celles qui jouent.
  const shuffle = () => [...pool].sort(() => Math.random() - 0.5).slice(0, 8);
  const [entrants, setEntrants] = useState(shuffle);
  useEffect(() => setEntrants(shuffle()), [pool]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (picks: Game[]) => {
    setChampion(null);
    setNext([]);
    setRound(picks);
  };
  const choose = (g: Game) => {
    const rest = round.slice(2);
    const winners = [...next, g];
    if (rest.length === 1) winners.push(rest.shift()!);
    if (rest.length) {
      setRound(rest);
      setNext(winners);
    } else if (winners.length === 1) {
      setChampion(winners[0]);
      setRound([]);
      onWin();
    } else {
      setRound(winners);
      setNext([]);
    }
  };

  const [a, b] = round;
  return (
    <section className="scene" style={{ alignItems: 'start' }}>
      <Confetti burst={champion ? burst : 0} />
      {champion ? (
        <div className="winner">
          <Cover game={champion} />
          <div className="stack">
            <p>Le champion de la soirée</p>
            <h2 tabIndex={-1} ref={said}>{champion.name}</h2>
            <div className="row">
              <Link to={`/jeu/${champion.id}`} className="btn primary">
                Voir sa fiche
              </Link>
              <button className="btn" onClick={() => start(shuffle())}>
                Nouveau tournoi
              </button>
            </div>
          </div>
        </div>
      ) : a && b ? (
        <>
          <h2 key={a.id + b.id} tabIndex={-1} ref={said}>
            Lequel vous tente le plus ?
          </h2>
          <div className="duel">
            {[a, b].map((g, i) => (
              <button key={g.id + i} className={`gcard ${colourOf(g)}`} onClick={() => choose(g)} aria-label={`Choisir ${g.name}`}>
                <Cover game={g} />
                {ownImage(g.image) && (
                  <span className="side">
                    <b className="side-name">{g.name}</b>
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="versus">
          <div className="stack" style={{ gap: 16 }}>
            <h2>{pool.length < 2 ? 'Il faut au moins deux jeux en lice' : `${Math.min(8, pool.length)} jeux, un seul champion`}</h2>
            <p>{pool.length < 2 ? 'Élargissez les réglages de la soirée, dans « Le dé ».' : 'Ils sont tirés parmi ceux qui conviennent à la soirée réglée dans « Le dé ».'}</p>
            <button className="btn primary big" onClick={() => start(entrants)} disabled={entrants.length < 2}>
              Lancer le tournoi
            </button>
          </div>
          {pool.length > 1 && (
            <div className="sides">
              {[0, 1].map((side) => (
                <div key={side} className="pile">
                  {entrants.filter((_, i) => i % 2 === side).map((g) => (
                    <Spine key={g.id} game={g} level={1} width={100} right="" still />
                  ))}
                  <div className="plank" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function FirstPlayer({ friends }: { friends: string[] }) {
  const [names, setNames] = useState(friends.join(', '));
  const [pick, setPick] = useState('');
  const [spin, setSpin] = useState(false);
  const interval = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(interval.current), []);
  const list = names.split(',').map((s) => s.trim()).filter(Boolean);
  const go = () => {
    if (list.length < 2) return toast('Ajoutez au moins deux prénoms');
    setSpin(true);
    let n = 0;
    interval.current = setInterval(() => {
      setPick(list[Math.floor(Math.random() * list.length)]);
      if (++n > 16) {
        clearInterval(interval.current);
        setSpin(false);
      }
    }, 90);
  };
  return (
    <section className="scene" style={{ alignItems: 'start' }}>
      <label className="field" style={{ width: 'min(520px, 100%)' }}>
        Les joueurs, séparés par des virgules
        <input className="input" value={names} onChange={(e) => (setNames(e.target.value), setPick(''))} placeholder="Camille, Max, Léa" />
      </label>
      {list.length > 0 && <Pawns names={list.slice(0, 12)} pick={pick} />}
      <p className="first-name" aria-live="polite">
        {spin ? 'Ça tourne…' : pick ? `${pick} commence` : list.length > 1 ? 'Qui avance son pion ?' : 'Écrivez au moins deux prénoms'}
      </p>
      <button className="btn primary big" onClick={go} disabled={spin}>
        Désigner le premier joueur
      </button>
    </section>
  );
}
