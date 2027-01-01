import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { classify, collectionStats, exportCsv, hashOf, lastMonths, localDay, plural, type Family } from '../core';
import { download } from '../services/image';
import { store, useStore, type State } from '../services/store';
import { isNative, PRIVACY_URL, SUPPORT_URL } from '../services/native';
import AiSettings from '../ui/AiSettings';
import { ask, colourOf, Cover, Empty, GameCard, PageHead, Pawn, Pawns, Spine, toast, Upright, uprightWidth } from '../ui/components';
import { Icon } from '../ui/Icon';
import { Pager, Rack, Shelf, useIsMobile, usePaged } from '../ui/paging';

export function Wishlist() {
  const all = useStore((s) => s.games);
  const wish = all.filter((g) => g.status === 'wishlist' || g.status === 'preordered');
  const { page, pages, slice, setPage } = usePaged('envies', wish, useIsMobile() ? 12 : 24);
  return (
    <>
      <PageHead
        title="Liste d’envies"
        action={
          wish.length > 0 && (
            <Link to="/compagnon" className="btn primary">
              <Icon n="idee" /> Trouver une idée
            </Link>
          )
        }
      >
        Les jeux que vous voulez ou que vous attendez. Ouvrez-en un pour dire que vous l’avez.
      </PageHead>
      <div className="page">
      {wish.length ? (
        <>
          <div className="grid">
            {slice.map((g) => (
              <GameCard key={g.id} game={g} />
            ))}
            {page === pages - 1 && (
              <Link to="/compagnon" className="box-blank next">
                Et la prochaine ?
              </Link>
            )}
          </div>
          <Pager page={page} pages={pages} onChange={(p) => (setPage(p), window.scrollTo({ top: 0 }))} />
        </>
      ) : (
        <Empty title="Aucune envie pour l’instant">
          <p>Gobelune propose des jeux récents proches de votre collection. Touchez « Je le veux » : ils se rangent ici.</p>
          <Link to="/compagnon" className="btn primary">
            <Icon n="idee" /> Trouver une idée
          </Link>
        </Empty>
      )}
      </div>
    </>
  );
}

export function Loans() {
  const loans = useStore((s) => s.loans);
  const games = useStore((s) => s.games);
  const active = loans.filter((l) => !l.returnedAt);
  const past = loans.filter((l) => l.returnedAt);
  const history = usePaged('prets', past, 10);
  // Autour de chaque place vide, ses voisines : on la trouve sans feuilleter toute l'étagère.
  const around = useIsMobile() ? 2 : 6;
  const sorted = games.filter((x) => x.status === 'owned').sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const gaps = sorted.flatMap((x, i) => (active.some((l) => l.gameId === x.id) ? [i] : []));
  const shelf = sorted.filter((_, i) => gaps.some((k) => Math.abs(k - i) <= around));
  const g = (id: string) => games.find((x) => x.id === id);
  return (
    <>
      <PageHead title="Prêts">Qui a emprunté quoi, et depuis quand. Touchez « Rendu » quand la boîte revient.</PageHead>
      <div className="page">
      {active.length ? (
        <>
          <section className="loans">
            {active.map((l) => {
              const game = g(l.gameId);
              if (!game) return null;
              const days = Math.floor((Date.now() - new Date(l.since).getTime()) / 86_400_000);
              return (
                <div key={l.id} className="loan">
                  <Spine game={game} right="" />
                  <Pawn name={l.borrower} size={62} />
                  <p>
                    Chez <b>{l.borrower}</b>, {days < 1 ? 'depuis aujourd’hui' : `depuis ${plural(days, 'jour')}`}
                  </p>
                  <button className="btn" onClick={() => (store.giveBack(l.id), toast('Retour enregistré'))}>
                    <Icon n="rendu" size={18} /> Rendu
                  </button>
                </div>
              );
            })}
          </section>
          <section>
            <div className="section-head">
              <h2>Les places vides</h2>
              <span>Une boîte prêtée laisse sa place sur l’étagère, au nom de qui l’a.</span>
            </div>
            <Rack id="places-vides" rows={3} items={shelf} width={uprightWidth} render={(x) => <Upright key={x.id} game={x} lentTo={active.find((l) => l.gameId === x.id)?.borrower} />} />
          </section>
        </>
      ) : (
        <Empty title="Toutes vos boîtes sont à la maison">
          <p>Quand un ami repart avec un jeu, ouvrez sa fiche et touchez « Prêter ».</p>
          <Link to="/collection" className="btn">
            Choisir un jeu à prêter
          </Link>
        </Empty>
      )}
      {past.length > 0 && (
        <section className="sheet">
          <h2>Déjà revenus</h2>
          <ul className="returned">
            {history.slice.map((l) => (
              <li key={l.id}>
                <Pawn name={l.borrower} size={34} />
                <span>
                  <b>{g(l.gameId)?.name}</b>, rendu par {l.borrower} le {new Date(l.returnedAt!).toLocaleDateString('fr-FR')}
                </span>
              </li>
            ))}
          </ul>
          <Pager compact page={history.page} pages={history.pages} onChange={history.setPage} />
        </section>
      )}
      </div>
    </>
  );
}

