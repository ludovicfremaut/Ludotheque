import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { classify, durationLabel, FAMILY_LABEL, hashOf, ownImage, playersLabel, type Game } from '../core';
import { PRIVACY_URL } from '../services/native';
import { useStore } from '../services/store';
import { Gobelin, Icon } from './Icon';
import { Vignette } from './Vignette';

type Named = Partial<Game> & { name: string };
const COLOURS = ['rouge', 'bleu', 'vert', 'orange', 'blanc', 'encre', 'bordeaux', 'canard'];
export const colourOf = (g: Named) => `boite b-${COLOURS[(hashOf(g.name) >>> 5) % COLOURS.length]}`;
/** Plus la partie est longue, plus la boîte est épaisse : c'est la règle de toutes les boîtes de l'app. */
const thickness = (g: Named) => {
  const t = ((g.minDuration ?? 30) + (g.maxDuration ?? g.minDuration ?? 30)) / 2;
  return t < 20 ? 0 : t <= 45 ? 1 : t <= 90 ? 2 : 3;
};

/** Haut de page : le nom, la phrase qui dit à quoi la page sert, et le titre de l'onglet. */
export function PageHead({ title, tab = title, children, action }: { title: string; tab?: string; children: ReactNode; action?: ReactNode }) {
  useTab(tab);
  return (
    <header className="lid">
      <div className="lid-in">
        <div>
          <h1>{title}</h1>
          <p className="lead">{children}</p>
        </div>
        {action}
      </div>
    </header>
  );
}
export function useTab(name: string) {
  useEffect(() => {
    document.title = name ? `${name} · Ludothèque` : 'Ludothèque : on joue à quoi ce soir ?';
  }, [name]);
}

/** La boîte vue de face : son nom et son dessin, ou la photo prise par la personne. */
export function Cover({ game, className = '' }: { game: Named; className?: string }) {
  const image = ownImage(game.image);
  const [broken, setBroken] = useState<string>();
  if (image && broken !== image)
    return (
      <div className={`cover ${className}`}>
        <img src={image} alt={game.name} loading="lazy" onError={() => setBroken(image)} />
      </div>
    );
  const longest = Math.max(...game.name.split(/[\s-]+/).map((w) => w.length));
  const size = Math.max(5.5, Math.min(21, 150 / Math.max(longest, 7), 84 / Math.sqrt(game.name.length)));
  return (
    <div className={`cover drawn ${colourOf(game)} ${className}`} role="img" aria-label={game.name}>
      <span className="cover-name" style={{ fontSize: `${size}cqw` }}>
        {game.name}
      </span>
      <Vignette game={game} />
    </div>
  );
}

const facts = (g: Game) => (
  <>
    <span>
      <Icon n="joueurs" size={15} /> {playersLabel(g.minPlayers, g.maxPlayers)}
    </span>
    <span>
      <Icon n="duree" size={15} /> {durationLabel(g.minDuration, g.maxDuration)}
    </span>
  </>
);

/** Une boîte couchée, vue par la tranche : l'élément de la pile. */
export function Spine({ game, right, more, level, width, still = false }: { game: Game; right?: ReactNode; more?: ReactNode; level?: number; width?: number; still?: boolean }) {
  const h = hashOf(game.name);
  const style = (width !== undefined ? { '--w': `${width}%`, '--dx': '0%' } : { '--dx': `${(h >>> 3) % 6}%`, '--w': `${100 - ((h >>> 3) % 6) - ((h >>> 7) % 5)}%` }) as CSSProperties;
  const cls = `spine ${colourOf(game)} t${level ?? thickness(game)}`;
  const inside = (
    <>
      <b>{game.name}</b>
      <span className="facts">{right ?? facts(game)}{more}</span>
    </>
  );
  return still ? (
    <div className={cls} style={style}>
      {inside}
    </div>
  ) : (
    <Link to={`/jeu/${game.id}`} className={cls} style={style}>
      {inside}
    </Link>
  );
}

/** Une boîte debout sur l'étagère. */
export function Upright({ game, lentTo }: { game: Game; lentTo?: string }) {
  const height = 196 + (hashOf(game.name) % 5) * 9;
  // Prêtée : il reste sa place vide, au nom de la personne qui l'a.
  if (lentTo)
    return (
      <Link to={`/jeu/${game.id}`} className={`upright gone t${thickness(game)}`} style={{ height }} aria-label={`${game.name}, chez ${lentTo}`} title={`${game.name}, chez ${lentTo}`}>
        <b>chez {lentTo}</b>
      </Link>
    );
  return (
    <Link to={`/jeu/${game.id}`} className={`upright ${colourOf(game)} t${thickness(game)}`} style={{ height }} title={game.name}>
      {/* Un long nom s'écrit plus petit, pour tenir en entier sur la tranche quand c'est possible. */}
      <b style={{ fontSize: `min(1em, ${Math.max(17, Math.round(392 / game.name.length))}px)` }}>{game.name}</b>
    </Link>
  );
}
export const uprightWidth = (g: Game) => [38, 46, 58, 74][thickness(g)];

