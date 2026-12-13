import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FAMILY_EMOJI, FAMILY_LABEL, suggest, type Family, type WeightClass } from '../core';
import { useStore } from '../services/store';
import { Cover, Empty, FamilyTags, ScoreRing, Segment, Stepper } from '../ui/components';

const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];

export default function Suggest() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const [players, setPlayers] = useState(4);
  const [time, setTime] = useState(60);
  const [youngest, setYoungest] = useState(0);
  const [weight, setWeight] = useState<WeightClass | ''>('');
  const [fams, setFams] = useState<Family[]>([]);
  const [wish, setWish] = useState(false);

  const res = suggest(games, { players, time, youngest: youngest || undefined, weight: weight || undefined, families: fams.length ? fams : undefined, includeWishlist: wish }, plays, 24);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Suggestions sur mesure</span>
        <h1>Ce soir on joue…</h1>
      </div>
      <section className="glass card stack">
        <div className="row" style={{ gap: 24, alignItems: 'end' }}>
          <label className="field">
            Joueurs
            <Stepper value={players} onChange={setPlayers} max={20} />
          </label>
          <label className="field">
            Temps disponible
            <Stepper value={time} onChange={setTime} min={10} max={300} unit=" min" />
          </label>
          <label className="field">
            Plus jeune joueur
            <Stepper value={youngest} onChange={setYoungest} min={0} max={18} unit={youngest ? ' ans' : ''} />
          </label>
          <label className="field">
            Complexité
            <Segment<WeightClass | ''>
              value={weight}
              onChange={setWeight}
              options={[
                { value: '', label: 'Peu importe' },
                { value: 'light', label: 'Léger' },
                { value: 'medium', label: 'Initié' },
                { value: 'heavy', label: 'Expert' },
              ]}
            />
          </label>
        </div>
        <div className="row chips" style={{ gap: 6 }}>
          {FAMILIES.map((f) => (
            <button key={f} className={`chip ${fams.includes(f) ? 'on' : ''}`} onClick={() => setFams((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))}>
              {FAMILY_EMOJI[f]} {FAMILY_LABEL[f]}
            </button>
          ))}
          <button className={`chip ${wish ? 'on' : ''}`} onClick={() => setWish(!wish)}>
            💜 Inclure mes envies
          </button>
        </div>
      </section>

      {res.length ? (
        <div className="stack" style={{ gap: 10 }}>
          {res.map((s, i) => (
            <Link key={s.game.id} to={`/jeu/${s.game.id}`} className="glass card row" style={{ textDecoration: 'none', flexWrap: 'nowrap', padding: 14, animation: `fade .4s ${i * 0.03}s both` }}>
              <div style={{ width: 72, flex: 'none' }}>
                <Cover game={s.game} />
              </div>
              <div className="stack grow" style={{ gap: 6, minWidth: 0 }}>
                <h3>
                  {i === 0 && <span className="tag amber" style={{ marginRight: 8 }}>Meilleur choix</span>}
                  {s.game.name}
                </h3>
                <FamilyTags game={s.game} max={3} />
                <span className="faint">{s.reasons.join(' · ')}</span>
              </div>
              <ScoreRing value={s.score} size={62} />
            </Link>
          ))}
        </div>
      ) : (
        <Empty icon="🌘" title="Aucun jeu ne correspond">
          <p className="faint">Essayez avec plus de temps ou moins de filtres.</p>
        </Empty>
      )}
    </div>
  );
}
