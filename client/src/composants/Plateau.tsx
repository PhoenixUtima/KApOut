// Dessin du plateau (écran animateur, éditeur, téléphone) : chemin de cases en serpentin + pions.
import { motion } from 'framer-motion';
import { positionCase, type TypeCase } from '@kapout/shared';
import { T } from '../i18n';

export interface CaseDessin { type: TypeCase; effet?: number; libelle?: string; aQuestion?: boolean }
export interface PionDessin { id: string; nom: string; couleur: string; position: number }

const STYLE_CASE: Record<TypeCase, { fond: string; bord: string; icone: string }> = {
  depart: { fond: '#26890c', bord: '#1b6508', icone: '🚩' },
  arrivee: { fond: '#d89e00', bord: '#a87a00', icone: '🏆' },
  question: { fond: '#ffffff', bord: '#c9c2db', icone: '?' },
  bonus: { fond: '#4fc3f7', bord: '#0288d1', icone: '⏩' },
  malus: { fond: '#ff8a80', bord: '#d32f2f', icone: '⏪' },
  vide: { fond: '#ece8f5', bord: '#c9c2db', icone: '' }
};

interface Props {
  colonnes: number;
  cases: CaseDessin[];
  pions?: PionDessin[];
  actif?: string | null;
  selection?: number | null;
  onCase?: (i: number) => void;
  onPion?: (id: string) => void;
  taille?: number;           // taille d'une case en px (sinon s'adapte à la largeur)
  className?: string;
}

export function Plateau({ colonnes, cases, pions = [], actif, selection, onCase, onPion, className = '' }: Props) {
  const lignes = Math.ceil(cases.length / colonnes);
  const parCase = new Map<number, PionDessin[]>();
  for (const p of pions) parCase.set(p.position, [...(parCase.get(p.position) || []), p]);
  const pos = cases.map((_, i) => positionCase(i, colonnes));
  return (
    <div className={'relative w-full ' + className} style={{ aspectRatio: `${colonnes} / ${lignes}` }}>
      {/* chemin entre les cases */}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${colonnes} ${lignes}`} preserveAspectRatio="none" aria-hidden>
        <polyline points={pos.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(' ')} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="0.18" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {cases.map((c, i) => {
        const s = STYLE_CASE[c.type];
        const p = pos[i];
        const ici = parCase.get(i) || [];
        return (
          <div key={i} className="absolute" style={{ left: `${(p.x / colonnes) * 100}%`, top: `${(p.y / lignes) * 100}%`, width: `${100 / colonnes}%`, height: `${100 / lignes}%` }}>
            <button type="button" onClick={() => onCase?.(i)} disabled={!onCase}
              className={'absolute inset-[6%] flex flex-col items-center justify-center rounded-[18%] font-black text-[#2a0a5c] transition-transform ' + (onCase ? 'hover:scale-105' : '!cursor-default') + (selection === i ? ' ring-4 ring-[#ffcc1f]' : '')}
              style={{ background: s.fond, boxShadow: `inset 0 -5px 0 ${s.bord}`, containerType: 'size' } as any}
              title={c.libelle || T.plateauEditeur.types[c.type]}>
              <span className="absolute left-[8%] top-[4%] text-[18cqmin] opacity-60">{i + 1}</span>
              <span className="text-[38cqmin] leading-none">{c.type === 'question' && c.aQuestion ? '★' : s.icone}</span>
              {(c.type === 'bonus' || c.type === 'malus') && c.effet ? <span className="text-[22cqmin]">{c.effet > 0 ? '+' + c.effet : c.effet}</span> : null}
              {c.libelle && <span className="max-w-full truncate px-1 text-[15cqmin]">{c.libelle}</span>}
            </button>
            {/* pions sur la case */}
            <div className="pointer-events-none absolute inset-[10%] flex flex-wrap content-end justify-center gap-[4%]">
              {ici.slice(0, 8).map((pi) => (
                <motion.button layoutId={'pion-' + pi.id} key={pi.id} type="button" onClick={(e) => { e.stopPropagation(); onPion?.(pi.id); }}
                  transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                  className={'pointer-events-auto aspect-square rounded-full border-[3px] border-white shadow-lg ' + (pi.id === actif ? 'z-10 ring-4 ring-[#ffcc1f]' : '')}
                  style={{ background: pi.couleur, width: ici.length > 4 ? '28%' : ici.length > 1 ? '38%' : '52%' }} title={pi.nom} />
              ))}
              {ici.length > 8 && <span className="pointer-events-none rounded bg-black/60 px-1 text-xs font-bold text-white">+{ici.length - 8}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
