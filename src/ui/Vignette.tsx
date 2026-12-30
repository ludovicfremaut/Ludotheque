import type { ReactNode } from 'react';
import { fold, vignetteOf, type Game, type VignetteKind } from '../core';

/** Vignettes dessinées pour l'app, une par type de jeu : aucune jaquette d'éditeur n'est affichée. Repère 100 × 100. */
const DRAWINGS: Record<VignetteKind, ReactNode> = {
  cooperatif: (
    <>
      <circle cx="34" cy="36" r="9" />
      <circle cx="66" cy="36" r="9" />
      <path d="M18 74c0-13 7-21 16-21s13 5 16 11c3-6 7-11 16-11s16 8 16 21" />
      <path d="M40 74h20" />
    </>
  ),
  ambiance: (
    <>
      <path d="M24 28h40a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8H44L32 69V58h-8a8 8 0 0 1-8-8V36a8 8 0 0 1 8-8z" />
      <path d="M30 40h28M30 48h16M80 44c5 3 6 9 4 16l3 10-10-5c-5 1-9 0-13-3" />
    </>
  ),
  strategie: (
    <>
      <path d="M36 34v-12h7v6h4v-6h6v6h4v-6h7v12l-6 6v18l8 14H34l8-14V40z" />
      <path d="M30 78h40" />
    </>
  ),
  familial: (
    <>
      <path d="M50 20c6 0 10 5 10 11 0 3-1 5-3 7 11 2 21 7 21 13 0 4-6 5-13 5 3 7 8 13 8 18 0 3-2 4-5 4H56c-3 0-3-10-6-10s-3 10-6 10H32c-3 0-5-1-5-4 0-5 5-11 8-18-7 0-13-1-13-5 0-6 10-11 21-13-2-2-3-4-3-7 0-6 4-11 10-11z" />
    </>
  ),
  enfants: (
    <>
      <circle cx="50" cy="54" r="22" />
      <circle cx="31" cy="34" r="9" />
      <circle cx="69" cy="34" r="9" />
      <path d="M42 50v2M58 50v2M44 63c4 4 8 4 12 0" />
    </>
  ),
  duel: (
    <>
      <path d="M24 24l38 38M76 24L38 62M56 68l12-12M32 56l12 12M66 66l10 10M34 66L24 76" />
    </>
  ),
  solo: (
    <>
      <path d="M62 24a28 28 0 1 0 14 38A24 24 0 0 1 62 24z" />
      <path d="M74 26v10M69 31h10" />
    </>
  ),
  enquete: (
    <>
      <circle cx="43" cy="43" r="20" />
      <path d="M58 58l20 20M34 43a9 9 0 0 1 9-9" />
    </>
  ),
  cartes: (
    <>
      <rect x="40" y="24" width="32" height="46" rx="5" transform="rotate(12 56 47)" />
      <path d="M38 30l-9 2a5 5 0 0 0-4 6l8 36a5 5 0 0 0 6 4l20-4" />
      <path d="M57 38c5 6 9 9 7 14-1 3-5 3-7 1l-1 6M57 38c-6 4-11 6-10 11 0 4 5 5 8 3" />
    </>
  ),
  puzzle: (
    <>
      <path d="M50 18l16 9v18l-16 9-16-9V27zM32 48l16 9v18l-16 9-16-9V57zM68 48l16 9v18l-16 9-16-9V57z" />
    </>
  ),
  conflit: (
    <>
      <path d="M50 20c9 6 18 8 27 8 0 26-8 42-27 52-19-10-27-26-27-52 9 0 18-2 27-8z" />
      <path d="M50 32v34M37 45h26" />
    </>
  ),
  des: (
    <>
      <rect x="22" y="34" width="38" height="38" rx="8" transform="rotate(-10 41 53)" />
      <path d="M33 46h.1M50 60h.1M42 53h.1" strokeWidth="7" />
      <path d="M58 26l14-3a7 7 0 0 1 8 5l4 20a7 7 0 0 1-6 8l-10 2" />
      <path d="M72 38h.1" strokeWidth="7" />
    </>
  ),
};

/** Dessin du type de jeu, avec les initiales du jeu pour distinguer deux boîtes du même type. */
export function Vignette({ game, initials }: { game: Partial<Game> & { name: string }; initials: string }) {
  return (
    <>
      <svg className="picto" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {DRAWINGS[vignetteOf(game)]}
      </svg>
      <span className="ini">{fold(initials).toUpperCase()}</span>
    </>
  );
}
