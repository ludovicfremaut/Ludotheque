import { Children, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FAMILY_LABEL, type Family } from '../core';
import { useSession } from '../services/session';
import { Icon } from './Icon';

const mobile = window.matchMedia('(max-width: 720px)');
export const useIsMobile = () =>
  useSyncExternalStore(
    (l) => (mobile.addEventListener('change', l), () => mobile.removeEventListener('change', l)),
    () => mobile.matches,
  );

/** Découpe une liste en pages. La page est mémorisée ; elle revient à 1 quand `resetKey` change. */
export function usePaged<T>(id: string, items: T[], perPage: number, resetKey = '') {
  const [saved, setSaved] = useSession(`page:${id}`, { page: 0, resetKey });
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const page = saved.resetKey === resetKey ? Math.min(saved.page, pages - 1) : 0;
  return { page, pages, slice: items.slice(page * perPage, (page + 1) * perPage), setPage: (p: number) => setSaved({ page: p, resetKey }) };
}

/** Navigation entre pages : précédent, choix direct dans une liste, suivant. */
export function Pager({ page, pages, onChange, compact = false, label = 'Pages' }: { page: number; pages: number; onChange: (p: number) => void; compact?: boolean; label?: string }) {
  if (pages <= 1) return null;
  return (
    <nav className={`pager ${compact ? 'compact' : ''}`} aria-label={label}>
      <button type="button" className="btn sm" onClick={() => onChange(page - 1)} disabled={page === 0} aria-label="Page précédente">
        <Icon n="avant" />
        {!compact && <span className="pager-word">Précédent</span>}
      </button>
      {compact ? (
        <span className="faint" aria-live="polite">
          {page + 1} / {pages}
        </span>
      ) : (
        <label className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <span className="faint">Page</span>
          <select className="select" value={page} onChange={(e) => onChange(Number(e.target.value))} aria-label="Aller à la page">
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} / {pages}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" className="btn sm" onClick={() => onChange(page + 1)} disabled={page >= pages - 1} aria-label="Page suivante">
        {!compact && <span className="pager-word">Suivant</span>}
        <Icon n="apres" />
      </button>
    </nav>
  );
}

const GAP = 14;
/** Étagère : autant de cartes que la largeur le permet, le reste sur les pages suivantes. */
export function Shelf({ id, children, rows = 1, min = 165 }: { id: string; children: ReactNode; rows?: number; min?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(2);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setCols(Math.max(2, Math.floor((el.clientWidth + GAP) / (min + GAP))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  const { page, pages, slice, setPage } = usePaged(id, Children.toArray(children), cols * rows);
  return (
    <div ref={box}>
      <div className="shelf" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: GAP }}>
        {slice}
      </div>
      <Pager compact page={page} pages={pages} onChange={setPage} />
    </div>
  );
}

/** Boîtes debout, rangée par rangée, chacune sur sa planche. Ce qui dépasse passe aux pages suivantes. */
export function Rack<T>({ id, items, width, render, rows = 4, end }: { id: string; items: T[]; width: (x: T) => number; render: (x: T) => ReactNode; rows?: number; end?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(340);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const all: T[][] = [[]];
  let used = 0;
  for (const x of items) {
    const w = width(x) + 3;
    if (used + w > room - 20) all.push([]), (used = 0);
    all[all.length - 1].push(x);
    used += w;
  }
  const { page, pages, slice, setPage } = usePaged(id, all, rows);
  return (
    <div ref={box}>
      {slice.map((row, i) => (
        <div className="rack" key={i}>
          {row.map(render)}
          {page === pages - 1 && i === slice.length - 1 && used < room - 110 && end}
        </div>
      ))}
      <Pager compact page={page} pages={pages} onChange={setPage} />
    </div>
  );
}

/** Liste déroulante avec son intitulé. */
export function Dropdown<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="field">
      {label}
      <select className="select" value={String(value)} onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}>
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];
/** Choix de plusieurs types de jeu, déplié sous les filtres. À placer dans une grille `.filters`. */
export function FamilyPicker({ label, value, onChange }: { label: string; value: Family[]; onChange: (f: Family[]) => void }) {
  const [open, setOpen] = useState(false);
  const text = !value.length ? 'Tous' : value.length === 1 ? FAMILY_LABEL[value[0]] : `${value.length} choisis`;
  return (
    <>
      <div className="field picker">
        {label}
        <button type="button" className={`select ${value.length ? 'active' : ''}`} aria-expanded={open} aria-label={`${label} : ${text}`} onClick={() => setOpen(!open)}>
          {text}
        </button>
      </div>
      {open && (
        <div className="filter-panel">
          {FAMILIES.map((f) => (
            <button key={f} type="button" className={`chip ${value.includes(f) ? 'on' : ''}`} aria-pressed={value.includes(f)} onClick={() => onChange(value.includes(f) ? value.filter((x) => x !== f) : [...value, f])}>
              {FAMILY_LABEL[f]}
            </button>
          ))}
          <div className="row" style={{ width: '100%', justifyContent: 'flex-end', gap: 8 }}>
            {value.length > 0 && (
              <button type="button" className="btn ghost sm" onClick={() => onChange([])}>
                Tout décocher
              </button>
            )}
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>
              Fermer la liste
            </button>
          </div>
        </div>
      )}
    </>
  );
}
