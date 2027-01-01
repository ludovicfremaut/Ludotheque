import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { Asker, Toaster } from './ui/components';
import { Icon, type IconName } from './ui/Icon';
import { Logo } from './ui/Logo';
import { useStore } from './services/store';
import Home from './pages/Home';
import Collection from './pages/Collection';
import GameDetail from './pages/GameDetail';
import AddGame from './pages/AddGame';
import Draw from './pages/Draw';
import Suggest from './pages/Suggest';
import Companion from './pages/Companion';
import { Loans, Settings, Stats, Wishlist } from './pages/More';

const NAV: { to: string; label: string; ico: IconName; end?: boolean }[] = [
  { to: '/', label: 'Accueil', ico: 'accueil', end: true },
  { to: '/collection', label: 'Collection', ico: 'collection' },
  { to: '/tirage', label: 'Tirage au sort', ico: 'tirage' },
  { to: '/ce-soir', label: 'Ce soir on joue', ico: 'soir' },
  { to: '/compagnon', label: 'Gobelune', ico: 'compagnon' },
  { to: '/ajouter', label: 'Ajouter un jeu', ico: 'ajouter' },
  { to: '/envies', label: 'Liste d’envies', ico: 'envies' },
  { to: '/prets', label: 'Prêts', ico: 'prets' },
  { to: '/statistiques', label: 'Statistiques', ico: 'stats' },
  { to: '/reglages', label: 'Réglages', ico: 'reglages' },
];
/** Au téléphone, ces quatre-là restent visibles. Les autres sont derrière « Plus » : aucune ne se perd (DESIGN.md). */
const TABS = ['/', '/collection', '/tirage', '/compagnon'];
const IN_BAR = NAV.filter((n) => TABS.includes(n.to));
const IN_DRAWER = NAV.filter((n) => !TABS.includes(n.to));

const Entry = ({ n, className }: { n: (typeof NAV)[number]; className: string }) => (
  <NavLink to={n.to} end={n.end} className={className}>
    <span className="case">
      <Icon n={n.ico} />
    </span>
    {n.label}
  </NavLink>
);

/** Menu du téléphone : quatre cases, et « Plus » qui ouvre les autres. */
function PhoneMenu() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const drawer = useRef<HTMLElement>(null);
  const plus = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    drawer.current?.querySelector('a')?.focus({ preventScroll: true });
    const close = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), plus.current?.focus());
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [open]);
  return (
    <>
      {open && (
        <>
          <div className="veil" onClick={() => setOpen(false)} />
          <nav ref={drawer} className="drawer" id="menu-plus" aria-label="Autres pages" onClick={() => setOpen(false)}>
            {IN_DRAWER.map((n) => (
              <Entry key={n.to} n={n} className="navlink" />
            ))}
          </nav>
        </>
      )}
      <nav className="tabbar" aria-label="Menu">
        {IN_BAR.map((n) => (
          <Entry key={n.to} n={n} className="tab" />
        ))}
        <button ref={plus} type="button" className={`tab ${open || IN_DRAWER.some((n) => n.to === pathname) ? 'active' : ''}`} aria-expanded={open} aria-controls="menu-plus" onClick={() => setOpen(!open)}>
          <span className="case">
            <Icon n={open ? 'fermer' : 'plus'} />
          </span>
          Plus
        </button>
      </nav>
    </>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <span>Votre collection reste sur votre appareil.</span>
      <a href="https://letempsdunsite.fr" target="_blank" rel="noopener noreferrer">
        Conçu par letempsdunsite
      </a>
    </footer>
  );
}

/** Nouvelle page : on repart du haut. Retour arrière : on retrouve l'endroit où l'on était. */
function useScrollMemory() {
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const current = useRef(key);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const save = () => positions.current.set(current.current, window.scrollY);
    addEventListener('scroll', save, { passive: true });
    return () => removeEventListener('scroll', save);
  }, []);
  useLayoutEffect(() => {
    current.current = key;
    const top = type === 'POP' ? (positions.current.get(key) ?? 0) : 0;
    window.scrollTo({ top });
    // Une fois les étagères mesurées, la page a sa hauteur définitive.
    const id = requestAnimationFrame(() => window.scrollTo({ top }));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pathname]);
}

export default function App() {
  const ready = useStore((s) => s.ready);
  useScrollMemory();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="rail">
        <NavLink to="/" className="brand">
          <Logo />
          Ludothèque
        </NavLink>
        <nav aria-label="Menu">
          {NAV.map((n) => (
            <Entry key={n.to} n={n} className="navlink" />
          ))}
        </nav>
        </div>
      </aside>
      <main className="main">
        {ready ? (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/jeu/:id" element={<GameDetail />} />
            <Route path="/ajouter" element={<AddGame />} />
            <Route path="/tirage" element={<Draw />} />
            <Route path="/ce-soir" element={<Suggest />} />
            <Route path="/compagnon" element={<Companion />} />
            <Route path="/lumo" element={<Navigate to="/compagnon" replace />} />
            <Route path="/plus" element={<Navigate to="/" replace />} />
            <Route path="/envies" element={<Wishlist />} />
            <Route path="/prets" element={<Loans />} />
            <Route path="/statistiques" element={<Stats />} />
            <Route path="/stats" element={<Navigate to="/statistiques" replace />} />
            <Route path="/reglages" element={<Settings />} />
            <Route path="*" element={<Home />} />
          </Routes>
        ) : (
          <p className="page">Chargement de votre ludothèque…</p>
        )}
        <Footer />
      </main>
      <PhoneMenu />
      <Toaster />
      <Asker />
    </div>
  );
}