export function Stats() {
  const games = useStore((s) => s.games);
  const plays = useStore((s) => s.plays);
  const s = collectionStats(games, plays);
  const owned = games.filter((g) => g.status === 'owned');
  const months = new Map<string, number>();
  for (const p of plays) {
    const k = localDay(new Date(p.date)).slice(0, 7);
    months.set(k, (months.get(k) ?? 0) + 1);
  }
  const recentMonths = lastMonths(6).map((d) => {
    const k = localDay(d).slice(0, 7);
    return { k, label: d.toLocaleDateString('fr-FR', { month: 'short' }), n: months.get(k) ?? 0 };
  });
  const maxM = Math.max(1, ...recentMonths.map((m) => m.n));

  return (
    <>
      <PageHead title="Statistiques">Ce que vous jouez vraiment : vos parties par mois, vos champions, et les boîtes sans partie notée.</PageHead>
      <div className="page">
      <div className="stats">
        <div>
          <b>{s.owned}</b>
          <span>jeux</span>
        </div>
        <div>
          <b>{s.plays}</b>
          <span>parties</span>
        </div>
        <div>
          <b>{s.hours} h</b>
          <span>de jeu</span>
        </div>
        <div>
          <b>{s.owned ? Math.round((1 - s.neverPlayed.length / s.owned) * 100) : 0}%</b>
          <span>de la collection jouée</span>
        </div>
      </div>
      <div className="masonry">
        <section className="sheet">
          <h2>Parties par mois</h2>
          <div className="months">
            {recentMonths.map((m) => (
              <div key={m.k} className="month">
                <b>{m.n || ''}</b>
                {/* Une boîte par partie, jusqu'à huit ; au-delà, la pile garde ses proportions. */}
                {Array.from({ length: maxM > 8 ? Math.round((m.n / maxM) * 8) : m.n }, (_, i) => (
                  <i key={i} />
                ))}
                <span>{m.label}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="sheet">
          <h2>Vos types de jeux</h2>
          {s.families.length ? (
            s.families.map((f) => {
              const boxes = owned.filter((x) => classify(x).families.includes(f.key as Family));
              return (
                <div key={f.key} className="family">
                  <span>{f.label}</span>
                  {/* La barre est faite des boîtes elles-mêmes, debout, à leur couleur. */}
                  <span className="mini-rack" aria-hidden>
                    {boxes.slice(0, 40).map((x) => (
                      <i key={x.id} className={colourOf(x)} style={{ height: 20 + (hashOf(x.name) % 4) * 3 }} />
                    ))}
                  </span>
                  <b>{f.count}</b>
                </div>
              );
            })
          ) : (
            <p>Chaque jeu ajouté est classé tout seul : coopératif, ambiance, stratégie…</p>
          )}
        </section>
        <section className="sheet">
          <h2>Les plus joués</h2>
          {s.topPlayed.length ? (
            <div className="pile">
              {s.topPlayed.map(({ game, count }) => (
                <Spine key={game.id} game={game} right={`${count} fois`} />
              ))}
              <div className="plank" />
            </div>
          ) : (
            <p className="faint">Notez vos parties pour voir apparaître le podium.</p>
          )}
        </section>
        <section className="sheet">
          <h2>Qui gagne</h2>
          {s.champions.length > 0 && <p className="faint">Le nombre de victoires, sous chaque pion.</p>}
          {s.champions.length ? (
            <div className="podium">
              {s.champions.slice(0, 5).map(([name, n]) => (
                <div key={name}>
                  <Pawn name={name} size={64} />
                  <i style={{ height: 14 + Math.round((n / s.champions[0][1]) * 76) }}>{n}</i>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="faint">Indiquez le gagnant de vos parties.</p>
          )}
          {s.neverPlayed.length > 0 && (
            <>
              <h3>{plural(s.neverPlayed.length, 'boîte sans partie notée', 'boîtes sans partie notée')}</h3>
              <Shelf id="jamais-joues" min={110}>
                {s.neverPlayed.map((g) => (
                  <Link key={g.id} to={`/jeu/${g.id}`} style={{ textDecoration: 'none' }}>
                    <Cover game={g} />
                    <span className="faint shelf-name">{g.name}</span>
                  </Link>
                ))}
              </Shelf>
            </>
          )}
        </section>
      </div>
      </div>
    </>
  );
}

export function Settings() {
  const settings = useStore((s) => s.settings);
  const state = useStore((s) => s);
  const [name, setName] = useState(settings.playerName);
  const file = useRef<HTMLInputElement>(null);
  const owned = state.games.filter((g) => g.status === 'owned');
  const gone = state.games.filter((g) => g.status === 'sold').length;
  const wished = state.games.length - owned.length - gone;
  const around = [...new Set([settings.playerName, ...settings.friends].filter(Boolean))].slice(0, 8);

  const save = (name: string, content: string, type: string) => download(name, content, type).catch(() => toast('Export impossible, réessayez'));

  return (
    <>
      <PageHead title="Réglages">Votre prénom, l’IA de Gobelune, et la copie de sécurité de votre collection.</PageHead>
      <div className="page">
      <div className="masonry">
      <section className="sheet">
        <h2>Autour de la table</h2>
        {around.length > 0 && <Pawns names={around} />}
        <label className="field">
          Votre prénom
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => store.updateSettings({ playerName: name })} />
        </label>
        <label className="field">
          Ceux qui jouent avec vous, séparés par des virgules
          <input className="input" defaultValue={settings.friends.join(', ')} onBlur={(e) => store.updateSettings({ friends: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
        </label>
      </section>
      <AiSettings />
      <section className="sheet">
        <h2>Copie de sécurité</h2>
        {state.games.length > 0 && <p className="numbers">{[plural(owned.length, 'jeu', 'jeux'), wished && plural(wished, 'envie'), gone && plural(gone, 'jeu vendu', 'jeux vendus')].filter(Boolean).join(', ')} et {plural(state.plays.length, 'partie')} à garder</p>}
        {owned.length > 0 && (
          <span className="mini-rack big" aria-hidden>
            {owned.slice(0, 60).map((x) => (
              <i key={x.id} className={colourOf(x)} style={{ height: 40 + (hashOf(x.name) % 4) * 6 }} />
            ))}
          </span>
        )}
        <p className="note">{isNative ? 'Vos données sont sur cet appareil et suivent sa sauvegarde automatique (iCloud ou Google) si elle est activée. Exportez-les de temps en temps.' : 'Vos données sont stockées uniquement sur cet appareil. Exportez-les régulièrement.'}</p>
        <div className="row">
          <button className="btn soft" onClick={() => save(`ludotheque-${localDay()}.csv`, exportCsv(state.games), 'text/csv;charset=utf-8')}>
            <Icon n="csv" /> Exporter en CSV
          </button>
          <button
            className="btn soft"
            onClick={() => {
              const { ready: _r, ...data } = state as State;
              void save(`ludotheque-sauvegarde-${localDay()}.json`, JSON.stringify(data, null, 1), 'application/json');
            }}
          >
            <Icon n="sauver" /> Sauvegarde complète (JSON)
          </button>
          <button className="btn soft" onClick={() => file.current?.click()}>
            <Icon n="restaurer" /> Restaurer une sauvegarde
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const data = JSON.parse(await f.text());
                if (!Array.isArray(data.games)) throw new Error();
                if (await ask(`Remplacer la ludothèque actuelle par cette sauvegarde (${data.games.length} jeux) ?`)) {
                  store.replaceAll(data);
                  toast('Sauvegarde restaurée');
                }
              } catch {
                toast('Fichier de sauvegarde invalide');
              }
            }}
          />
        </div>
      </section>
      <section className="sheet">
        <h2>Repartir de zéro</h2>
        <div className="row">
          <button className="btn soft" onClick={async () => (await ask('Charger la collection de démo ? Vos jeux actuels seront remplacés.')) && void store.loadDemo().catch(() => toast('Démo indisponible, réessayez'))}>
            Charger la démo
          </button>
          <button className="btn soft danger" onClick={async () => { if (await ask('Tout effacer ? Cette action est irréversible.')) { store.replaceAll({}); toast('Ludothèque vidée'); } }}>
            <Icon n="supprimer" /> Tout effacer
          </button>
        </div>
      </section>
      <section className="sheet">
        <h2>À propos</h2>
        <p className="note">Ludothèque {__APP_VERSION__}, par letempsdunsite.</p>
        <p className="note">
          Catalogue des jeux : données de <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">Wikidata</a>, domaine public (<a href="https://creativecommons.org/publicdomain/zero/1.0/deed.fr" target="_blank" rel="noopener noreferrer">CC0</a>). Codes-barres : contient des données d’<a href="https://world.openproductsfacts.org" target="_blank" rel="noopener noreferrer">Open Products Facts</a>, sous licence <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL</a>. Vignettes dessinées pour l’app.
        </p>
        <div className="row">
          <a className="btn soft" href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
            <Icon n="cadenas" /> Confidentialité
          </a>
          <a className="btn soft" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
            <Icon n="aide" /> Assistance
          </a>
        </div>
      </section>
      </div>
      </div>
    </>
  );
}
