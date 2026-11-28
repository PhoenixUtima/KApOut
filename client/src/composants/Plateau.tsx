// Dessin du plateau (écran animateur, éditeur, téléphone) : chemin de cases en serpentin + pions.
// Les pions avancent case par case (trajet envoyé par le serveur), les flèches bonus / malus suivent le chemin.
import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { positionCase, angleEntreCases, DUREE_UN_PAS, type TypeCase, type Difficulte, type FormePion } from '@kapout/shared';
import { Pion } from './Pion';
import { T } from '../i18n';

export interface CaseDessin { type: TypeCase; effet?: number; libelle?: string; aQuestion?: boolean; difficulte?: Difficulte }
export interface PionDessin { id: string; nom: string; couleur: string; position: number; forme?: FormePion; trajet?: { id: number; cases: number[] } | null }

// cases façon tuiles de jeu : biseau clair en haut, tranche sombre en bas
const STYLE_CASE: Record<TypeCase, { fond: string; bord: string; texte: string }> = {
  depart: { fond: '#2f9e12', bord: '#1b6508', texte: '#fff' },
  arrivee: { fond: '#f2b705', bord: '#9c7400', texte: '#2a0a5c' },
  question: { fond: '#fbf8ef', bord: '#b9ae93', texte: '#2a0a5c' },
  bonus: { fond: '#2c8fd6', bord: '#145a8c', texte: '#fff' },
  malus: { fond: '#e2493b', bord: '#922417', texte: '#fff' },
  vide: { fond: '#d9d2c3', bord: '#9d937f', texte: '#5b5242' }
};
export const COULEUR_DIFFICULTE: Record<Difficulte, string> = { facile: '#2f9e12', moyen: '#e09b00', difficile: '#d6203a' };
export const NIVEAU: Record<Difficulte, number> = { facile: 1, moyen: 2, difficile: 3 };

/** 1 à 3 losanges selon la difficulté */
export function Losanges({ d, taille = '0.7em', vide = 'rgba(0,0,0,.15)', plein }: { d: Difficulte; taille?: string; vide?: string; plein?: string }) {
  return (
    <span className="inline-flex items-center gap-[0.3em]" title={T.difficultes[d]}>
      {[1, 2, 3].map((k) => <span key={k} className="rotate-45" style={{ width: taille, height: taille, background: k <= NIVEAU[d] ? plein || COULEUR_DIFFICULTE[d] : vide }} />)}
    </span>
  );
}

function IconeCase({ type, aQuestion, angle = 0 }: { type: TypeCase; aQuestion?: boolean; angle?: number }) {
  const p = { viewBox: '0 0 24 24', className: 'h-[42cqmin] w-[42cqmin]', fill: 'currentColor' } as const;
  switch (type) {
    case 'depart': return <svg {...p}><path d="M5 2h2v20H5zM8 3h11l-2.5 4L19 11H8z" /></svg>;
    case 'arrivee': return <svg {...p}><path d="M6 3h12v3h3v3a5 5 0 0 1-5 5h-.3A5 5 0 0 1 13 16.9V19h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 14H8a5 5 0 0 1-5-5V6h3zm-1 5v1a3 3 0 0 0 1.4 2.5A9 9 0 0 1 6 9V8zm14 0h-1v1c0 .9-.1 1.7-.4 2.5A3 3 0 0 0 19 9z" /></svg>;
    // flèche double tournée vers la case où le pion va aller (le chemin serpente)
    case 'bonus': case 'malus': return <svg {...p} style={{ transform: `rotate(${angle}deg)` }}><path d="M3 5l9 7-9 7zm9 0l9 7-9 7z" /></svg>;
    case 'question': return <span className="text-[44cqmin] font-black leading-none">{aQuestion ? '★' : '?'}</span>;
    default: return null;
  }
}

