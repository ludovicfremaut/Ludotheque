import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { classify, DURATION_LABEL, FAMILY_EMOJI, FAMILY_LABEL, fold, WEIGHT_LABEL, shelves, lastPlayed, type Family, type Game } from '../core';
import { useStore } from '../services/store';
import { Empty, GameCard, GameRow, Segment } from '../ui/components';

type Sort = 'name' | 'added' | 'rating' | 'duration' | 'played';
type View = 'grille' | 'liste' | 'etageres';
const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];

export default function Collection() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const [q, setQ] = useState('');
  const [players, setPlayers] = useState(0);
  const [fams, setFams] = useState<Family[]>([]);
  const [sort, setSort] = useState<Sort>('name');
  const [view, setView] = useState<View>('grille');
  const [shelfBy, setShelfBy] = useState<'family' | 'duration' | 'weight'>('family');

  const list = useMemo(() => {
    const f = fold(q);
    const out = games
      .filter((g) => g.status === 'owned' || g.status === 'preordered')
      .filter((g) => !f || fold([g.name, g.publisher, ...g.categories, ...g.mechanics].join(' ')).includes(f))
      .filter((g) => !players || (g.minPlayers <= players && g.maxPlayers >= players))
      .filter((g) => !fams.length || fams.some((x) => classify(g).families.includes(x)));
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      name: (a, b) => a.name.localeCompare(b.name, 'fr'),
      added: (a, b) => b.addedAt.localeCompare(a.addedAt),
      rating: (a, b) => (b.myRating ?? b.rating ?? 0) - (a.myRating ?? a.rating ?? 0),
      duration: (a, b) => a.minDuration - b.minDuration,
      played: (a, b) => (lastPlayed(b.id, plays) ?? '').localeCompare(lastPlayed(a.id, plays) ?? ''),
    };
    return out.sort(by[sort]);
  }, [games, plays, q, players, fams, sort]);

  const toggle = (f: Family) => setFams((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]));
  const shelfLabel = (k: string) =>
    shelfBy === 'family' ? `${FAMILY_EMOJI[k as Family]} ${FAMILY_LABEL[k as Family]}` : shelfBy === 'duration' ? DURATION_LABEL[k as keyof typeof DURATION_LABEL] : WEIGHT_LABEL[k as keyof typeof WEIGHT_LABEL];

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="row between">
        <div>
          <span className="eyebrow">Collection</span>
          <h1>Mes jeux</h1>
        </div>
        <Link to="/ajouter" className="btn primary">
          ➕ Ajouter
        </Link>
      </div>

      <div className="glass card stack">
        <div className="search">
          <input className="input" placeholder="Rechercher un jeu, un éditeur, une mécanique…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        </div>
        <div className="row chips" style={{ gap: 8 }}>
          <span className="faint">Joueurs :</span>
          {[0, 1, 2, 3, 4, 5, 6, 8].map((n) => (
            <button key={n} className={`chip ${players === n ? 'on' : ''}`} onClick={() => setPlayers(n)}>
              {n === 0 ? 'Tous' : n === 8 ? '8+' : n}
            </button>
          ))}
        </div>
        <div className="row chips" style={{ gap: 8 }}>
          {FAMILIES.map((f) => (
            <button key={f} className={`chip ${fams.includes(f) ? 'on' : ''}`} onClick={() => toggle(f)}>
              {FAMILY_EMOJI[f]} {FAMILY_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="row between">
          <Segment<View>
            value={view}
            onChange={setView}
            options={[
              { value: 'grille', label: '▦ Grille' },
              { value: 'liste', label: '☰ Liste' },
              { value: 'etageres', label: '🗂 Étagères auto' },
            ]}
          />
          {view === 'etageres' ? (
            <Segment
              value={shelfBy}
              onChange={setShelfBy}
              options={[
                { value: 'family', label: 'Par type' },
                { value: 'duration', label: 'Par durée' },
                { value: 'weight', label: 'Par complexité' },
              ]}
            />
          ) : (
            <select className="select" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
              <option value="name">Nom A→Z</option>
              <option value="added">Derniers ajoutés</option>
              <option value="rating">Mieux notés</option>
              <option value="duration">Plus courts</option>
              <option value="played">Joués récemment</option>
            </select>
          )}
        </div>
      </div>

      <p className="faint">
        {list.length} jeu{list.length > 1 ? 'x' : ''}
      </p>

      {!list.length ? (
        <Empty icon="🔭" title="Aucun jeu ici">
          <p className="faint">Modifiez les filtres ou ajoutez des jeux.</p>
        </Empty>
      ) : view === 'grille' ? (
        <div className="grid">
          {list.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </div>
      ) : view === 'liste' ? (
        <div className="glass" style={{ padding: 8 }}>
          {list.map((g) => (
            <GameRow key={g.id} game={g} right={<span className="faint">{(g.myRating ?? g.rating)?.toFixed(1) ?? ''}</span>} />
          ))}
        </div>
      ) : (
        <div className="stack" style={{ gap: 28 }}>
          {shelves(list, shelfBy).map(([k, gs]) => (
            <section key={k}>
              <div className="section-head">
                <h2>{shelfLabel(k)}</h2>
                <span className="faint">{gs.length}</span>
              </div>
              <div className="hscroll">
                {gs.map((g) => (
                  <GameCard key={g.id} game={g} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
