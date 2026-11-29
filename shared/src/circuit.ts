// KApOut — plateau en circuit (objectif « premier à N points ») : un anneau et des traverses, sans case d'arrivée.
// Déplacements avec embranchements (le joueur choisit sa case), tracé et cases tirés au hasard, et la règle des cases
// bonus / malus : leur effet ne doit jamais faire tomber sur une autre case bonus / malus.
// Code pur (sans dépendance) : utilisé par le serveur, l'interface et les tests.
import type { CircuitPlateau, CasePlateau, ReglagePlateau, TypeCase, Difficulte, ObjectifPlateau } from './types';
import { deplacement, redimensionnerPlateau } from './regles';

/** un déplacement case par case : case d'arrivée, cases traversées (sans celle de départ), passages par le départ */
export interface Trajet { arrivee: number; cases: number[]; tours: number }
export type Alea = () => number;

const entier = (alea: Alea, min: number, max: number) => min + Math.floor(alea() * (max - min + 1));
function melangerAvec<T>(t: T[], alea: Alea): T[] {
  const a = [...t];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const CIRCUIT_MIN = 12;
export const CIRCUIT_MAX = 100;
export const TRAVERSES_MAX = 6;

/* ---------------- structure ---------------- */

/** cases d'où l'on peut venir (triées : sur l'anneau, la case précédente de l'anneau vient en premier) */
export function precedentesCircuit(c: CircuitPlateau): number[][] {
  const p = c.positions.map(() => [] as number[]);
  c.suivantes.forEach((s, i) => s.forEach((j) => p[j]?.push(i)));
  return p.map((l) => l.sort((a, b) => a - b));
}

function atteignables(voisins: number[][], depart: number): Set<number> {
  const vu = new Set([depart]);
  const file = [depart];
  while (file.length) for (const j of voisins[file.shift()!] || []) if (!vu.has(j)) { vu.add(j); file.push(j); }
  return vu;
}

/** tracé utilisable avec n cases : positions distinctes dans la grille, au moins une suite par case, tout est relié dans les deux sens */
export function circuitValide(c: CircuitPlateau | null | undefined, n: number): c is CircuitPlateau {
  if (!c || typeof c !== 'object' || !Array.isArray(c.positions) || !Array.isArray(c.suivantes)) return false;
  if (c.positions.length !== n || c.suivantes.length !== n || n < 2) return false;
  if (!Number.isInteger(c.largeur) || !Number.isInteger(c.hauteur) || c.largeur < 2 || c.hauteur < 2 || c.largeur > 40 || c.hauteur > 40) return false;
  const vues = new Set<string>();
  for (const p of c.positions) {
    if (!p || !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.y < 0 || p.x >= c.largeur || p.y >= c.hauteur) return false;
    const k = p.x + ',' + p.y;
    if (vues.has(k)) return false;
    vues.add(k);
  }
  for (let i = 0; i < n; i++) {
    const s = c.suivantes[i];
    if (!Array.isArray(s) || !s.length || s.some((j) => !Number.isInteger(j) || j < 0 || j >= n || j === i) || new Set(s).size !== s.length) return false;
  }
  return atteignables(c.suivantes, 0).size === n && atteignables(precedentesCircuit(c), 0).size === n;
}

/** relit un tracé venu d'un fichier (null s'il est inutilisable) */
export function nettoyerCircuit(x: any, n: number): CircuitPlateau | null {
  if (!x || typeof x !== 'object') return null;
  const c: CircuitPlateau = {
    largeur: Math.round(Number(x.largeur)), hauteur: Math.round(Number(x.hauteur)),
    positions: Array.isArray(x.positions) ? x.positions.slice(0, CIRCUIT_MAX).map((p: any) => ({ x: Math.round(Number(p?.x)), y: Math.round(Number(p?.y)) })) : [],
    suivantes: Array.isArray(x.suivantes) ? x.suivantes.slice(0, CIRCUIT_MAX).map((s: any) => (Array.isArray(s) ? s.slice(0, 4).map((j: any) => Math.round(Number(j))) : [])) : []
  };
  return circuitValide(c, n) ? c : null;
}

/** le plateau se joue-t-il en circuit ? (objectif « points » avec un tracé valide) */
export function estCircuit(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'> | null | undefined): boolean {
  return !!pl && pl.objectif.type === 'points' && circuitValide(pl.circuit, pl.cases.length);
}

/** nombre de traverses d'un tracé (cases qui ont plusieurs suites, hors croisements : approximatif, pour l'éditeur) */
export function nbEmbranchements(c: CircuitPlateau): number {
  return c.suivantes.filter((s) => s.length > 1).length;
}

/* ---------------- déplacements ---------------- */

/**
 * toutes les cases où l'on peut arriver en avançant d'exactement n cases (un trajet par case d'arrivée, l'anneau en premier).
 * Plusieurs = le chemin se sépare : le joueur choisit.
 */
export function destinationsAvant(c: CircuitPlateau, depart: number, n: number): Trajet[] {
  let couche = new Map<number, number[]>([[depart, []]]);
  for (let k = 0; k < Math.max(0, Math.round(n)); k++) {
    const suite = new Map<number, number[]>();
    for (const [i, cases] of couche) for (const j of c.suivantes[i] || []) if (!suite.has(j)) suite.set(j, [...cases, j]);
    if (!suite.size) break;
    couche = suite;
  }
  return [...couche].map(([arrivee, cases]) => ({ arrivee, cases, tours: cases.filter((x) => x === 0).length }));
}

/**
 * recul de n cases : le pion refait en sens inverse le chemin par lequel il est venu (historique = cases occupées avant,
 * la dernière = la précédente) ; sans historique, la case précédente de l'anneau. On ne recule pas au-delà du départ.
 */
export function reculerCircuit(c: CircuitPlateau, depart: number, n: number, historique: number[] = [], prec = precedentesCircuit(c)): Trajet {
  const h = [...historique];
  const cases: number[] = [];
  let p = depart;
  for (let k = 0; k < Math.abs(Math.round(n)); k++) {
    if (p === 0 || !prec[p]?.length) break;
    let q = h.pop();
    if (q == null || !prec[p].includes(q)) { q = prec[p][0]; h.length = 0; }
    p = q;
    cases.push(p);
  }
  return { arrivee: p, cases, tours: 0 };
}

/**
 * jet de dé en circuit : toutes les cases à n cases ou moins (en suivant les flèches), chacune avec le chemin le plus court ;
 * les plus lointaines d'abord. Le joueur choisit celle où il veut aller.
 */
export function casesAtteignables(c: CircuitPlateau, depart: number, n: number): Trajet[] {
  const chemin = new Map<number, number[]>([[depart, []]]);
  let front = [depart];
  for (let k = 0; k < Math.max(0, Math.round(n)) && front.length; k++) {
    const suite: number[] = [];
    for (const i of front) for (const j of c.suivantes[i] || []) if (!chemin.has(j)) { chemin.set(j, [...chemin.get(i)!, j]); suite.push(j); }
    front = suite;
  }
  chemin.delete(depart);
  return [...chemin].map(([arrivee, cases]) => ({ arrivee, cases, tours: cases.filter((x) => x === 0).length }))
    .sort((a, b) => b.cases.length - a.cases.length);
}

/** toutes les cases où un recul de n peut mener (quel que soit le chemin par lequel le pion est venu) */
export function arriveesArriere(c: CircuitPlateau, depart: number, n: number, prec = precedentesCircuit(c)): number[] {
  let couche = new Set([depart]);
  for (let k = 0; k < Math.abs(Math.round(n)); k++) {
    const s = new Set<number>();
    for (const i of couche) { if (i === 0 || !prec[i]?.length) s.add(i); else for (const j of prec[i]) s.add(j); }
    couche = s;
  }
  return [...couche];
}

/** chemin le plus court vers une case (en suivant les flèches ; deuxSens : on peut aussi les remonter, pour corriger à la main) */
export function cheminCircuit(c: CircuitPlateau, depart: number, cible: number, deuxSens = false): Trajet {
  const n = c.positions.length;
  cible = Math.max(0, Math.min(n - 1, Math.round(cible)));
  if (cible === depart) return { arrivee: cible, cases: [], tours: 0 };
  const prec = deuxSens ? precedentesCircuit(c) : null;
  const parent = new Map<number, number>([[depart, -1]]);
  const file = [depart];
  while (file.length && !parent.has(cible)) {
    const i = file.shift()!;
    for (const j of [...(c.suivantes[i] || []), ...(prec?.[i] || [])]) if (!parent.has(j)) { parent.set(j, i); file.push(j); }
  }
  if (!parent.has(cible)) return { arrivee: depart, cases: [], tours: 0 };
  const cases: number[] = [];
  for (let p = cible; p !== depart; p = parent.get(p)!) cases.unshift(p);
  // un tour = entrer sur le départ en avançant
  const tours = cases.filter((x, k) => x === 0 && (c.suivantes[k ? cases[k - 1] : depart] || []).includes(0)).length;
  return { arrivee: cible, cases, tours };
}

/** historique d'un pion après un déplacement : remonter d'une case la retire, avancer ajoute la case quittée */
export function suivreHistorique(historique: number[], depart: number, cases: number[], max = 120): number[] {
  const h = [...historique];
  let p = depart;
  for (const q of cases) {
    if (h.length && h[h.length - 1] === q) h.pop();
    else h.push(p);
    p = q;
  }
  return h.length > max ? h.slice(h.length - max) : h;
}

/* ---------------- tracé au hasard ---------------- */

interface Ligne { sens: 'h' | 'v'; index: number; de: number; a: number }

/** un tracé au hasard : anneau largeur × hauteur + jusqu'à k traverses (complètes, ou de l'anneau jusqu'à une autre traverse) */
function essaiCircuit(k: number, alea: Alea): { circuit: CircuitPlateau; lignes: number } | null {
  const W = entier(alea, 4, 14), H = entier(alea, 4, 11);
  if (W < H || W > H * 2.4) return null;   // plateau en largeur, comme l'écran
  const lignes: Ligne[] = [];
  const colonnes: number[] = [], rangs: number[] = [];
  // deux traverses parallèles gardent une rangée vide entre elles (et avec l'anneau)
  const libre = (pris: number[], v: number) => pris.every((u) => Math.abs(u - v) >= 2);
  for (let s = 0; s < k; s++) {
    const options: Ligne[] = [];
    for (let x = 2; x <= W - 3; x++) if (libre(colonnes, x)) options.push({ sens: 'v', index: x, de: 0, a: H - 1 });
    for (let y = 2; y <= H - 3; y++) if (libre(rangs, y)) options.push({ sens: 'h', index: y, de: 0, a: W - 1 });
    for (const l of lignes) {
      if (l.sens === 'v' && l.de === 0 && l.a === H - 1) {
        for (let y = 2; y <= H - 3; y++) if (libre(rangs, y)) options.push({ sens: 'h', index: y, de: 0, a: l.index }, { sens: 'h', index: y, de: l.index, a: W - 1 });
      } else if (l.sens === 'h' && l.de === 0 && l.a === W - 1) {
        for (let x = 2; x <= W - 3; x++) if (libre(colonnes, x)) options.push({ sens: 'v', index: x, de: 0, a: l.index }, { sens: 'v', index: x, de: l.index, a: H - 1 });
      }
    }
    if (!options.length) break;
    const l = options[entier(alea, 0, options.length - 1)];
    lignes.push(l);
    (l.sens === 'v' ? colonnes : rangs).push(l.index);
  }
  const positions: { x: number; y: number }[] = [];
  const suivantes: number[][] = [];
  const index = new Map<string, number>();
  const caseEn = (x: number, y: number) => {
    const cle = x + ',' + y;
    let i = index.get(cle);
    if (i == null) { i = positions.length; index.set(cle, i); positions.push({ x, y }); suivantes.push([]); }
    return i;
  };
  const lier = (a: number, b: number) => { if (a !== b && !suivantes[a].includes(b)) suivantes[a].push(b); };
  // l'anneau, dans le sens des aiguilles d'une montre depuis le coin en haut à gauche (le départ)
  const anneau: number[] = [];
  for (let x = 0; x < W; x++) anneau.push(caseEn(x, 0));
  for (let y = 1; y < H; y++) anneau.push(caseEn(W - 1, y));
  for (let x = W - 2; x >= 0; x--) anneau.push(caseEn(x, H - 1));
  for (let y = H - 2; y >= 1; y--) anneau.push(caseEn(0, y));
  anneau.forEach((a, i) => lier(a, anneau[(i + 1) % anneau.length]));
  // les traverses, chacune dans un sens tiré au hasard
  for (const l of lignes) {
    const pts: [number, number][] = [];
    for (let v = l.de; v <= l.a; v++) pts.push(l.sens === 'h' ? [v, l.index] : [l.index, v]);
    if (alea() < 0.5) pts.reverse();
    const ids = pts.map(([x, y]) => caseEn(x, y));
    for (let i = 0; i + 1 < ids.length; i++) lier(ids[i], ids[i + 1]);
  }
  const circuit: CircuitPlateau = { largeur: W, hauteur: H, positions, suivantes };
  return circuitValide(circuit, positions.length) ? { circuit, lignes: lignes.length } : null;
}

/** tracé au hasard d'environ `cible` cases avec `traverses` traverses (le plus proche trouvé) */
export function genererCircuit(cible: number, traverses: number, alea: Alea = Math.random): CircuitPlateau {
  cible = Math.max(CIRCUIT_MIN, Math.min(CIRCUIT_MAX, Math.round(cible)));
  traverses = Math.max(0, Math.min(TRAVERSES_MAX, Math.round(traverses)));
  let meilleur: { circuit: CircuitPlateau; score: number } | null = null;
  for (let essai = 0; essai < 600; essai++) {
    const r = essaiCircuit(traverses, alea);
    if (!r) continue;
    const n = r.circuit.positions.length;
    if (n > CIRCUIT_MAX) continue;
    const score = Math.abs(n - cible) * 3 + Math.abs(r.lignes - traverses) * 10 + alea();
    if (!meilleur || score < meilleur.score) meilleur = { circuit: r.circuit, score };
    if (meilleur.score < 1) break;
  }
  return meilleur?.circuit ?? essaiCarre();
}
/** secours : anneau 5 × 4 sans traverse */
function essaiCarre(): CircuitPlateau {
  const positions: { x: number; y: number }[] = [];
  for (let x = 0; x < 5; x++) positions.push({ x, y: 0 });
  for (let y = 1; y < 4; y++) positions.push({ x: 4, y });
  for (let x = 3; x >= 0; x--) positions.push({ x, y: 3 });
  for (let y = 2; y >= 1; y--) positions.push({ x: 0, y });
  return { largeur: 5, hauteur: 4, positions, suivantes: positions.map((_, i) => [(i + 1) % positions.length]) };
}

/* ---------------- cases au hasard ---------------- */

const TIRAGE_TYPES: [TypeCase, number][] = [['question', 50], ['bonus', 10], ['malus', 9], ['vs', 8], ['tousRapide', 6], ['cible', 6], ['tousBonnes', 6], ['vide', 5]];
const TIRAGE_DIFFICULTES: [Difficulte, number][] = [['facile', 30], ['moyen', 45], ['difficile', 25]];
function tirer<T>(t: [T, number][], alea: Alea): T {
  let r = alea() * t.reduce((s, [, p]) => s + p, 0);
  for (const [v, p] of t) { r -= p; if (r < 0) return v; }
  return t[t.length - 1][0];
}
const estQuestion = (t: TypeCase) => t === 'question' || t === 'vs' || t === 'tousRapide' || t === 'tousBonnes' || t === 'blindtest';
/** options des tirages : blindTest = le quiz contient des blind tests (sinon pas de case blind test) */
export interface OptionsTirage { blindTest?: boolean }

export function caseAuHasard(alea: Alea = Math.random, o: OptionsTirage = {}): CasePlateau {
  const type = tirer(o.blindTest ? [...TIRAGE_TYPES, ['blindtest', 9] as [TypeCase, number]] : TIRAGE_TYPES, alea);
  const c: CasePlateau = { type, questionId: null };
  if (type === 'bonus') c.effet = entier(alea, 1, 3);
  else if (type === 'malus') c.effet = -entier(alea, 1, 3);
  else if (type === 'cible') c.effet = (alea() < 0.6 ? -1 : 1) * entier(alea, 1, 3);
  if (estQuestion(type)) c.difficulte = tirer(TIRAGE_DIFFICULTES, alea);
  return c;
}

/** n cases tirées au hasard : le départ en premier, l'arrivée en dernier si le plateau en a une */
export function casesAuHasard(n: number, avecArrivee: boolean, alea: Alea = Math.random, o: OptionsTirage = {}): CasePlateau[] {
  const t: CasePlateau[] = [{ type: 'depart', questionId: null }];
  while (t.length < n) t.push(caseAuHasard(alea, o));
  if (avecArrivee) t[n - 1] = { type: 'arrivee', questionId: null };
  return t;
}

/* ---------------- règle des cases bonus / malus ---------------- */

const deplaceLePion = (c: CasePlateau | undefined) => !!c && (c.type === 'bonus' || c.type === 'malus') && !!c.effet;

interface Contexte { n: number; circuit: CircuitPlateau | null; prec: number[][] | null; objectif: ObjectifPlateau }
function contexte(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>): Contexte {
  const circuit = estCircuit(pl) ? pl.circuit! : null;
  return { n: pl.cases.length, circuit, prec: circuit ? precedentesCircuit(circuit) : null, objectif: pl.objectif };
}

/** cases où peut mener l'effet de la case i (bonus : en avant, tous les embranchements ; malus : en arrière, tous les chemins) */
function arrivees(ctx: Contexte, cases: CasePlateau[], i: number): number[] {
  const c = cases[i];
  if (!deplaceLePion(c)) return [];
  const n = Math.abs(c.effet!), avant = c.type === 'bonus';
  if (ctx.circuit) return avant ? destinationsAvant(ctx.circuit, i, n).map((t) => t.arrivee) : arriveesArriere(ctx.circuit, i, n, ctx.prec!);
  const o = { exacte: ctx.objectif.arriveeExacte, boucle: ctx.objectif.type === 'tours' };
  return [deplacement(i, avant ? n : -n, ctx.n, o).arrivee];
}
export function arriveesEffet(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>, i: number): number[] {
  return arrivees(contexte(pl), pl.cases, i);
}

function conflits(ctx: Contexte, cases: CasePlateau[]): number[] {
  const r: number[] = [];
  for (let i = 0; i < cases.length; i++) if (arrivees(ctx, cases, i).some((j) => deplaceLePion(cases[j]))) r.push(i);
  return r;
}
/** cases bonus / malus dont l'effet peut faire tomber sur une autre case bonus / malus (à éviter) */
export function conflitsEffets(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>, cases = pl.cases): number[] {
  return conflits(contexte({ ...pl, cases }), cases);
}

/** cases qui peuvent changer de place (le départ et l'arrivée restent) */
export function casesMobiles(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>, cases = pl.cases): number[] {
  return cases.map((c, i) => (c.type === 'depart' || c.type === 'arrivee' ? -1 : i)).filter((i) => i >= 0);
}

/**
 * corrige les conflits bonus / malus en échangeant les cases fautives avec d'autres cases (qui gardent leurs réglages) ;
 * en dernier recours, une case bonus / malus devient une case question
 */
export function corrigerConflits(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>, cases = pl.cases, alea: Alea = Math.random): CasePlateau[] {
  const ctx = contexte({ ...pl, cases });
  let t = cases.map((c) => ({ ...c }));
  const mobiles = casesMobiles(pl, t);
  for (let essai = 0; essai < 300; essai++) {
    const conf = conflits(ctx, t);
    if (!conf.length) return t;
    const i = conf[Math.floor(alea() * conf.length)];
    let mieux = false;
    for (const j of melangerAvec(mobiles.filter((j) => j !== i && !deplaceLePion(t[j])), alea).slice(0, 40)) {
      const u = [...t];
      [u[i], u[j]] = [u[j], u[i]];
      if (conflits(ctx, u).length < conf.length) { t = u; mieux = true; break; }
    }
    if (!mieux) t[i] = { type: 'question', questionId: t[i].questionId ?? null, difficulte: 'moyen', libelle: t[i].libelle };
  }
  return t;
}

/**
 * les cases mobiles changent de place (avec leurs réglages), sans conflit bonus / malus : plusieurs tirages, le premier
 * sans conflit qui change vraiment quelque chose, sinon le meilleur corrigé
 */
export function melangerSansConflit(pl: Pick<ReglagePlateau, 'objectif' | 'circuit' | 'cases'>, alea: Alea = Math.random): CasePlateau[] {
  const ctx = contexte(pl);
  const mobiles = casesMobiles(pl);
  if (mobiles.length < 2) return pl.cases;
  let meilleur: { cases: CasePlateau[]; n: number } | null = null;
  for (let essai = 0; essai < 40; essai++) {
    const m = melangerAvec(mobiles.map((i) => pl.cases[i]), alea);
    const t = [...pl.cases];
    mobiles.forEach((i, k) => { t[i] = m[k]; });
    const change = mobiles.some((i) => t[i].type !== pl.cases[i].type);
    const n = conflits(ctx, t).length + (change ? 0 : 0.5);
    if (!meilleur || n < meilleur.n) meilleur = { cases: t, n };
    if (n === 0) break;
  }
  return meilleur!.n >= 1 ? corrigerConflits(pl, meilleur!.cases, alea) : meilleur!.cases;
}

/* ---------------- plateau complet ---------------- */

/** en circuit : le départ en premier, aucune case d'arrivée */
export function casesPourCircuit(cases: CasePlateau[]): CasePlateau[] {
  return cases.map((c, i) => (i === 0 ? { ...c, type: 'depart' as TypeCase, effet: undefined, difficulte: undefined }
    : c.type === 'depart' || c.type === 'arrivee' ? { ...c, type: 'question' as TypeCase, difficulte: c.difficulte || 'moyen' } : c));
}

/**
 * nouveau tracé de circuit d'environ `cible` cases. garder : les cases actuelles sont reprises dans l'ordre (le long de
 * l'anneau d'abord), complétées au hasard ; sinon toutes les cases sont tirées au hasard. Sans conflit bonus / malus.
 */
export function genererPlateauCircuit(pl: ReglagePlateau, o: { cases: number; traverses: number; garder: boolean } & OptionsTirage, alea: Alea = Math.random): ReglagePlateau {
  const circuit = genererCircuit(o.cases, o.traverses, alea);
  const n = circuit.positions.length;
  let cases: CasePlateau[];
  if (o.garder) {
    const autres = pl.cases.filter((c, i) => i > 0 && c.type !== 'depart' && c.type !== 'arrivee');
    cases = [{ ...pl.cases[0], type: 'depart' }, ...autres.slice(0, n - 1).map((c) => ({ ...c }))];
    while (cases.length < n) cases.push(caseAuHasard(alea, o));
  } else cases = casesAuHasard(n, false, alea, o);
  const r: ReglagePlateau = { ...pl, circuit, cases: casesPour(pl, circuit, cases) };
  return { ...r, cases: corrigerConflits(r, r.cases, alea) };
}
function casesPour(pl: ReglagePlateau, circuit: CircuitPlateau, cases: CasePlateau[]) {
  return estCircuit({ ...pl, circuit, cases }) ? casesPourCircuit(cases) : cases;
}

/** nouvelles cases au hasard sur le plateau actuel (même tracé), sans conflit bonus / malus */
export function casesAuHasardPlateau(pl: ReglagePlateau, o: OptionsTirage = {}, alea: Alea = Math.random): ReglagePlateau {
  const circuit = estCircuit(pl);
  const cases = casesAuHasard(pl.cases.length, !circuit, alea, o);
  return { ...pl, cases: corrigerConflits(pl, cases, alea) };
}

/**
 * change l'objectif : « points » passe en circuit (le tracé est gardé s'il va encore, sinon un nouveau est tiré avec les
 * cases actuelles) ; les autres objectifs repassent en serpentin avec l'arrivée en dernière case
 */
export function changerObjectif(pl: ReglagePlateau, type: ObjectifPlateau['type'], o: OptionsTirage = {}, alea: Alea = Math.random): ReglagePlateau {
  const p: ReglagePlateau = { ...pl, objectif: { ...pl.objectif, type } };
  if (type !== 'points') return redimensionnerPlateau(p, p.cases.length);
  const cases = casesPourCircuit(p.cases);
  if (circuitValide(p.circuit, cases.length)) return { ...p, cases };
  return genererPlateauCircuit(p, { cases: Math.max(CIRCUIT_MIN, p.cases.length), traverses: 2, garder: true, ...o }, alea);
}
