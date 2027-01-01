import { useRef, useState } from 'react';
import { ownImage, slugify, uid, type Game } from '../core';
import { fileToCover } from '../services/image';
import { Cover, toast } from './components';
import { Icon } from './Icon';

const list = (s: string) =>
  s
    .split(/[,|]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Fiche vierge. Joueurs et durée inconnus restent vides : le formulaire les demande au lieu de les inventer. */
export function emptyGame(partial: Partial<Game> = {}): Game {
  return {
    id: '',
    name: '',
    categories: [],
    mechanics: [],
    status: 'owned',
    addedAt: new Date().toISOString(),
    ...partial,
  } as Game;
}

export default function GameForm({ initial, onSubmit, submitLabel = 'Enregistrer' }: { initial: Game; onSubmit: (g: Game) => void; submitLabel?: string }) {
  const [g, setG] = useState<Game>(initial);
  const [cats, setCats] = useState(initial.categories.join(', '));
  const [mecs, setMecs] = useState(initial.mechanics.join(', '));
  const file = useRef<HTMLInputElement>(null);
  const photo = ownImage(g.image);
  const set = <K extends keyof Game>(k: K, v: Game[K]) => setG((x) => ({ ...x, [k]: v }));
  const n = (v: string) => (v === '' ? undefined : Number(v));

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!g.name.trim()) return;
        onSubmit({
          ...g,
          name: g.name.trim(),
          id: g.id || `${slugify(g.name)}-${uid().slice(0, 4)}`,
          maxPlayers: Math.max(g.minPlayers, g.maxPlayers || 0),
          maxDuration: Math.max(g.minDuration, g.maxDuration || 0),
          categories: list(cats),
          mechanics: list(mecs),
        });
      }}
    >
      <div className="row" style={{ alignItems: 'start', flexWrap: 'nowrap' }}>
        <div className="box-draft">
          {g.name.trim() || photo ? <Cover game={{ ...g, name: g.name.trim() || 'Votre jeu', categories: list(cats), mechanics: list(mecs) }} /> : <div className="box-blank">Votre boîte se dessine ici</div>}
          <button type="button" className="btn soft sm" onClick={() => file.current?.click()} aria-label="Photo du jeu">
            <Icon n="photo" /> {photo ? 'Changer' : 'Photo'}
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              set('image', await fileToCover(f));
            } catch {
              toast('Image illisible : essayez une photo JPEG ou PNG');
            }
          }}
        />
        <div className="stack grow" style={{ gap: 12 }}>
          <label className="field">
            Nom du jeu *
            <input className="input" required value={g.name} onChange={(e) => set('name', e.target.value)} placeholder="ex. Azul" />
          </label>
        </div>
      </div>
      <div className="form-grid two">
        <label className="field">
          Statut
          <select className="select" value={g.status} onChange={(e) => set('status', e.target.value as Game['status'])}>
            <option value="owned">Dans ma ludothèque</option>
            <option value="wishlist">Liste d’envies</option>
            <option value="preordered">Précommandé</option>
            <option value="sold">Vendu / donné</option>
          </select>
        </label>
        <label className="field">
          Année
          <input className="input" type="number" value={g.year ?? ''} onChange={(e) => set('year', n(e.target.value))} />
        </label>
      </div>
      <div className="form-grid">
        <label className="field">
          Joueurs min *
          <input className="input" type="number" min={1} required value={g.minPlayers || ''} onChange={(e) => set('minPlayers', Number(e.target.value))} />
        </label>
        <label className="field">
          Joueurs max *
          <input className="input" type="number" min={g.minPlayers || 1} required value={g.maxPlayers || ''} onChange={(e) => set('maxPlayers', Number(e.target.value))} />
        </label>
        <label className="field">
          Idéal à
          <input className="input" type="number" min={1} value={g.bestPlayers ?? ''} onChange={(e) => set('bestPlayers', n(e.target.value))} />
        </label>
        <label className="field">
          Âge min
          <input className="input" type="number" min={2} value={g.age ?? ''} onChange={(e) => set('age', n(e.target.value))} />
        </label>
        <label className="field">
          Durée min *
          <input className="input" placeholder="minutes" type="number" min={1} required value={g.minDuration || ''} onChange={(e) => set('minDuration', Number(e.target.value))} />
        </label>
        <label className="field">
          Durée max
          <input className="input" placeholder="minutes" type="number" min={1} value={g.maxDuration || ''} onChange={(e) => set('maxDuration', Number(e.target.value))} />
        </label>
        <label className="field">
          Complexité
          <input className="input" placeholder="1 à 5" type="number" step="0.1" min={1} max={5} value={g.complexity ?? ''} onChange={(e) => set('complexity', n(e.target.value))} />
        </label>
        <label className="field">
          Ma note
          <input className="input" placeholder="sur 10" type="number" step="0.5" min={0} max={10} value={g.myRating ?? ''} onChange={(e) => set('myRating', n(e.target.value))} />
        </label>
      </div>
      <div className="form-grid wide">
        <label className="field">
          Catégories, séparées par des virgules
          <input className="input" value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Coopératif, Fantastique" />
        </label>
        <label className="field">
          Mécaniques
          <input className="input" value={mecs} onChange={(e) => setMecs(e.target.value)} placeholder="Draft, Placement de tuiles" />
        </label>
        <label className="field">
          Éditeur
          <input className="input" value={g.publisher ?? ''} onChange={(e) => set('publisher', e.target.value || undefined)} />
        </label>
        <label className="field">
          Code-barres (EAN)
          <input className="input" inputMode="numeric" value={g.ean ?? ''} onChange={(e) => set('ean', e.target.value.replace(/\D/g, '') || undefined)} />
        </label>
        <label className="field">
          Emplacement
          <input className="input" value={g.location ?? ''} onChange={(e) => set('location', e.target.value || undefined)} placeholder="Étagère du salon" />
        </label>
      </div>
      <label className="field">
        Description / notes
        <textarea className="textarea" value={g.description ?? ''} onChange={(e) => set('description', e.target.value || undefined)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={!!g.favorite} onChange={(e) => set('favorite', e.target.checked)} /> Coup de cœur
      </label>
      <button className="btn primary big" type="submit">
        {submitLabel}
      </button>
    </form>
  );
}
