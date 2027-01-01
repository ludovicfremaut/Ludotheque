import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { buyLinks, classify, DURATION_LABEL, FAMILY_LABEL, durationLabel, fold, localDay, playersLabel, plural, WEIGHT_LABEL } from '../core';
import { store, useStore } from '../services/store';
import { ask, Cover, Empty, Modal, PageHead, Pawn, toast, Upright, uprightWidth } from '../ui/components';
import { Icon } from '../ui/Icon';
import GameForm from '../ui/GameForm';
import { Pager, Rack, usePaged } from '../ui/paging';

export default function GameDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const game = useStore((s) => s.games.find((g) => g.id === id));
  const all = useStore((s) => s.games);
  const loans = useStore((s) => s.loans);
  const allPlays = useStore((s) => s.plays);
  const plays = allPlays.filter((p) => p.gameId === id).sort((a, b) => b.date.localeCompare(a.date));
  const history = usePaged(`parties:${id}`, plays, 8);
  const loan = useStore((s) => s.loans.find((l) => l.gameId === id && !l.returnedAt));
  const friends = useStore((s) => s.settings.friends);
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const [lending, setLending] = useState(false);
  const [players, setPlayers] = useState('');
  const [winner, setWinner] = useState('');
  const [date, setDate] = useState(localDay());
  const [borrower, setBorrower] = useState('');

  if (!game)
    return (
      <>
        <PageHead title="Jeu introuvable">Cette fiche n’existe pas, ou le jeu a été supprimé de votre collection.</PageHead>
        <div className="page">
          <Empty title="Il n’y a pas de boîte à cet endroit">
            <Link to="/collection" className="btn">
              Revenir à la collection
            </Link>
          </Empty>
        </div>
      </>
    );
  const c = classify(game);
  // Types, catégories et mécaniques se recoupent souvent : chaque mot une seule fois.
  const words = [...new Map([...c.families.map((f) => FAMILY_LABEL[f]), ...game.categories, ...game.mechanics].map((w) => [fold(w), w])).values()].slice(0, 12);
  const near = all.filter((x) => x.status === 'owned' && c.families[0] && classify(x).families.includes(c.families[0])).sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : a.name.localeCompare(b.name, 'fr')));
  const wins = new Map<string, number>();
  plays.forEach((p) => p.winner && wins.set(p.winner, (wins.get(p.winner) ?? 0) + 1));

  return (
    <>
      <PageHead
        title={game.name}
        action={
          <button className="btn back" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/collection'))}>
            <Icon n="retour" /> Retour
          </button>
        }
      >
        Sa fiche : ce qu’il faut pour y jouer, vos parties, et à qui il est prêté.
      </PageHead>
      <div className="page">
      <section className="detail">
        <Cover game={game} />
        <div className="stack" style={{ gap: 22 }}>
          <div className="row" style={{ gap: 8 }}>
            {loan && <span className="tag now">Prêté à {loan.borrower}</span>}
            {game.status === 'wishlist' && <span className="tag now">Dans vos envies</span>}
            {game.status === 'preordered' && <span className="tag now">Précommandé</span>}
            {game.status === 'sold' && <span className="tag now">Vendu ou donné</span>}
            {game.location && (
              <span className="tag">
                <Icon n="lieu" size={16} /> {game.location}
              </span>
            )}
            {game.year && <span className="tag">{game.year}</span>}
            {game.publisher && <span className="tag">{game.publisher}</span>}
            {words.map((w) => (
              <span key={w} className="tag">
                {w}
              </span>
            ))}
          </div>
          {game.description && <p>{game.description}</p>}
          <div className="kv">
            <div>
              <Icon n="joueurs" />
              <b>{playersLabel(game.minPlayers, game.maxPlayers)}</b>
              <span>joueurs{game.bestPlayers ? `, idéal à ${game.bestPlayers}` : ''}</span>
            </div>
            <div>
              <Icon n="duree" />
              <b>{durationLabel(game.minDuration, game.maxDuration)}</b>
              <span>{DURATION_LABEL[c.duration].split(' · ')[0].toLowerCase()}</span>
            </div>
            <div>
              <Icon n="age" />
              <b>{game.age ? `${game.age} ans` : 'Inconnu'}</b>
              <span>âge conseillé</span>
            </div>
            <div>
              <Icon n="niveau" />
              <b>{WEIGHT_LABEL[c.weight]}</b>
              <span>difficulté{game.complexity ? ` ${game.complexity.toFixed(1)} sur 5` : ''}</span>
            </div>
            <div>
              <Icon n="note" />
              <b>{game.myRating ? `${game.myRating.toFixed(1)} sur 10` : 'Pas encore'}</b>
              <span>ma note</span>
            </div>
          </div>
          <div className="row">
            {game.status === 'owned' && (
              <button className="btn primary" onClick={() => (setDate(localDay()), setLogging(true))}>
                <Icon n="noter" /> Noter une partie
              </button>
            )}
            {(game.status === 'wishlist' || game.status === 'preordered') && (
              <button
                className="btn primary"
                onClick={() => {
                  store.patchGame(game.id, { status: 'owned', addedAt: new Date().toISOString() });
                  toast('Bienvenue sur l’étagère !');
                }}
              >
                <Icon n="colis" /> {game.status === 'preordered' ? 'Je l’ai reçu' : 'Je l’ai acheté'}
              </button>
            )}
            {game.status === 'owned' &&
              (loan ? (
                <button className="btn" onClick={() => (store.giveBack(loan.id), toast('Retour enregistré'))}>
                  <Icon n="rendu" /> Rendu
                </button>
              ) : (
                <button className="btn soft" onClick={() => setLending(true)}>
                  <Icon n="prets" /> Prêter
                </button>
              ))}
            <button className="btn soft" aria-pressed={!!game.favorite} onClick={() => store.patchGame(game.id, { favorite: !game.favorite })}>
              <Icon n="envies" fill={game.favorite} /> Coup de cœur
            </button>
            <button className="btn soft" onClick={() => setEditing(true)}>
              <Icon n="modifier" /> Modifier
            </button>
            <button
              className="btn soft danger"
              onClick={async () => {
                if (await ask(`Supprimer « ${game.name} » et son historique ?`)) {
                  store.removeGame(game.id);
                  toast('Jeu supprimé');
                  nav('/collection', { replace: true });
                }
              }}
            >
              <Icon n="supprimer" /> Supprimer
            </button>
          </div>
        </div>
      </section>

      <div className="cols">
        <section className="sheet">
          <h2>{plays.length ? plural(plays.length, 'partie') : 'Vos parties'}</h2>
          {plays.length ? (
            <table className="table">
              <tbody>
                {history.slice.map((p) => (
                  <tr key={p.id}>
                    <td>{new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td className="faint">{p.players.join(', ')}</td>
                    <td>{p.winner && (
                        <>
                          <Pawn name={p.winner} size={28} /> {p.winner}
                        </>
                      )}</td>
                    <td>
                      <button className="btn ghost sm" aria-label="Supprimer la partie" onClick={() => store.removePlay(p.id)}>
                        <Icon n="fermer" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="faint">Aucune pour l’instant. Après une partie, touchez « Noter une partie » : la date, les joueurs et le gagnant s’afficheront ici.</p>
          )}
          <Pager compact page={history.page} pages={history.pages} onChange={history.setPage} />
          {wins.size > 0 && (
            <p className="faint">
              Champion : {[...wins.entries()].sort((a, b) => b[1] - a[1])[0][0]} ({plural([...wins.entries()].sort((a, b) => b[1] - a[1])[0][1], 'victoire')})
            </p>
          )}
        </section>
        <section className="sheet">
          <h2>{game.status === 'owned' ? 'L’offrir ou trouver ses extensions' : 'Où l’acheter'}</h2>
          <p className="faint">Chaque lien ouvre la recherche de « {game.name} » dans la boutique.</p>
          <div className="row">
            {buyLinks(game.name).map((l) => (
              <a key={l.shop} href={l.url} target="_blank" rel="noopener noreferrer" className="btn soft">
                {l.shop} <Icon n="dehors" size={18} />
              </a>
            ))}
          </div>
        </section>
      </div>

      {near.length > 1 && (
        <section>
          <div className="section-head">
            <h2>À côté, sur l’étagère</h2>
            <span>{near.length > 2 ? 'Vos autres boîtes' : 'Votre autre boîte'} du même type : {FAMILY_LABEL[c.families[0]].toLowerCase()}.</span>
          </div>
          <Rack id={`voisines:${game.id}`} rows={1} items={near} width={uprightWidth} render={(x) => <Upright key={x.id} game={x} lentTo={loans.find((l) => l.gameId === x.id && !l.returnedAt)?.borrower} />} />
        </section>
      )}

      <Modal open={editing} onClose={() => setEditing(false)} title="Modifier le jeu">
        <GameForm
          initial={game}
          onSubmit={(g) => {
            store.upsertGame(g);
            setEditing(false);
            toast('Modifications enregistrées');
          }}
        />
      </Modal>

      <Modal open={logging} onClose={() => setLogging(false)} title="Nouvelle partie">
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            store.addPlay({ gameId: game.id, date: (date === localDay() ? new Date() : new Date(`${date}T12:00:00`)).toISOString(), players: players.split(',').map((s) => s.trim()).filter(Boolean), winner: winner || undefined });
            setLogging(false);
            setPlayers('');
            setWinner('');
            toast('Partie enregistrée');
          }}
        >
          <label className="field">
            Date
            <input className="input" type="date" required max={localDay()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            Joueurs (séparés par des virgules)
            <input className="input" list="friends" value={players} onChange={(e) => setPlayers(e.target.value)} placeholder="Camille, Max, Léa" />
          </label>
          {friends.length > 0 && (
            <div className="row" style={{ gap: 6 }}>
              {friends.map((f) => (
                <button type="button" key={f} className="chip" onClick={() => setPlayers((p) => (p.split(',').map((x) => x.trim()).includes(f) ? p : p ? `${p}, ${f}` : f))}>
                  + {f}
                </button>
              ))}
            </div>
          )}
          <label className="field">
            Gagnant·e
            <input className="input" value={winner} onChange={(e) => setWinner(e.target.value)} placeholder="Optionnel" />
          </label>
          <button className="btn primary" type="submit">
            Enregistrer la partie
          </button>
        </form>
      </Modal>

      <Modal open={lending} onClose={() => setLending(false)} title="Prêter ce jeu">
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!borrower.trim()) return;
            store.lend(game.id, borrower.trim());
            setLending(false);
            toast(`Prêté à ${borrower.trim()}`);
            setBorrower('');
          }}
        >
          <label className="field">
            À qui ?
            <input className="input" value={borrower} onChange={(e) => setBorrower(e.target.value)} autoFocus />
          </label>
          <button className="btn primary" type="submit">
            Confirmer le prêt
          </button>
        </form>
      </Modal>
      </div>
    </>
  );
}
