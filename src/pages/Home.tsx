import { Link } from 'react-router-dom';
import { atHome, collectionStats, dailySeed, draw, lastPlayed, minutesLabel, plural, seeded, suggest, daysSince, type Game } from '../core';
import { useSession } from '../services/session';
import { store, useStore } from '../services/store';
import { Cover, Spine, Stepper, toast, Upright, uprightWidth, useTab } from '../ui/components';
import { Gobelin, Icon } from '../ui/Icon';
import { Rack } from '../ui/paging';

/** La pile montrée avant le premier jeu ajouté. */
const EXAMPLES = [
  ['Dobble', 2, 8, 15],
  ['Azul', 2, 4, 40],
  ['Carcassonne', 2, 5, 45],
  ['Les Aventuriers du Rail', 2, 5, 75],
  ['Terraforming Mars', 1, 5, 120],
].map(([name, a, b, t]) => ({ id: String(name), name, minPlayers: a, maxPlayers: b, minDuration: t, maxDuration: t }) as Game);

export default function Home() {
  const games = useStore((s) => s.games);
  const playerName = useStore((s) => s.settings.playerName);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const [players, setPlayers] = useSession('soir:joueurs', 4);
  const [time, setTime] = useSession('soir:temps', 60);
  const [, setDrawPlayers] = useSession('tirage:joueurs', 4);
  const [, setDrawTime] = useSession('tirage:temps', 60);
  useTab('');
  const owned = games.filter((g) => g.status === 'owned');

  if (!owned.length)
    return (
      <>
        <header className="lid home-lid">
          <div className="stage">
            <div className="stage-text">
              <h1>On joue à quoi ce soir ?</h1>
              <p className="lead">Rangez ici vos jeux de société. Dites ensuite combien vous êtes et le temps que vous avez : le dé choisit une boîte sur l’étagère.</p>
              <div className="row" style={{ marginTop: 22 }}>
                <Link to="/ajouter" className="btn primary big">
                  Ajouter mes jeux
                </Link>
                <button className="btn" onClick={() => void store.loadDemo().catch(() => toast('Démo indisponible, réessayez'))}>
                  Essayer avec une collection de démo
                </button>
              </div>
            </div>
            <div>
              <p className="pile-note">Exemple de pile</p>
              <div className="pile">
                {EXAMPLES.map((g) => (
                  <Spine key={g.id} game={g} still />
                ))}
              </div>
            </div>
          </div>
        </header>
        <div className="page">
          <section className="steps">
            <h2>Trois gestes, et la soirée commence</h2>
            <ol>
              <li>
                <b>Posez vos boîtes.</b> Tapez un nom, scannez le code-barres, photographiez la boîte ou importez votre fichier Myludo ou BoardGameGeek.
              </li>
              <li>
                <b>Réglez la soirée.</b> Nombre de joueurs, temps, âge du plus jeune : les jeux qui ne conviennent pas restent sur l’étagère.
              </li>
              <li>
                <b>Lancez le dé.</b> Il tire au sort, ou Gobelune vous conseille si vous hésitez.
              </li>
            </ol>
          </section>
        </div>
      </>
    );

  const hello = playerName ? `${new Date().getHours() >= 18 || new Date().getHours() < 5 ? 'Bonsoir' : 'Bonjour'} ${playerName}. ` : '';
  const stats = collectionStats(games, plays);
  const here = atHome(games, loans);
  const fits = suggest(here, { players, time: time }, plays, 200);
  const top = fits.slice(0, 6);
  const daily = draw(here, {}, 'oublies', plays, [], seeded(dailySeed()));
  const waited = daily ? daysSince(lastPlayed(daily.id, plays)) : 0;
  const shelf = [...owned].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return (
    <>
      <header className="lid home-lid">
        <div className="stage">
          <div className="stage-text">
            <h1>On joue à quoi ce soir ?</h1>
            <p className="lead">{hello}Dites combien vous êtes et le temps que vous avez : les jeux qui conviennent montent sur la pile.</p>
            <div className="ask">
              <div className="field">
                Joueurs
                <Stepper label="Joueurs" value={players} onChange={setPlayers} max={20} />
              </div>
              <div className="field">
                Temps
                <Stepper label="Temps" value={time} onChange={setTime} min={15} max={300} step={15} format={minutesLabel} />
              </div>
            </div>
            <div className="row">
              <Link to="/tirage" className="btn primary big" onClick={() => (setDrawPlayers(players), setDrawTime(time))}>
                <Icon n="tirage" size={26} /> Lancer le dé
              </Link>
              {fits.length > top.length && (
                <Link to="/ce-soir" className="btn ghost">
                  Voir les {fits.length} jeux qui conviennent
                </Link>
              )}
            </div>
          </div>
          <div>
            <Gobelin size={74} className="on-top" />
            <div className="pile" aria-live="polite">
              {top.length ? top.map((s) => <Spine key={s.game.id} game={s.game} />) : <p className="pile-none">Aucun de vos jeux ne convient à {plural(players, 'joueur')} en {minutesLabel(time)}. Ajoutez un peu de temps.</p>}
            </div>
          </div>
        </div>
      </header>

      <div className="page">
        <section>
          <div className="section-head">
            <div>
              <h2>{plural(stats.owned, 'jeu', 'jeux')} sur l’étagère</h2>
              <p className="faint">Plus la boîte est épaisse, plus la partie est longue.</p>
            </div>
            <Link to="/ajouter" className="btn">
              <Icon n="ajouter" /> Ajouter un jeu
            </Link>
          </div>
          <Rack id="accueil-etagere" items={shelf} width={uprightWidth} render={(g) => <Upright key={g.id} game={g} />} end={<Gobelin size={84} />} />
        </section>

        {daily && (
          <section className="daily">
            <Link to={`/jeu/${daily.id}`}>
              <Cover game={daily} />
            </Link>
            <div className="stack">
              <h2>Et si vous ressortiez {daily.name} ?</h2>
              <p>{waited === Infinity ? 'Vous ne l’avez encore jamais noté dans vos parties.' : waited <= 1 ? 'Votre dernière partie est toute récente.' : `Votre dernière partie remonte à ${waited} jours.`} Une boîte oubliée est tirée au sort ici chaque jour.</p>
              <p className="numbers">
                {plural(stats.plays, 'partie jouée', 'parties jouées')}, {stats.hours} h autour de la table.
              </p>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