const PAWNS = COLOURS.filter((c) => c !== 'blanc');
/** Un joueur : un pion de bois, toujours de la même couleur pour le même prénom. */
export function Pawn({ name, size = 54 }: { name: string; size?: number }) {
  // Dans l'ordre des joueurs connus : deux habitués n'ont pas la même couleur. Un inconnu la tient de son nom.
  const me = useStore((s) => s.settings.playerName);
  const friends = useStore((s) => s.settings.friends);
  const rank = [...new Set([me, ...friends].filter(Boolean))].indexOf(name);
  const colour = PAWNS[(rank < 0 ? hashOf(name) >>> 5 : rank) % PAWNS.length];
  return (
    <svg className={`pawn boite b-${colour}`} width={size * 0.74} height={size} viewBox="0 0 40 54" aria-hidden>
      <path d="M20 2a11 11 0 0 1 7 19.500c3 2 4 3 4 5H27c0 8 4 13 7 17H6c3-4 7-9 7-17H9c0-2 1-3 4-5A11 11 0 0 1 20 2z" />
      <path className="foot" d="M5 43h30a3 3 0 0 1 3 3v8H2v-8a3 3 0 0 1 3-3z" />
    </svg>
  );
}
/** Les joueurs autour de la table, debout sur leur planche. Celui qu'on désigne avance. */
export function Pawns({ names, pick }: { names: string[]; pick?: string }) {
  return (
    <div className="pawns">
      {names.map((n, i) => (
        <div key={n + i} className={n === pick ? 'on' : ''}>
          <span className="stand">
            <Pawn name={n} size={78} />
          </span>
          <span title={n}>{n}</span>
        </div>
      ))}
    </div>
  );
}

const STATUS: Partial<Record<Game['status'], string>> = { wishlist: 'Envie', preordered: 'Précommandé', sold: 'Vendu' };
export function GameCard({ game }: { game: Game }) {
  const onLoan = useStore((s) => s.loans.some((l) => l.gameId === game.id && !l.returnedAt));
  const label = onLoan ? 'Prêté' : STATUS[game.status];
  return (
    <Link to={`/jeu/${game.id}`} className={`gcard ${colourOf(game)}`}>
      <span className="face">
        <Cover game={game} />
        {(game.favorite || label) && (
          <span className="marks">
            {game.favorite && (
              <span className="heart" role="img" aria-label="Coup de cœur">
                <Icon n="envies" size={16} fill />
              </span>
            )}
            {label && <span className="state">{label}</span>}
          </span>
        )}
      </span>
      <span className="side">
        {ownImage(game.image) && <b className="side-name">{game.name}</b>}
        <span className="facts">{facts(game)}</span>
      </span>
    </Link>
  );
}

export function FamilyTags({ game, max = 4 }: { game: Game; max?: number }) {
  const c = classify(game);
  return (
    <div className="row" style={{ gap: 6 }}>
      {c.families.slice(0, max).map((f) => (
        <span key={f} className="tag">
          {FAMILY_LABEL[f]}
        </span>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, max = 20, step = 1, format = String, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; format?: (n: number) => string; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} : moins`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <output>{format(value)}</output>
      <button type="button" aria-label={`${label} : plus`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}

export function Segment<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="segment" role="tablist" style={{ '--cols': options.length > 3 ? 2 : options.length } as CSSProperties}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} role="tab" aria-selected={o.value === value}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => void (root.style.overflow = before);
  }, [open]);
  // Ferme seulement si l'appui commence sur le fond (pas en sélectionnant du texte dans un champ).
  const downOnOverlay = useRef(false);
  if (!open) return null;
  return (
    <div className="overlay" onPointerDown={(e) => (downOnOverlay.current = e.target === e.currentTarget)} onClick={() => downOnOverlay.current && onClose()}>
      <div className="modal stack" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        {title && (
          <div className="row between">
            <h2>{title}</h2>
            <button className="btn ghost sm" onClick={onClose}>
              <Icon n="fermer" /> Fermer
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

let toastSetter: ((m: string | null) => void) | null = null;
export const toast = (m: string) => toastSetter?.(m);
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function Confetti({ burst }: { burst: number }) {
  if (!burst) return null;
  const colors = ['var(--rouge)', 'var(--bleu)', 'var(--vert)', 'var(--orange)', 'var(--blanc)'];
  return (
    <div className="confetti" key={burst} aria-hidden>
      {Array.from({ length: 60 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 10) * 0.04}s`, transform: `rotate(${i * 23}deg)` }} />
      ))}
    </div>
  );
}

/** Étagère vide : Gobelune dit quoi faire. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Gobelin size={92} />
      <div className="stack">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Rendu Markdown minimal (liens, gras, listes) pour les réponses du compagnon. */
export function MiniMarkdown({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1])
      parts.push(
        <a key={i++} href={m[2]} target="_blank" rel="noopener noreferrer">
          {m[1]}
        </a>,
      );
    else parts.push(<b key={i++}>{m[3]}</b>);
    last = re.lastIndex;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

interface AskOptions {
  title?: string;
  ok?: string;
  cancel?: string;
  /** Affiche le lien vers la politique de confidentialité. */
  privacy?: boolean;
}
type Ask = AskOptions & { message: string; resolve: (ok: boolean) => void };
let askSetter: ((a: Ask | null) => void) | null = null;
/** Confirmation intégrée (remplace window.confirm, bloqué dans certains conteneurs et laid sur mobile). */
export const ask = (message: string, options: AskOptions = {}) =>
  new Promise<boolean>((resolve) => (askSetter ? askSetter({ ...options, message, resolve }) : resolve(window.confirm(message))));
export function Asker() {
  const [a, setA] = useState<Ask | null>(null);
  useEffect(() => {
    askSetter = setA;
  }, []);
  const close = (ok: boolean) => {
    a?.resolve(ok);
    setA(null);
  };
  return (
    <Modal open={!!a} onClose={() => close(false)}>
      {a?.title && <h2>{a.title}</h2>}
      <p style={{ fontSize: '1.05rem', whiteSpace: 'pre-line' }}>{a?.message}</p>
      {a?.privacy && (
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          Lire la politique de confidentialité
        </a>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={() => close(false)}>
          {a?.cancel ?? 'Annuler'}
        </button>
        <button className="btn primary" onClick={() => close(true)} autoFocus>
          {a?.ok ?? 'Confirmer'}
        </button>
      </div>
    </Modal>
  );
}
