import { useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { classify, DURATION_LABEL, FAMILY_LABEL, fold, plural, WEIGHT_LABEL, shelves, lastPlayed, type Family, type Game } from '../core';
import { useSession } from '../services/session';
import { useStore } from '../services/store';
import { Empty, GameCard, PageHead, Segment, Spine, Upright, uprightWidth } from '../ui/components';
import { Icon } from '../ui/Icon';
import { Dropdown, FamilyPicker, Pager, Rack, useIsMobile, usePaged } from '../ui/paging';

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
  // Une recherche peut venir de l'adresse : #/collection?recherche=azul
  const [params, setParams] = useSearchParams();
  const asked = params.get('recherche');
  useEffect(() => {
    if (asked !== null) setQ(asked);
  }, [asked, setQ]);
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
      rating: (a, b) => (b.myRating ?? 0) - (a.myRating ?? 0),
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
  // Ce qu'on tape remplace la recherche de l'adresse.
  const type = (text: string) => {
    if (asked !== null) setParams({}, { replace: true });
    setQ(text);
  };
  const filtered = !!q || show !== 'mine' || players > 0 || fams.length > 0;
  const reset = () => {
    type('');
    setShow('mine');
    setPlayers(0);
    setFams([]);
  };
  const shelfLabel = (k: string) =>
    shelfBy === 'family' ? FAMILY_LABEL[k as Family] : shelfBy === 'duration' ? DURATION_LABEL[k as keyof typeof DURATION_LABEL] : WEIGHT_LABEL[k as keyof typeof WEIGHT_LABEL];

  return (
    <>
      <PageHead
        title="Collection"
        tab={q ? `« ${q} » dans la collection` : 'Collection'}
        action={
          <Link to="/ajouter" className="btn primary">
            <Icon n="ajouter" /> Ajouter un jeu
          </Link>
        }
      >
        Tous vos jeux. Cherchez un nom ou filtrez, puis touchez une boîte pour ouvrir sa fiche.
      </PageHead>
      <div className="page">
        <div className="desk">
          <div className="sheet">
        <div className="search">
          <Icon n="chercher" />
          <input className="input" type="search" placeholder="Rechercher un jeu" value={q} onChange={(e) => type(e.target.value)} aria-label="Rechercher" />
        </div>
        <div className="filters four">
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
            { value: 'grille', label: <><Icon n="grille" size={17} /> Boîtes</> },
            { value: 'liste', label: <><Icon n="liste" size={17} /> Liste</> },
            { value: 'etageres', label: <><Icon n="collection" size={17} /> Rayons</> },
          ]}
        />
          </div>
          <div className="stack" style={{ gap: 18, minWidth: 0 }}>
      <div className="row between" ref={top} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
        <p className="numbers">{plural(list.length, 'jeu', 'jeux')}</p>
        {filtered && (
          <button className="btn ghost sm" onClick={reset}>
            Effacer la recherche et les filtres
          </button>
        )}
      </div>

      {!list.length ? (
        !games.length ? (
          <Empty title="Votre étagère attend sa première boîte">
            <p>Ajoutez un jeu : il se range tout seul par type, durée et difficulté.</p>
            <Link to="/ajouter" className="btn">
              Ajouter un premier jeu
            </Link>
          </Empty>
        ) : (
          <Empty title={q ? `Aucun jeu ne répond à « ${q} »` : 'Aucune boîte avec ces filtres'}>
            <p>{q ? 'Vérifiez le nom, ou cherchez un seul mot du titre. S’il manque à votre collection, ajoutez-le.' : 'Retirez un filtre pour revoir vos jeux.'}</p>
            <button className="btn" onClick={reset}>
              Revoir toute la collection
            </button>
          </Empty>
        )
      ) : view === 'grille' ? (
        <div className="grid">
          {slice.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </div>
      ) : view === 'liste' ? (
        <div className="pile">
          {slice.map((g) => (
            <Spine
              key={g.id}
              game={g}
              more={
                <>
                  <span className="kind">{FAMILY_LABEL[classify(g).families[0]] ?? ''}</span>
                  {g.favorite && <Icon n="envies" size={15} fill />}
                  {g.myRating ? (
                    <span>
                      <Icon n="note" size={15} fill /> {g.myRating.toLocaleString('fr-FR')}
                    </span>
                  ) : null}
                </>
              }
            />
          ))}
          <div className="plank" />
        </div>
      ) : (
        <div className="stack" style={{ gap: 28 }}>
          {shelves(list, shelfBy).map(([k, gs]) => (
            <section key={k}>
              <div className="section-head">
                <h2>{shelfLabel(k)}</h2>
                <span>{plural(gs.length, 'boîte')}</span>
              </div>
              <Rack id={`rayon-${k}`} rows={2} items={gs} width={uprightWidth} render={(g) => <Upright key={g.id} game={g} />} />
            </section>
          ))}
        </div>
      )}
      {view !== 'etageres' && <Pager page={page} pages={pages} onChange={goTo} />}
          </div>
        </div>
      </div>
    </>
  );
}
