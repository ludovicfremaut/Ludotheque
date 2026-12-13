import { useEffect } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Asker, Orbs, Toaster } from './ui/components';
import { useStore } from './services/store';
import Home from './pages/Home';
import Collection from './pages/Collection';
import GameDetail from './pages/GameDetail';
import AddGame from './pages/AddGame';
import Draw from './pages/Draw';
import Suggest from './pages/Suggest';
import Lumo from './pages/Lumo';
import More, { Loans, Settings, Stats, Wishlist } from './pages/More';

const NAV = [
  { to: '/', label: 'Accueil', ico: '🌙', end: true },
  { to: '/collection', label: 'Collection', ico: '📚' },
  { to: '/tirage', label: 'Tirage au sort', ico: '🎲' },
  { to: '/ce-soir', label: 'Ce soir on joue', ico: '✨' },
  { to: '/lumo', label: 'Lumo & nouveautés', ico: '🔮' },
  { to: '/ajouter', label: 'Ajouter un jeu', ico: '➕' },
  { to: '/envies', label: 'Liste d’envies', ico: '💜' },
  { to: '/prets', label: 'Prêts', ico: '🤝' },
  { to: '/stats', label: 'Statistiques', ico: '📈' },
  { to: '/reglages', label: 'Réglages', ico: '⚙️' },
];

const TABS = [
  { to: '/', label: 'Accueil', ico: '🌙', end: true },
  { to: '/collection', label: 'Jeux', ico: '📚' },
  { to: '/tirage', label: 'Tirage', ico: '🎲', dice: true },
  { to: '/lumo', label: 'Lumo', ico: '🔮' },
  { to: '/plus', label: 'Plus', ico: '☰' },
];

export function Footer() {
  return (
    <footer className="footer">
      <span>Ludothèque · vos données restent sur votre appareil</span>
      <a href="https://letempsdunsite.fr" target="_blank" rel="noopener noreferrer">
        Conçu par <span>letempsdunsite</span>
      </a>
    </footer>
  );
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="shell">
      <Orbs />
      <aside className="sidebar">
        <NavLink to="/" className="brand">
          <span className="brand-mark">🎲</span>
          <span>
            <b>Ludothèque</b>
            <small>table au clair de lune</small>
          </span>
        </NavLink>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="navlink">
            <span className="ico">{n.ico}</span>
            {n.label}
          </NavLink>
        ))}
        <div className="spacer" />
        <p className="faint" style={{ padding: '0 12px' }}>
          par <a href="https://letempsdunsite.fr" target="_blank" rel="noopener noreferrer">letempsdunsite</a>
        </p>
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
            <Route path="/lumo" element={<Lumo />} />
            <Route path="/plus" element={<More />} />
            <Route path="/envies" element={<Wishlist />} />
            <Route path="/prets" element={<Loans />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/reglages" element={<Settings />} />
            <Route path="*" element={<Home />} />
          </Routes>
        ) : (
          <p className="faint">Chargement de votre ludothèque…</p>
        )}
        <Footer />
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={`tab ${t.dice ? 'dice' : ''}`}>
            <span className="ico">{t.ico}</span>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Toaster />
      <Asker />
    </div>
  );
}
