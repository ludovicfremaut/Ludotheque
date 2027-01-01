import {
  ArrowLeft, ArrowUpRight, Barcode, Camera, Check, ChevronLeft, ChevronRight, CircleHelp, Clock, Dices, Download, FileSpreadsheet, Flag, Hand, HandHelping, Heart, House, Image, Keyboard, Layers, LayoutGrid, LibraryBig, Lightbulb, List, Lock, MapPin, Menu, MessageCircle, Package, Pencil, Plus, RotateCcw, Save, Search, Settings, ChartColumn, Sofa, Swords, Trash2, Trophy, Undo2, Upload, Users, X, Ban, Cake, Gauge, Star, TriangleAlert, NotebookPen, type LucideIcon,
} from 'lucide-react';

/** Toutes les icônes de l'app, d'un même trait (DESIGN.md). Lucide, licence ISC. */
const ICONS = {
  accueil: House, collection: LibraryBig, tirage: Dices, soir: Sofa, compagnon: MessageCircle, ajouter: Plus, envies: Heart, prets: HandHelping, stats: ChartColumn, reglages: Settings, plus: Menu,
  retour: ArrowLeft, dehors: ArrowUpRight, code: Barcode, photo: Camera, ok: Check, avant: ChevronLeft, apres: ChevronRight, aide: CircleHelp, duree: Clock, exporter: Download, csv: FileSpreadsheet, signaler: Flag, doigt: Hand, image: Image, clavier: Keyboard, tranches: Layers, grille: LayoutGrid, idee: Lightbulb, liste: List, cadenas: Lock, lieu: MapPin, colis: Package, modifier: Pencil, relancer: RotateCcw, sauver: Save, chercher: Search, tournoi: Swords, supprimer: Trash2, champion: Trophy, rendu: Undo2, restaurer: Upload, joueurs: Users, fermer: X, veto: Ban, age: Cake, niveau: Gauge, note: Star, attention: TriangleAlert, noter: NotebookPen,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

export function Icon({ n, size = 20, fill = false }: { n: IconName; size?: number; fill?: boolean }) {
  const I = ICONS[n];
  return <I className="ico" size={size} strokeWidth={2.25} fill={fill ? 'currentColor' : 'none'} aria-hidden />;
}

/** Gobelune : un pion de bois aux oreilles de gobelin, une lune sur le ventre. */
export function Gobelin({ size = 64, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`gobelin ${className}`} width={size} height={size * 1.2} viewBox="0 0 70 84" aria-hidden>
      <path fill="#1F6B45" d="M26 15 2 9c0 12 8 21 22 22z" />
      <path fill="#1F6B45" d="M44 15 68 9c0 12-8 21-22 22z" />
      <path fill="#1F6B45" d="M35 6a19 19 0 0 1 12 33c2 14 12 20 14 33H9c2-13 12-19 14-33A19 19 0 0 1 35 6z" />
      <path fill="#154D31" d="M7 71h56a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z" />
      <path fill="#F6C21C" d="M39 47a10 10 0 1 0 5 16 9 9 0 0 1-5-16z" />
      <circle cx="28" cy="24" r="4.5" fill="#fff" />
      <circle cx="42" cy="24" r="4.5" fill="#fff" />
      <circle cx="29" cy="25" r="2.2" fill="#1B1A17" />
      <circle cx="43" cy="25" r="2.2" fill="#1B1A17" />
      <path d="M28 33c4 4 10 4 14 0" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Le dé du tirage : un cube rouge, face cinq. */
export function Die({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect x="4" y="4" width="56" height="56" rx="11" fill="#C12D1A" />
      {[[19, 19], [45, 19], [32, 32], [19, 45], [45, 45]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="5.6" fill="#fff" />
      ))}
    </svg>
  );
}
