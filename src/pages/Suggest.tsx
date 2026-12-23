import { Link } from 'react-router-dom';
import { atHome, minutesLabel, suggest, type Family, type WeightClass } from '../core';
import { useSession } from '../services/session';
import { useStore } from '../services/store';
import { Cover, Empty, FamilyTags, ScoreRing, Stepper } from '../ui/components';
import { Dropdown, FamilyPicker, Pager, usePaged } from '../ui/paging';

const PER_PAGE = 8;

export default function Suggest() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const [players, setPlayers] = useSession('soir:joueurs', 4);
  const [time, setTime] = useSession('soir:temps', 60);
  const [youngest, setYoungest] = useSession('soir:age', 0);
  const [weight, setWeight] = useSession<WeightClass | ''>('soir:poids', '');
  const [fams, setFams] = useSession<Family[]>('soir:types', []);
  const [wish, setWish] = useSession('soir:envies', false);

  const res = suggest(atHome(games, loans), { players, time, youngest: youngest || undefined, weight: weight || undefined, families: fams.length ? fams : undefined, includeWishlist: wish }, plays, 40);
  const { page, pages, slice, setPage } = usePaged('soir', res, PER_PAGE, JSON.stringify([players, time, youngest, weight, fams, wish]));

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Suggestions sur mesure</span>
        <h1>Ce soir on joue…</h1>
      </div>
      <section className="glass card stack">
        <div className="filters">
          <div className="field">
            Joueurs
            <Stepper label="Joueurs" value={players} onChange={setPlayers} max={20} />
          </div>
          <div className="field">
            Temps disponible
            <Stepper label="Temps disponible" value={time} onChange={setTime} min={15} max={300} step={15} format={minutesLabel} />
          </div>
          <div className="field">
            Plus jeune joueur
            <Stepper label="Plus jeune joueur" value={youngest} onChange={setYoungest} min={0} max={18} format={(n) => (n ? `${n} an${n > 1 ? 's' : ''}` : 'Adultes')} />
          </div>
          <Dropdown<WeightClass | ''>
            label="Complexité"
            value={weight}
            onChange={setWeight}
            options={[
              { value: '', label: 'Peu importe' },
              { value: 'light', label: 'Léger' },
              { value: 'medium', label: 'Initié' },
              { value: 'heavy', label: 'Expert' },
            ]}
          />
          <FamilyPicker label="Envie de…" value={fams} onChange={setFams} />
        </div>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={wish} onChange={(e) => setWish(e.target.checked)} /> 💜 Inclure mes envies
        </label>
      </section>

      {res.length ? (
        <div className="stack" style={{ gap: 10 }}>
          {slice.map((s, i) => (
            <Link key={s.game.id} to={`/jeu/${s.game.id}`} className="glass card row" style={{ textDecoration: 'none', flexWrap: 'nowrap', padding: 14, animation: `fade .4s ${i * 0.03}s both` }}>
              <div style={{ width: 72, flex: 'none' }}>
                <Cover game={s.game} />
              </div>
              <div className="stack grow" style={{ gap: 6, minWidth: 0 }}>
                <h3>
                  {page === 0 && i === 0 && <span className="tag amber" style={{ marginRight: 8 }}>Meilleur choix</span>}
                  {s.game.name}
                </h3>
                <FamilyTags game={s.game} max={3} />
                <span className="faint">{s.reasons.join(' · ')}</span>
              </div>
              <ScoreRing value={s.score} size={62} />
            </Link>
          ))}
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), window.scrollTo({ top: 0 }))} />
        </div>
      ) : (
        <Empty icon="🌘" title="Aucun jeu ne correspond">
          <p className="faint">Essayez avec plus de temps ou moins de filtres.</p>
        </Empty>
      )}
    </div>
  );
}
