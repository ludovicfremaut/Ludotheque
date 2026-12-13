import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { candidates, classify, draw, DRAW_MODES, durationLabel, FAMILY_EMOJI, FAMILY_LABEL, playersLabel, reel, type Criteria, type DrawMode, type Family, type Game } from '../core';
import { store, useStore } from '../services/store';
import { Confetti, Cover, Empty, FamilyTags, Segment, Stepper, toast } from '../ui/components';

const TIMES = [15, 30, 45, 60, 90, 120, 0];
const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];
const STEP = 218;

export default function Draw() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const friends = useStore((s) => s.settings.friends);
  const [players, setPlayers] = useState(4);
  const [time, setTime] = useState(60);
  const [youngest, setYoungest] = useState(0);
  const [fams, setFams] = useState<Family[]>([]);
  const [mode, setMode] = useState<DrawMode>('equitable');
  const [vetoed, setVetoed] = useState<string[]>([]);
  const [present, setPresent] = useState<string[]>([]);
  const [items, setItems] = useState<Game[]>([]);
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [winner, setWinner] = useState<Game | null>(null);
  const [burst, setBurst] = useState(0);
  const [tab, setTab] = useState<'tirage' | 'tournoi' | 'premier'>('tirage');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const criteria: Criteria = { players, time: time || undefined, youngest: youngest || undefined, families: fams.length ? fams : undefined };
  const pool = useMemo(() => candidates(games, criteria, mode, plays, vetoed), [games, plays, players, time, youngest, fams, mode, vetoed]); // eslint-disable-line

  const roll = () => {
    const w = draw(games, criteria, mode, plays, vetoed);
    if (!w) return toast('Aucun jeu ne correspond : élargissez les critères');
    const base = reel(pool, w, Math.min(34, 14 + pool.length * 2));
    const tail = Array.from({ length: 3 }, () => pool[Math.floor(Math.random() * pool.length)]);
    const seq = [...base, ...tail];
    const target = base.length - 1;
    setWinner(null);
    setAnimating(false);
    setItems(seq);
    setOffset(-(STEP / 2 - 9));
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setAnimating(true);
        setOffset(-(target * STEP + STEP / 2 - 9));
      }),
    );
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setWinner(w);
      setBurst((b) => b + 1);
      navigator.vibrate?.(60);
      setTimeout(() => document.getElementById('winner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    }, 3700);
  };

  const togglePresent = (f: string) =>
    setPresent((p) => {
      const next = p.includes(f) ? p.filter((x) => x !== f) : [...p, f];
      if (next.length) setPlayers(next.length);
      return next;
    });

  if (!games.some((g) => g.status === 'owned'))
    return (
      <Empty icon="🎲" title="Le dé attend des jeux">
        <p className="faint">Ajoutez quelques jeux (ou chargez la démo depuis l’accueil) pour lancer le tirage.</p>
        <Link to="/ajouter" className="btn primary">
          Ajouter des jeux
        </Link>
      </Empty>
    );

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="row between">
        <div>
          <span className="eyebrow">La fonction star</span>
          <h1>Tirage au sort</h1>
        </div>
        <Segment
          value={tab}
          onChange={setTab}
          options={[
            { value: 'tirage', label: '🎰 Machine' },
            { value: 'tournoi', label: '⚔️ Tournoi' },
            { value: 'premier', label: '👆 Qui commence ?' },
          ]}
        />
      </div>

      {tab === 'tirage' && (
        <>
          <section className="glass draw-stage">
            <Confetti burst={burst} />
            {items.length ? (
              <div className="reel" aria-live="polite">
                <div
                  className="reel-track"
                  style={{
                    transform: `translateX(${offset}px)`,
                    transition: animating ? 'transform 3.6s cubic-bezier(.12,.75,.12,1)' : 'none',
                  }}
                >
                  {items.map((g, i) => (
                    <div className="reel-item" key={i}>
                      <Cover game={g} />
                      <p>{g.name}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="stack" style={{ alignItems: 'center', padding: '20px 0' }}>
                <h2>Laissez le hasard choisir</h2>
                <p className="faint">Réglez la soirée ci-dessous, puis lancez le dé.</p>
              </div>
            )}
            <div className="stack" style={{ alignItems: 'center', marginTop: 18 }}>
              <button className={`dice-btn ${animating && !winner ? 'rolling' : ''}`} onClick={roll} aria-label="Lancer le tirage" disabled={!pool.length}>
                🎲
              </button>
              <p className="faint">
                <b style={{ color: 'var(--ink)' }}>{pool.length}</b> jeu{pool.length > 1 ? 'x' : ''} dans le chapeau · {DRAW_MODES[mode].hint}
              </p>
            </div>
            {winner && (
              <div id="winner" className="glass card winner stack" style={{ marginTop: 20, textAlign: 'left', background: 'rgba(0,0,0,.25)' }}>
                <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'start' }}>
                  <div style={{ width: 110, flex: 'none' }}>
                    <Cover game={winner} />
                  </div>
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="eyebrow" style={{ color: 'var(--amber)' }}>
                      Le dé a parlé
                    </span>
                    <h2>{winner.name}</h2>
                    <span className="faint">
                      👥 {playersLabel(winner.minPlayers, winner.maxPlayers)} · ⏱ {durationLabel(winner.minDuration, winner.maxDuration)}
                    </span>
                    <FamilyTags game={winner} max={3} />
                  </div>
                </div>
                <div className="row">
                  <button
                    className="btn primary"
                    onClick={() => {
                      store.addPlay({ gameId: winner.id, date: new Date().toISOString(), players: present });
                      toast('Partie lancée ! Bon jeu 🎉');
                    }}
                  >
                    ✅ On y joue !
                  </button>
                  <button className="btn" onClick={roll}>
                    🔁 Relancer
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      setVetoed((v) => [...v, winner.id]);
                      setWinner(null);
                      toast(`${winner.name} est retiré du chapeau`);
                    }}
                  >
                    🙅 Veto
                  </button>
                  <Link to={`/jeu/${winner.id}`} className="btn ghost">
                    Voir la fiche →
                  </Link>
                </div>
              </div>
            )}
          </section>

          <section className="glass card stack">
            <h3>La soirée</h3>
            {friends.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <span className="faint">Qui est là ? (règle le nombre de joueurs)</span>
                <div className="row" style={{ gap: 6 }}>
                  {friends.map((f) => (
                    <button key={f} className={`chip ${present.includes(f) ? 'on' : ''}`} onClick={() => togglePresent(f)}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="row" style={{ gap: 24, alignItems: 'end' }}>
              <label className="field">
                Joueurs
                <Stepper value={players} onChange={setPlayers} max={20} />
              </label>
              <label className="field">
                Âge du plus jeune
                <Stepper value={youngest} onChange={setYoungest} min={0} max={18} unit={youngest ? ' ans' : ''} />
              </label>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <span className="faint">Temps disponible</span>
              <div className="row chips" style={{ gap: 6 }}>
                {TIMES.map((t) => (
                  <button key={t} className={`chip ${time === t ? 'on' : ''}`} onClick={() => setTime(t)}>
                    {t ? (t < 60 ? `${t} min` : `${t / 60} h`) : 'Illimité'}
                  </button>
                ))}
              </div>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <span className="faint">Envie de…</span>
              <div className="row chips" style={{ gap: 6 }}>
                {FAMILIES.map((f) => (
                  <button key={f} className={`chip ${fams.includes(f) ? 'on' : ''}`} onClick={() => setFams((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))}>
                    {FAMILY_EMOJI[f]} {FAMILY_LABEL[f]}
                  </button>
                ))}
              </div>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <span className="faint">Mode de tirage</span>
              <div className="row chips" style={{ gap: 6 }}>
                {(Object.keys(DRAW_MODES) as DrawMode[]).map((m) => (
                  <button key={m} className={`chip ${mode === m ? 'on' : ''}`} onClick={() => setMode(m)} title={DRAW_MODES[m].hint}>
                    {DRAW_MODES[m].emoji} {DRAW_MODES[m].label}
                  </button>
                ))}
              </div>
            </div>
            {vetoed.length > 0 && (
              <button className="btn sm" style={{ width: 'fit-content' }} onClick={() => setVetoed([])}>
                Remettre les {vetoed.length} jeux vetés dans le chapeau
              </button>
            )}
          </section>
        </>
      )}

      {tab === 'tournoi' && <Tournament pool={pool} onWin={() => setBurst((b) => b + 1)} burst={burst} />}
      {tab === 'premier' && <FirstPlayer friends={present.length ? present : friends} />}
    </div>
  );
}

function Tournament({ pool, onWin, burst }: { pool: Game[]; onWin: () => void; burst: number }) {
  const [round, setRound] = useState<Game[]>([]);
  const [next, setNext] = useState<Game[]>([]);
  const [champion, setChampion] = useState<Game | null>(null);

  const start = () => {
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(8, pool.length));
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
    <section className="glass draw-stage stack">
      <Confetti burst={champion ? burst : 0} />
      <h2>⚔️ Tournoi de jeux</h2>
      <p className="faint">Jusqu’à 8 jeux tirés au sort s’affrontent en duels. Tapez celui qui vous tente le plus, jusqu’au champion de la soirée.</p>
      {champion ? (
        <div className="winner stack" style={{ alignItems: 'center' }}>
          <div style={{ width: 200 }}>
            <Cover game={champion} />
          </div>
          <h2>🏆 {champion.name}</h2>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link to={`/jeu/${champion.id}`} className="btn primary">
              Voir la fiche
            </Link>
            <button className="btn" onClick={start}>
              Nouveau tournoi
            </button>
          </div>
        </div>
      ) : a && b ? (
        <div className="row" style={{ justifyContent: 'center', gap: 20, flexWrap: 'nowrap' }}>
          {[a, b].map((g, i) => (
            <button key={g.id + i} className="gcard" style={{ border: 0, background: 'transparent', cursor: 'pointer', width: 'min(220px, 42vw)' }} onClick={() => choose(g)}>
              <Cover game={g} />
              <span className="title">{g.name}</span>
              <span className="faint" style={{ fontSize: '.8rem' }}>
                {classify(g).families.slice(0, 2).map((f) => FAMILY_LABEL[f]).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <button className="btn primary big" style={{ margin: '0 auto' }} onClick={start} disabled={pool.length < 2}>
          Lancer le tournoi ({Math.min(8, pool.length)} jeux)
        </button>
      )}
    </section>
  );
}

function FirstPlayer({ friends }: { friends: string[] }) {
  const [names, setNames] = useState(friends.join(', '));
  const [pick, setPick] = useState('');
  const [spin, setSpin] = useState(false);
  const list = names.split(',').map((s) => s.trim()).filter(Boolean);
  const go = () => {
    if (list.length < 2) return toast('Ajoutez au moins deux prénoms');
    setSpin(true);
    let n = 0;
    const id = setInterval(() => {
      setPick(list[Math.floor(Math.random() * list.length)]);
      if (++n > 16) {
        clearInterval(id);
        setSpin(false);
      }
    }, 90);
  };
  return (
    <section className="glass draw-stage stack" style={{ alignItems: 'center' }}>
      <h2>👆 Qui commence ?</h2>
      <input className="input" style={{ maxWidth: 480 }} value={names} onChange={(e) => setNames(e.target.value)} placeholder="Camille, Max, Léa…" />
      <div style={{ fontFamily: 'var(--serif)', fontSize: 'clamp(2.4rem, 8vw, 4.5rem)', minHeight: '1.3em' }} className={spin ? '' : 'winner'} key={spin ? 'spin' : pick}>
        {pick || '…'}
      </div>
      <button className="btn primary big" onClick={go} disabled={spin}>
        Désigner le premier joueur
      </button>
    </section>
  );
}
