import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { buyLinks, classify, DURATION_LABEL, durationLabel, localDay, playersLabel, plural, WEIGHT_LABEL } from '../core';
import { store, useStore } from '../services/store';
import { ask, Cover, Empty, FamilyTags, Modal, toast } from '../ui/components';
import GameForm from '../ui/GameForm';
import { Pager, usePaged } from '../ui/paging';

export default function GameDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const game = useStore((s) => s.games.find((g) => g.id === id));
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
      <Empty icon="🕳️" title="Ce jeu n’existe pas (ou plus)">
        <Link to="/collection" className="btn">
          Retour à la collection
        </Link>
      </Empty>
    );
  const c = classify(game);
  const wins = new Map<string, number>();
  plays.forEach((p) => p.winner && wins.set(p.winner, (wins.get(p.winner) ?? 0) + 1));

  return (
    <div className="stack" style={{ gap: 24 }}>
      <button className="btn ghost sm" style={{ width: 'fit-content' }} onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/collection'))}>
        ← Retour
      </button>
      <section className="detail-head">
        <div style={{ position: 'relative' }}>
          <Cover game={game} />
        </div>
        <div className="stack">
          <div className="row" style={{ gap: 8 }}>
            {game.status === 'wishlist' && <span className="tag violet">💜 Liste d’envies</span>}
            {game.status === 'preordered' && <span className="tag teal">📦 Précommandé</span>}
            {game.status === 'sold' && <span className="tag">Vendu / donné</span>}
            {game.location && <span className="tag">📍 {game.location}</span>}
            {loan && <span className="tag amber">🤝 Prêté à {loan.borrower}</span>}
            {game.year && <span className="tag">{game.year}</span>}
            {game.publisher && <span className="tag">{game.publisher}</span>}
          </div>
          <h1>{game.name}</h1>
          <FamilyTags game={game} max={6} />
          {game.description && <p className="muted">{game.description}</p>}
          <div className="kv">
            <div>
              <b>{playersLabel(game.minPlayers, game.maxPlayers)}</b>
              <span>joueurs{game.bestPlayers ? ` · idéal ${game.bestPlayers}` : ''}</span>
            </div>
            <div>
              <b>{durationLabel(game.minDuration, game.maxDuration)}</b>
              <span>{DURATION_LABEL[c.duration].split(' · ')[0]}</span>
            </div>
            <div>
              <b>{game.age ? `${game.age}+` : '—'}</b>
              <span>âge</span>
            </div>
            <div>
              <b>{WEIGHT_LABEL[c.weight]}</b>
              <span>complexité {game.complexity?.toFixed(1) ?? ''}</span>
            </div>
            <div>
              <b>{(game.myRating ?? game.rating)?.toFixed(1) ?? '—'}</b>
              <span>{game.myRating ? 'ma note' : 'note communauté'}</span>
            </div>
            <div>
              <b>{plays.length}</b>
              <span>{plays.length > 1 ? 'parties' : 'partie'}</span>
            </div>
          </div>
          <div className="row">
            {game.status === 'owned' && (
              <button className="btn primary" onClick={() => (setDate(localDay()), setLogging(true))}>
                ✍️ Noter une partie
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
                {game.status === 'preordered' ? '📦 Je l’ai reçu' : '✅ Je l’ai acheté'}
              </button>
            )}
            {game.status === 'owned' &&
              (loan ? (
                <button className="btn" onClick={() => (store.giveBack(loan.id), toast('Retour enregistré'))}>
                  ↩️ Rendu
                </button>
              ) : (
                <button className="btn" onClick={() => setLending(true)}>
                  🤝 Prêter
                </button>
              ))}
            <button className="btn" onClick={() => store.patchGame(game.id, { favorite: !game.favorite })}>
              {game.favorite ? '💜 Coup de cœur' : '🤍 Coup de cœur'}
            </button>
            <button className="btn" onClick={() => setEditing(true)}>
              ✏️ Modifier
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                if (await ask(`Supprimer « ${game.name} » et son historique ?`)) {
                  store.removeGame(game.id);
                  toast('Jeu supprimé');
                  nav('/collection', { replace: true });
                }
              }}
            >
              🗑
            </button>
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="glass card stack">
          <h3>Historique des parties</h3>
          {plays.length ? (
            <table className="table">
              <tbody>
                {history.slice.map((p) => (
                  <tr key={p.id}>
                    <td>{new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td className="faint">{p.players.join(', ')}</td>
                    <td>{p.winner ? `🏆 ${p.winner}` : ''}</td>
                    <td>
                      <button className="btn ghost sm" aria-label="Supprimer la partie" onClick={() => store.removePlay(p.id)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="faint">Pas encore de partie enregistrée.</p>
          )}
          <Pager compact page={history.page} pages={history.pages} onChange={history.setPage} />
          {wins.size > 0 && (
            <p className="faint">
              Champion : 🏆 {[...wins.entries()].sort((a, b) => b[1] - a[1])[0][0]} ({plural([...wins.entries()].sort((a, b) => b[1] - a[1])[0][1], 'victoire')})
            </p>
          )}
        </section>
        <section className="glass card stack">
          <h3>{game.status === 'owned' ? 'Extensions, réassort, cadeau' : 'Où l’acheter'}</h3>
          <div className="stack" style={{ gap: 8 }}>
            {buyLinks(game.name).map((l, i) => (
              <a key={l.shop} href={l.url} target="_blank" rel="noopener noreferrer" className={`btn ${i === 0 ? 'primary' : ''}`} style={{ justifyContent: 'space-between' }}>
                <span>{l.shop}</span>
                <span>↗</span>
              </a>
            ))}
          </div>
          {(game.mechanics.length > 0 || game.categories.length > 0) && (
            <div className="row" style={{ gap: 6 }}>
              {[...game.categories, ...game.mechanics].map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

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
            toast('Partie enregistrée 🎉');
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
  );
}
