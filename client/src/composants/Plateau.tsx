// Dessin du plateau (écran animateur, éditeur, téléphone) : chemin de cases en serpentin, ou circuit (objectif « points » :
// anneau + traverses, flèches de sens entre les cases) + pions.
// Les pions avancent case par case (trajet envoyé par le serveur), les flèches bonus / malus suivent le chemin.
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { positionCase, DUREE_UN_PAS, estCaseQuestion, precedentesCircuit, type TypeCase, type Difficulte, type FormePion, type CircuitPlateau } from '@kapout/shared';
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
  vide: { fond: '#d9d2c3', bord: '#9d937f', texte: '#5b5242' },
  cible: { fond: '#8e3fd6', bord: '#561f8a', texte: '#fff' },
  vs: { fond: '#ef7a1a', bord: '#9a4507', texte: '#fff' },
  tousRapide: { fond: '#12a39a', bord: '#0a645e', texte: '#fff' },
  tousBonnes: { fond: '#3fb37f', bord: '#21714c', texte: '#fff' },
  blindtest: { fond: '#d6336c', bord: '#8a1740', texte: '#fff' }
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

/** objectif « tours » : la dernière case renvoie au départ (flèche en boucle plutôt que trophée) */
const STYLE_FIN_TOUR = { fond: '#2d9cdb', bord: '#155f8a', texte: '#fff' };
function IconeBoucle() {
  return <svg viewBox="0 0 24 24" className="h-[42cqmin] w-[42cqmin]" fill="currentColor"><path d="M12 4a8 8 0 0 1 7.7 5.8l1.8-1 .5 6-5.3-2.8 1.9-1A6 6 0 0 0 6.3 10H4.2A8 8 0 0 1 12 4zm-7.5 8.2 5.3 2.8-1.9 1a6 6 0 0 0 10.8-2H20.8A8 8 0 0 1 4.3 15.2l-1.8 1-.5-6z" /></svg>;
}

function IconeCase({ type, aQuestion, angle = 0, classe }: { type: TypeCase; aQuestion?: boolean; angle?: number; classe?: string }) {
  const p = { viewBox: '0 0 24 24', className: classe || 'h-[42cqmin] w-[42cqmin]', fill: 'currentColor' } as const;
  switch (type) {
    case 'depart': return <svg {...p}><path d="M5 2h2v20H5zM8 3h11l-2.5 4L19 11H8z" /></svg>;
    case 'arrivee': return <svg {...p}><path d="M6 3h12v3h3v3a5 5 0 0 1-5 5h-.3A5 5 0 0 1 13 16.9V19h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 14H8a5 5 0 0 1-5-5V6h3zm-1 5v1a3 3 0 0 0 1.4 2.5A9 9 0 0 1 6 9V8zm14 0h-1v1c0 .9-.1 1.7-.4 2.5A3 3 0 0 0 19 9z" /></svg>;
    // flèche double tournée vers la case où le pion va aller (le chemin serpente)
    case 'bonus': case 'malus': return <svg {...p} style={{ transform: `rotate(${angle}deg)` }}><path d="M3 5l9 7-9 7zm9 0l9 7-9 7z" /></svg>;
    case 'question': return <span className="text-[44cqmin] font-black leading-none">{aQuestion ? '★' : '?'}</span>;
    // viseur
    case 'cible': return <svg {...p} className="h-[36cqmin] w-[36cqmin]"><path d="M11 1h2v3.1A8 8 0 0 1 19.9 11H23v2h-3.1A8 8 0 0 1 13 19.9V23h-2v-3.1A8 8 0 0 1 4.1 13H1v-2h3.1A8 8 0 0 1 11 4.1zm1 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z" /></svg>;
    case 'vs': return <span className="text-[34cqmin] font-black italic leading-none tracking-tight">VS</span>;
    // éclair : le plus rapide
    case 'tousRapide': return <svg {...p}><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></svg>;
    // note de musique : blind test
    case 'blindtest': return <svg {...p}><path d="M9 3h12v13.5a3.5 3.5 0 1 1-2-3.2V7h-8v11.5A3.5 3.5 0 1 1 9 15.3z" /></svg>;
    // groupe : tout le monde
    case 'tousBonnes': return <svg {...p}><path d="M8 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm8 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM2 18c0-3.3 2.7-6 6-6 1.6 0 3 .6 4 1.6A5.6 5.6 0 0 1 16 12c3.3 0 6 2.7 6 6v2H2z" /></svg>;
    default: return null;
  }
}

