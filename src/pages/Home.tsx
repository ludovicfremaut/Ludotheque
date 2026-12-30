import { Link } from 'react-router-dom';
import { atHome, collectionStats, dailySeed, plural, draw, lastPlayed, seeded, suggest, daysSince } from '../core';
import { store, useStore } from '../services/store';
import { Cover, Empty, GameCard, ScoreRing, toast } from '../ui/components';
import { Shelf } from '../ui/paging';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Bonne nuit';
  if (h < 12) return 'Bonjour';
  if (h < 18) return 'Bel après-midi';
  return 'Bonsoir';
}

export default function Home() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const settings = useStore((s) => s.settings);
  const owned = games.filter((g) => g.status === 'owned');

  if (!owned.length)
    return (
      <div className="stack" style={{ gap: 24 }}>
        <section className="glass hero">
          <div className="stack">
            <span className="eyebrow">Bienvenue</span>
            <h1>
              Votre ludothèque, <em>sous la lune</em>.
            </h1>
            <p className="muted" style={{ maxWidth: 520 }}>
              Ajoutez vos jeux en les tapant, en scannant leur code-barres, en photographiant la boîte ou en important votre export Myludo ou BoardGameGeek. Ensuite, laissez le dé décider de la soirée.
            </p>
            <div className="row">
              <Link to="/ajouter" className="btn primary big">
                ➕ Ajouter mes jeux
              </Link>
              <button className="btn big" onClick={() => void store.loadDemo().catch(() => toast('Démo indisponible, réessayez'))}>
                ✨ Essayer avec une collection de démo
              </button>
            </div>
          </div>
          <div style={{ fontSize: 'clamp(5rem, 14vw, 9rem)', textAlign: 'center', filter: 'drop-shadow(0 20px 40px rgba(124,58,237,.6))' }}>🎲</div>
        </section>
        <div className="grid-2">
          {[
            ['📷', 'Scan & photo', 'Code-barres EAN ou photo de la boîte, l’app retrouve le jeu.'],
            ['🎲', 'Tirage au sort', 'Une machine à sous qui choisit le jeu du soir selon vos critères.'],
            ['✨', 'Ce soir on joue', 'Nombre de joueurs, durée, âge, envie : un score de correspondance pour chaque jeu.'],
            ['🔮', 'Gobelune', 'Votre compagnon de table conseille un jeu de votre étagère, ou une idée à découvrir.'],
          ].map(([i, t, d]) => (
            <div key={t} className="glass card stack" style={{ gap: 6 }}>
              <span style={{ fontSize: '1.8rem' }}>{i}</span>
              <h3>{t}</h3>
              <p className="faint">{d}</p>
            </div>
          ))}
        </div>
      </div>
    );

  const stats = collectionStats(games, plays);
  const here = atHome(games, loans);
  const daily = draw(here, {}, 'oublies', plays, [], seeded(dailySeed()));
  const tonight = suggest(here, { players: 4, time: 60 }, plays, 12);
  const forgotten = here
    .filter((g) => g.status === 'owned')
    .map((g) => ({ g, d: daysSince(lastPlayed(g.id, plays)) }))
    .sort((a, b) => b.d - a.d)
    .slice(0, 12);
  const recent = [...owned].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 12);

  return (
    <div className="stack" style={{ gap: 8 }}>
      <section className="glass hero">
        <div className="stack">
          <span className="eyebrow">
            {greeting()}
            {settings.playerName ? `, ${settings.playerName}` : ''}
          </span>
          <h1>
            On joue à <em>quoi</em> ce soir ?
          </h1>
          <p className="muted">
            {plural(stats.owned, 'jeu', 'jeux')} sur l’étagère, {plural(stats.plays, 'partie jouée', 'parties jouées')}
            {stats.neverPlayed.length ? `, ${plural(stats.neverPlayed.length, 'jamais sorti de sa boîte', 'jamais sortis de leur boîte')}` : ''}.
          </p>
          <div className="row">
            <Link to="/tirage" className="btn primary big shine">
              🎲 Lancer le dé
            </Link>
            <Link to="/ce-soir" className="btn big">
              ✨ Trouver le jeu idéal
            </Link>
          </div>
        </div>
        {daily && (
          <Link to={`/jeu/${daily.id}`} className="glass card stack" style={{ textDecoration: 'none', gap: 12, background: 'rgba(0,0,0,.2)' }}>
            <span className="eyebrow" style={{ color: 'var(--amber)' }}>
              🌙 Le jeu du jour
            </span>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <div style={{ width: 96, flex: 'none' }}>
                <Cover game={daily} />
              </div>
              <div className="stack" style={{ gap: 4 }}>
                <h3>{daily.name}</h3>
                <p className="faint">Tiré au sort parmi ceux qui prennent la poussière. Il change chaque jour.</p>
              </div>
            </div>
          </Link>
        )}
      </section>

      <div className="stats section" style={{ marginTop: 20 }}>
        <div className="glass stat">
          <b>{stats.owned}</b>
          <span>jeux possédés</span>
        </div>
        <div className="glass stat">
          <b>{stats.plays}</b>
          <span>parties jouées</span>
        </div>
        <div className="glass stat">
          <b>{stats.hours} h</b>
          <span>autour de la table</span>
        </div>
        <div className="glass stat">
          <b>{stats.wishlist}</b>
          <span>envies</span>
        </div>
      </div>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Suggestion</span>
            <h2>Pour une soirée à 4, en moins d’une heure</h2>
          </div>
          <Link to="/ce-soir" className="btn sm">
            Affiner
          </Link>
        </div>
        {tonight.length ? (
          <Shelf id="accueil-soir">
            {tonight.map((s) => (
              <GameCard
                key={s.game.id}
                game={s.game}
                extra={
                  <div className="row" style={{ padding: '0 4px', gap: 8 }}>
                    <ScoreRing value={s.score} size={38} stroke={4} />
                    <span className="faint" style={{ fontSize: '.75rem' }}>
                      {s.reasons[0]}
                    </span>
                  </div>
                }
              />
            ))}
          </Shelf>
        ) : (
          <Empty icon="🌘" title="Aucun jeu ne colle à ces critères" />
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">À ressortir</span>
            <h2>Ils prennent la poussière</h2>
          </div>
        </div>
        <Shelf id="accueil-oublies">
          {forgotten.map(({ g, d }) => (
            <GameCard key={g.id} game={g} extra={<span className="tag amber" style={{ marginLeft: 4, width: 'fit-content' }}>{d === Infinity ? 'Jamais joué' : d <= 0 ? 'aujourd’hui' : `il y a ${d} j`}</span>} />
          ))}
        </Shelf>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Récemment ajoutés</span>
            <h2>Les derniers arrivés</h2>
          </div>
          <Link to="/collection" className="btn sm">
            Toute la collection
          </Link>
        </div>
        <Shelf id="accueil-recents">
          {recent.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </Shelf>
      </section>
    </div>
  );
}
