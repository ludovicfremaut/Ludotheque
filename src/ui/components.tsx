import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { classify, durationLabel, FAMILY_EMOJI, FAMILY_LABEL, hueOf, initials, ownImage, playersLabel, type Game } from '../core';
import { PRIVACY_URL } from '../services/native';
import { useStore } from '../services/store';
import { Vignette } from './Vignette';

export function Orbs() {
  return (
    <div className="orbs" aria-hidden>
      <span />
      <span />
      <span />
    </div>
  );
}

export function Cover({ game, className = '' }: { game: Partial<Game> & { name: string }; className?: string }) {
  const image = ownImage(game.image);
  const [broken, setBroken] = useState<string>();
  if (image && broken !== image)
    return (
      <div className={`cover ${className}`}>
        <img src={image} alt={game.name} loading="lazy" onError={() => setBroken(image)} />
      </div>
    );
  return (
    <div className={`cover gen ${className}`} style={{ '--h': hueOf(game.name) } as CSSProperties} role="img" aria-label={game.name}>
      <Vignette game={game} initials={initials(game.name)} />
    </div>
  );
}

export function ScoreRing({ value, size = 64, stroke = 6, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setV(value));
    return () => cancelAnimationFrame(t);
  }, [value]);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = value >= 75 ? 'var(--teal)' : value >= 50 ? 'var(--violet)' : 'var(--amber)';
  return (
    <div className="ring" style={{ width: size, height: size }} title={label ?? `${value}% de correspondance`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * v) / 100}
        />
      </svg>
      <span className="val" style={{ fontSize: size * 0.3 }}>
        {value}
      </span>
    </div>
  );
}

export function GameCard({ game, extra }: { game: Game; extra?: ReactNode }) {
  const onLoan = useStore((s) => s.loans.some((l) => l.gameId === game.id && !l.returnedAt));
  return (
    <Link to={`/jeu/${game.id}`} className="gcard">
      <div style={{ position: 'relative' }}>
        <Cover game={game} />
        {game.favorite && <span className="badge-fav">💜</span>}
        {onLoan && <span className="badge-loan">Prêté</span>}
        {game.status === 'wishlist' && <span className="badge-loan" style={{ background: 'var(--violet)' }}>Envie</span>}
        {game.status === 'preordered' && <span className="badge-loan" style={{ background: 'var(--teal)' }}>Précommandé</span>}
        {game.status === 'sold' && <span className="badge-loan" style={{ background: 'var(--ink-2)' }}>Vendu</span>}
      </div>
      <span className="title">{game.name}</span>
      <span className="meta">
        <span>👥 {playersLabel(game.minPlayers, game.maxPlayers)}</span>
        <span>⏱ {durationLabel(game.minDuration, game.maxDuration)}</span>
      </span>
      {extra}
    </Link>
  );
}

export function GameRow({ game, right }: { game: Game; right?: ReactNode }) {
  const c = classify(game);
  return (
    <Link to={`/jeu/${game.id}`} className="list-row">
      <Cover game={game} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{game.name}</div>
        <div className="faint">
          👥 {playersLabel(game.minPlayers, game.maxPlayers)} · ⏱ {durationLabel(game.minDuration, game.maxDuration)} · {c.families.slice(0, 2).map((f) => FAMILY_LABEL[f]).join(', ')}
        </div>
      </div>
      {right}
    </Link>
  );
}

export function FamilyTags({ game, max = 4 }: { game: Game; max?: number }) {
  const c = classify(game);
  return (
    <div className="row" style={{ gap: 6 }}>
      {c.families.slice(0, max).map((f) => (
        <span key={f} className="tag violet">
          {FAMILY_EMOJI[f]} {FAMILY_LABEL[f]}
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
      <div className="glass modal stack" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        {title && (
          <div className="row between">
            <h2>{title}</h2>
            <button className="btn ghost sm" onClick={onClose} aria-label="Fermer">
              ✕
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
  const colors = ['#a78bfa', '#2dd4bf', '#fbbf24', '#fb7185', '#ffffff'];
  return (
    <div className="confetti" key={burst} aria-hidden>
      {Array.from({ length: 60 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 10) * 0.04}s`, transform: `rotate(${i * 23}deg)` }} />
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="glass empty stack" style={{ alignItems: 'center' }}>
      <div className="big">{icon}</div>
      <h3>{title}</h3>
      {children}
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