const angle = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
/** sens de la flèche d'une case bonus (vers la case suivante) ou malus (vers la précédente) */
function angleFleche(type: TypeCase, i: number, pos: { x: number; y: number }[], suiv: number[][], prec: number[][]): number {
  const s = suiv[i]?.[0], p = prec[i]?.[0];
  if (type === 'bonus') return s != null ? angle(pos[i], pos[s]) : p != null ? angle(pos[p], pos[i]) : 0;
  return p != null ? angle(pos[i], pos[p]) : s != null ? angle(pos[s], pos[i]) : 180;
}

/** géométrie commune : position de chaque case, suites et précédentes (serpentin = une seule suite) */
export function geometriePlateau(nb: number, colonnes: number, circuit?: CircuitPlateau | null) {
  if (circuit && circuit.positions.length === nb) {
    return { largeur: circuit.largeur, hauteur: circuit.hauteur, pos: circuit.positions, suiv: circuit.suivantes, prec: precedentesCircuit(circuit) };
  }
  const pos = Array.from({ length: nb }, (_, i) => positionCase(i, colonnes));
  return {
    largeur: colonnes, hauteur: Math.ceil(nb / colonnes), pos,
    suiv: pos.map((_, i) => (i + 1 < nb ? [i + 1] : [])), prec: pos.map((_, i) => (i > 0 ? [i - 1] : []))
  };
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
  /** objectif « points » : tracé du circuit (remplace le serpentin) */
  circuit?: CircuitPlateau | null;
  /** cases proposées (choix du chemin à un embranchement) : elles clignotent */
  proposees?: number[] | null;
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
  /** objectif « tours » : le premier pion fait son dernier tour (petit trophée sur la case de fin de tour) */
  dernierTour?: boolean;
  /** change quand les cases changent de place : elles se retournent */
  melange?: number;
  className?: string;
}