/** sens de la flèche d'une case bonus (vers la case suivante) ou malus (vers la précédente) */
function angleFleche(type: TypeCase, i: number, n: number, colonnes: number): number {
  if (type === 'bonus') return i + 1 < n ? angleEntreCases(i, i + 1, colonnes) : angleEntreCases(i - 1, i, colonnes);
  return i > 0 ? angleEntreCases(i, i - 1, colonnes) : angleEntreCases(i + 1, i, colonnes);
}

/** position affichée de chaque pion : suit le trajet case par case quand un nouveau déplacement arrive */
function usePositionsAnimees(pions: PionDessin[]) {
  const [affiche, setAffiche] = useState<Record<string, number>>({});
  const vus = useRef<Record<string, number>>({});
  const minuteurs = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => {
    for (const p of pions) {
      const t = p.trajet;
      if (!(p.id in vus.current)) { vus.current[p.id] = t?.id ?? 0; continue; }  // déjà en place à l'arrivée sur l'écran
      if (!t || t.id === vus.current[p.id] || !t.cases.length) continue;
      vus.current[p.id] = t.id;
      clearTimeout(minuteurs.current[p.id]);
      const pas = (k: number) => {
        if (k >= t.cases.length) { setAffiche((a) => { const b = { ...a }; delete b[p.id]; return b; }); return; }
        setAffiche((a) => ({ ...a, [p.id]: t.cases[k] }));
        minuteurs.current[p.id] = setTimeout(() => pas(k + 1), DUREE_UN_PAS);
      };
      pas(0);
    }
  }, [pions]);
  useEffect(() => () => Object.values(minuteurs.current).forEach(clearTimeout), []);
  return (p: PionDessin) => affiche[p.id] ?? p.position;
}

interface Props {
  colonnes: number;
  cases: CaseDessin[];
  pions?: PionDessin[];
  actif?: string | null;
  /** pion du joueur (téléphone) : repéré par une flèche */
  moi?: string | null;
  selection?: number | null;
  onCase?: (i: number) => void;
  onCaseDouble?: (i: number) => void;
  onPion?: (id: string) => void;
  /** plateau en boucle (objectif « tours ») */
  boucle?: boolean;
  className?: string;
}

