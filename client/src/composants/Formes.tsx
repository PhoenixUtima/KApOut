// Les 4 blocs de réponse : couleur + forme (rouge/triangle, bleu/losange, jaune/cercle, vert/carré)
import type { TypeQuestion } from '@kapout/shared';

export type Forme = 'triangle' | 'losange' | 'cercle' | 'carre';
export const BLOCS: { forme: Forme; couleur: string; fonce: string }[] = [
  { forme: 'triangle', couleur: '#e21b3c', fonce: '#b0122c' },
  { forme: 'losange', couleur: '#1368ce', fonce: '#0d4f9e' },
  { forme: 'cercle', couleur: '#d89e00', fonce: '#a87a00' },
  { forme: 'carre', couleur: '#26890c', fonce: '#1b6508' }
];

/** Vrai / Faux : Vrai = bleu losange, Faux = rouge triangle */
export function bloc(type: TypeQuestion | undefined, i: number) {
  if (type === 'vraifaux') return i === 0 ? BLOCS[1] : BLOCS[0];
  return BLOCS[i % 4];
}

export function IconeForme({ forme, taille = 32, couleur = '#fff', className = '' }: { forme: Forme; taille?: number; couleur?: string; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={taille} height={taille} className={className} aria-hidden>
      {forme === 'triangle' && <path d="M16 3 L30 28 L2 28 Z" fill={couleur} />}
      {forme === 'losange' && <path d="M16 1 L31 16 L16 31 L1 16 Z" fill={couleur} />}
      {forme === 'cercle' && <circle cx="16" cy="16" r="14" fill={couleur} />}
      {forme === 'carre' && <rect x="3" y="3" width="26" height="26" rx="2" fill={couleur} />}
    </svg>
  );
}

export function Coche({ taille = 28, className = '' }: { taille?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} className={className} aria-hidden>
      <path d="M4 12.5 L9.5 18 L20 6.5" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function Croix({ taille = 28, className = '' }: { taille?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} className={className} aria-hidden>
      <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}
