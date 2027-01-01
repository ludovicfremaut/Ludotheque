import { Link } from 'react-router-dom';
import { atHome, durationLabel, minutesLabel, playersLabel, plural, suggest, type Family, type WeightClass } from '../core';
import { useSession } from '../services/session';
import { useStore } from '../services/store';
import { Cover, Empty, PageHead, Score, Stepper } from '../ui/components';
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
    <>
      <PageHead title="Ce soir on joue">Décrivez la soirée : vos jeux sont classés du plus au moins adapté, avec la raison.</PageHead>
      <div className="page">
        <div className="desk">
      <section className="sheet">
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
            label="Difficulté"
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
        <label className="check">
          <input type="checkbox" checked={wish} onChange={(e) => setWish(e.target.checked)} /> Inclure ma liste d’envies
        </label>
      </section>

      <div className="stack" style={{ minWidth: 0 }}>
      {res.length ? (
        <>
          <p className="numbers">{plural(res.length, 'jeu convient', 'jeux conviennent')}</p>
          {slice.map((s, i) => (
            <Link key={s.game.id} to={`/jeu/${s.game.id}`} className={`result ${page === 0 && i === 0 ? 'best' : ''}`}>
              <Cover game={s.game} />
              <div style={{ minWidth: 0 }}>
                {page === 0 && i === 0 && <span className="tag now">Le meilleur choix</span>}
                <h3>{s.game.name}</h3>
                <p>{s.reasons.map((r, k) => (k ? r[0].toLowerCase() + r.slice(1) : r)).join(', ') || 'Convient à vos réglages'}</p>
                <p className="faint">
                  {playersLabel(s.game.minPlayers, s.game.maxPlayers)} joueurs, {durationLabel(s.game.minDuration, s.game.maxDuration)}
                </p>
              </div>
              <Score value={s.score} />
            </Link>
          ))}
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), window.scrollTo({ top: 0 }))} />
        </>
      ) : games.length ? (
        <Empty title="Aucune boîte pour cette soirée">
          <p>Donnez un peu plus de temps, ou retirez un type de jeu.</p>
        </Empty>
      ) : (
        <Empty title="Il faut d’abord des jeux">
          <p>Dès votre premier jeu ajouté, cette page dit s’il convient à la soirée.</p>
          <Link to="/ajouter" className="btn">
            Ajouter un jeu
          </Link>
        </Empty>
      )}
      </div>
        </div>
      </div>
    </>
  );
}