export function Plateau({ colonnes, circuit, proposees, cases, pions = [], actif, moi, selection, onCase, onCaseDouble, onPion, boucle, dernierTour, melange, className = '' }: Props) {
  const g = useMemo(() => geometriePlateau(cases.length, colonnes, circuit), [cases.length, colonnes, circuit]);
  const enCircuit = !!circuit && circuit.positions.length === cases.length;
  const colonnesG = g.largeur, lignes = g.hauteur, pos = g.pos;
  const positionDe = usePositionsAnimees(pions);
  const parCase = new Map<number, PionDessin[]>();
  for (const p of pions) { const k = positionDe(p); parCase.set(k, [...(parCase.get(k) || []), p]); }
  const cliquable = !!(onCase || onCaseDouble);
  const dernier = pos[pos.length - 1];
  const centre = (i: number) => ({ x: pos[i].x + 0.5, y: pos[i].y + 0.5 });
  return (
    <div className={'relative w-full ' + className} style={{ aspectRatio: `${colonnesG} / ${lignes}` }}>
      {/* chemin entre les cases (en boucle : retour pointillé de l'arrivée au départ ; en circuit : une flèche de sens par liaison) */}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${colonnesG} ${lignes}`} preserveAspectRatio="none" aria-hidden>
        {enCircuit ? g.suiv.map((s, i) => s.map((j) => {
          const a = centre(i), b = centre(j), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const ang = Math.atan2(b.y - a.y, b.x - a.x), t = 0.1;
          const pt = (r: number, d: number) => `${m.x + Math.cos(ang + d) * r},${m.y + Math.sin(ang + d) * r}`;
          return (
            <g key={i + '-' + j}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(0,0,0,.35)" strokeWidth="0.2" />
              <polygon points={`${pt(t, 0)} ${pt(t, 2.4)} ${pt(t, -2.4)}`} fill="#ffcc1f" stroke="rgba(0,0,0,.45)" strokeWidth="0.02" />
            </g>
          );
        })) : (
          <>
            <polyline points={pos.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(' ')} fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="0.22" strokeLinejoin="miter" strokeLinecap="square" />
            {boucle && dernier && <line x1={dernier.x + 0.5} y1={dernier.y + 0.5} x2={pos[0].x + 0.5} y2={pos[0].y + 0.5} stroke="rgba(0,0,0,.3)" strokeWidth="0.12" strokeDasharray="0.25 0.2" />}
          </>
        )}
      </svg>
      {cases.map((c, i) => {
        const finTour = boucle && c.type === 'arrivee';
        const s = finTour ? STYLE_FIN_TOUR : STYLE_CASE[c.type];
        const p = pos[i];
        const ici = parCase.get(i) || [];
        const proposee = !!proposees?.includes(i);
        const encadree = selection === i || proposee;
        return (
          <motion.div key={i + ':' + (melange || 0)} initial={melange ? { rotateY: 90 } : false} animate={{ rotateY: 0 }} transition={{ delay: (i % 12) * 0.04, duration: 0.45 }}
            className="absolute" style={{ left: `${(p.x / colonnesG) * 100}%`, top: `${(p.y / lignes) * 100}%`, width: `${100 / colonnesG}%`, height: `${100 / lignes}%` }}>
            {proposee && <motion.span className="pointer-events-none absolute inset-0 bg-[#ffcc1f]" animate={{ opacity: [0.25, 0.85, 0.25] }} transition={{ repeat: Infinity, duration: 1 }} />}
            <button type="button" onClick={() => onCase?.(i)} onDoubleClick={() => onCaseDouble?.(i)} disabled={!cliquable}
              className={'absolute flex flex-col items-center justify-center font-black transition-transform ' + (enCircuit ? 'inset-[9%] ' : 'inset-[5%] ') + (cliquable ? 'hover:-translate-y-[2px]' : '!cursor-default') + (encadree ? ' outline outline-4 outline-offset-2 outline-[#ffcc1f]' : '')}
              style={{
                background: s.fond, color: s.texte, containerType: 'size',
                clipPath: encadree ? undefined : 'polygon(10% 0, 100% 0, 100% 90%, 90% 100%, 0 100%, 0 10%)',
                boxShadow: `inset 0 3px 0 rgba(255,255,255,.55), inset 0 -6px 0 ${s.bord}, inset 3px 0 0 rgba(255,255,255,.18), inset -3px 0 0 rgba(0,0,0,.12)`
              } as any}
              title={c.libelle || (finTour ? T.plateau.finTour : T.plateauEditeur.types[c.type])}>
              <span className="absolute left-[12%] top-[5%] text-[17cqmin] opacity-60">{i + 1}</span>
              {estCaseQuestion(c.type) && c.difficulte && <span className="absolute right-[9%] top-[9%] text-[11cqmin] leading-none"><Losanges d={c.difficulte} taille="1em" vide={c.type === 'question' ? undefined : 'rgba(255,255,255,.35)'} plein={c.type === 'question' ? undefined : '#fff'} /></span>}
              {finTour && dernierTour && <span className="absolute right-[7%] top-[6%] h-[24cqmin] w-[24cqmin] text-[#ffcc1f] drop-shadow" title={T.plateau.dernierTour}><IconeCase type="arrivee" classe="h-full w-full" /></span>}
              {finTour ? <IconeBoucle /> : <IconeCase type={c.type} aQuestion={c.aQuestion} angle={c.type === 'bonus' || c.type === 'malus' ? angleFleche(c.type, i, pos, g.suiv, g.prec) : 0} />}
              {(c.type === 'bonus' || c.type === 'malus' || c.type === 'cible') && c.effet ? <span className="text-[22cqmin] leading-none">{c.effet > 0 ? '+' + c.effet : c.effet}</span> : null}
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
          </motion.div>
        );
      })}
    </div>
  );
}