export function Plateau({ colonnes, cases, pions = [], actif, moi, selection, onCase, onCaseDouble, onPion, boucle, className = '' }: Props) {
  const lignes = Math.ceil(cases.length / colonnes);
  const positionDe = usePositionsAnimees(pions);
  const parCase = new Map<number, PionDessin[]>();
  for (const p of pions) { const k = positionDe(p); parCase.set(k, [...(parCase.get(k) || []), p]); }
  const pos = cases.map((_, i) => positionCase(i, colonnes));
  const cliquable = !!(onCase || onCaseDouble);
  const dernier = pos[pos.length - 1];
  return (
    <div className={'relative w-full ' + className} style={{ aspectRatio: `${colonnes} / ${lignes}` }}>
      {/* chemin entre les cases (en boucle : retour pointillé de l'arrivée au départ) */}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${colonnes} ${lignes}`} preserveAspectRatio="none" aria-hidden>
        <polyline points={pos.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(' ')} fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="0.22" strokeLinejoin="miter" strokeLinecap="square" />
        {boucle && dernier && <line x1={dernier.x + 0.5} y1={dernier.y + 0.5} x2={pos[0].x + 0.5} y2={pos[0].y + 0.5} stroke="rgba(0,0,0,.3)" strokeWidth="0.12" strokeDasharray="0.25 0.2" />}
      </svg>
      {cases.map((c, i) => {
        const s = STYLE_CASE[c.type];
        const p = pos[i];
        const ici = parCase.get(i) || [];
        return (
          <div key={i} className="absolute" style={{ left: `${(p.x / colonnes) * 100}%`, top: `${(p.y / lignes) * 100}%`, width: `${100 / colonnes}%`, height: `${100 / lignes}%` }}>
            <button type="button" onClick={() => onCase?.(i)} onDoubleClick={() => onCaseDouble?.(i)} disabled={!cliquable}
              className={'absolute inset-[5%] flex flex-col items-center justify-center font-black transition-transform ' + (cliquable ? 'hover:-translate-y-[2px]' : '!cursor-default') + (selection === i ? ' outline outline-4 outline-offset-2 outline-[#ffcc1f]' : '')}
              style={{
                background: s.fond, color: s.texte, containerType: 'size',
                clipPath: selection === i ? undefined : 'polygon(10% 0, 100% 0, 100% 90%, 90% 100%, 0 100%, 0 10%)',
                boxShadow: `inset 0 3px 0 rgba(255,255,255,.55), inset 0 -6px 0 ${s.bord}, inset 3px 0 0 rgba(255,255,255,.18), inset -3px 0 0 rgba(0,0,0,.12)`
              } as any}
              title={c.libelle || T.plateauEditeur.types[c.type]}>
              <span className="absolute left-[12%] top-[5%] text-[17cqmin] opacity-60">{i + 1}</span>
              {c.type === 'question' && c.difficulte && <span className="absolute right-[9%] top-[9%] text-[11cqmin] leading-none"><Losanges d={c.difficulte} taille="1em" /></span>}
              {boucle && i === cases.length - 1 && <span className="absolute right-[9%] top-[5%] text-[20cqmin] leading-none" title={T.plateau.boucle}>↻</span>}
              <IconeCase type={c.type} aQuestion={c.aQuestion} angle={c.type === 'bonus' || c.type === 'malus' ? angleFleche(c.type, i, cases.length, colonnes) : 0} />
              {(c.type === 'bonus' || c.type === 'malus') && c.effet ? <span className="text-[22cqmin] leading-none">{c.effet > 0 ? '+' + c.effet : c.effet}</span> : null}
              {c.libelle && <span className="max-w-full truncate px-1 text-[15cqmin]">{c.libelle}</span>}
            </button>
            {/* pions debout sur la case, en petit groupe */}
            <div className="pointer-events-none absolute inset-0">
              {ici.slice(0, 6).map((pi, k) => {
                const n = Math.min(ici.length, 6);
                const larg = n === 1 ? 46 : n === 2 ? 38 : n <= 4 ? 32 : 26;
                const col = n <= 2 ? n : n <= 4 ? 2 : 3;
                const x = (k % col) - (col - 1) / 2, y = Math.floor(k / col);
                return (
                  <motion.button layoutId={'pion-' + pi.id} key={pi.id} type="button" onClick={(e) => { e.stopPropagation(); onPion?.(pi.id); }}
                    transition={{ type: 'tween', ease: 'easeInOut', duration: (DUREE_UN_PAS * 0.85) / 1000 }}
                    className={'pointer-events-auto absolute ' + (pi.id === actif || pi.id === moi ? 'z-20' : 'z-10')}
                    style={{ width: larg + '%', left: `calc(50% + ${x * larg * 0.78}% - ${larg / 2}%)`, bottom: `${8 + y * 16}%` }} title={pi.nom}>
                    {/* petit saut à chaque case franchie */}
                    <motion.div key={i} initial={{ y: 0 }} animate={{ y: [0, -14, 0] }} transition={{ duration: (DUREE_UN_PAS * 0.85) / 1000, ease: 'easeOut' }}>
                      <motion.div animate={pi.id === actif ? { y: [0, -6, 0] } : { y: 0 }} transition={pi.id === actif ? { repeat: Infinity, duration: 1.1, ease: 'easeInOut' } : {}}>
                        {pi.id === moi && <span className="absolute -top-[38%] left-1/2 -translate-x-1/2 text-[min(4vw,1.4rem)] leading-none text-white texte-ombre">▼</span>}
                        <Pion couleur={pi.couleur} forme={pi.forme} actif={pi.id === actif} className="block w-full" />
                      </motion.div>
                    </motion.div>
                  </motion.button>
                );
              })}
              {ici.length > 6 && <span className="absolute right-[6%] top-[6%] z-30 bg-black/70 px-1 text-xs font-bold text-white">+{ici.length - 6}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
