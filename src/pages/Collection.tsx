import { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { classify, DURATION_LABEL, FAMILY_EMOJI, FAMILY_LABEL, fold, plural, WEIGHT_LABEL, shelves, lastPlayed, type Family, type Game } from '../core';
import { useSession } from '../services/session';
import { useStore } from '../services/store';
import { Empty, GameCard, GameRow, Segment } from '../ui/components';
import { Dropdown, FamilyPicker, Pager, Shelf, useIsMobile, usePaged } from '../ui/paging';

type Sort = 'name' | 'added' | 'rating' | 'duration' | 'played';
type View = 'grille' | 'liste' | 'etageres';
type Show = 'mine' | 'loaned' | 'preordered' | 'wishlist' | 'sold';

export default function Collection() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const loans = useStore((s) => s.loans);
  const [q, setQ] = useSession('jeux:recherche', '');
  const [show, setShow] = useSession<Show>('jeux:statut', 'mine');
  const [players, setPlayers] = useSession('jeux:joueurs', 0);
  const [fams, setFams] = useSession<Family[]>('jeux:types', []);
  const [sort, setSort] = useSession<Sort>('jeux:tri', 'name');
  const [view, setView] = useSession<View>('jeux:vue', 'grille');
  const [shelfBy, setShelfBy] = useSession<'family' | 'duration' | 'weight'>('jeux:etageres', 'family');
  const mobile = useIsMobile();
  const top = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const f = fold(q.trim());
    const out = new Set(loans.filter((l) => !l.returnedAt).map((l) => l.gameId));
    const kept: Record<Show, (g: Game) => boolean> = {
      mine: (g) => g.status === 'owned' || g.status === 'preordered',
      loaned: (g) => out.has(g.id),
      preordered: (g) => g.status === 'preordered',
      wishlist: (g) => g.status === 'wishlist',
      sold: (g) => g.status === 'sold',
    };
    const res = games
      .filter(kept[show])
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
    return res.sort(by[sort]);
  }, [games, plays, loans, q, show, players, fams, sort]);

  const filters = JSON.stringify([q, show, players, fams, sort, view]);
  const { page, pages, slice, setPage } = usePaged('jeux', list, view === 'liste' ? 20 : mobile ? 12 : 24, filters);
  const goTo = (p: number) => {
    setPage(p);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const filtered = !!q || show !== 'mine' || players > 0 || fams.length > 0;
  const reset = () => {
    setQ('');
    setShow('mine');
    setPlayers(0);
    setFams([]);
  };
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
          <input className="input" type="search" placeholder="Rechercher un jeu, un éditeur…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        </div>
        <div className="filters">
          <Dropdown label="Joueurs" value={players} onChange={setPlayers} options={[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: n === 0 ? 'Peu importe' : n === 8 ? '8 et plus' : plural(n, 'joueur') }))} />
          <FamilyPicker label="Type de jeu" value={fams} onChange={setFams} />
          <Dropdown<Show>
            label="Afficher"
            value={show}
            onChange={setShow}
            options={[
              { value: 'mine', label: 'Mes jeux' },
              { value: 'loaned', label: 'Prêtés' },
              { value: 'preordered', label: 'Précommandés' },
              { value: 'wishlist', label: 'Envies' },
              { value: 'sold', label: 'Vendus / donnés' },
            ]}
          />
          {view === 'etageres' ? (
            <Dropdown
              label="Ranger par"
              value={shelfBy}
              onChange={setShelfBy}
              options={[
                { value: 'family', label: 'Type' },
                { value: 'duration', label: 'Durée' },
                { value: 'weight', label: 'Complexité' },
              ]}
            />
          ) : (
            <Dropdown<Sort>
              label="Trier par"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'name', label: 'Nom A→Z' },
                { value: 'added', label: 'Derniers ajoutés' },
                { value: 'rating', label: 'Mieux notés' },
                { value: 'duration', label: 'Plus courts' },
                { value: 'played', label: 'Joués récemment' },
              ]}
            />
          )}
        </div>
        <Segment<View>
          value={view}
          onChange={setView}
          options={[
            { value: 'grille', label: '▦ Grille' },
            { value: 'liste', label: '☰ Liste' },
            { value: 'etageres', label: '🗂 Étagères' },
          ]}
        />
      </div>

      <div className="row between" ref={top} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
        <p className="faint">{plural(list.length, 'jeu', 'jeux')}</p>
        {filtered && (
          <button className="btn ghost sm" onClick={reset}>
            ✕ Effacer les filtres
          </button>
        )}
      </div>

      {!list.length ? (
        <Empty icon="🔭" title="Aucun jeu ici">
          <p className="faint">Modifiez les filtres ou ajoutez des jeux.</p>
        </Empty>
      ) : view === 'grille' ? (
        <div className="grid">
          {slice.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </div>
      ) : view === 'liste' ? (
        <div className="glass" style={{ padding: 8 }}>
          {slice.map((g) => (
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
              <Shelf id={`rayon-${k}`} rows={mobile ? 2 : 1}>
                {gs.map((g) => (
                  <GameCard key={g.id} game={g} />
                ))}
              </Shelf>
            </section>
          ))}
        </div>
      )}
      {view !== 'etageres' && <Pager page={page} pages={pages} onChange={goTo} />}
    </div>
  );
}
