// KApOut — règles du jeu : calcul des points, vérification des réponses, outils communs.
// Code pur (sans dépendance) : utilisé par le serveur, l'interface et les tests.
import { ficheMusique, PLAYLISTS } from './musiques';
import type { Question, Points, Quiz, TypeQuestion, ReglagePlateau, CasePlateau, Equipe, Media, Difficulte, ObjectifPlateau, ReponseBlindTest, TypeCase, QuiRepondCase } from './types';
import { blindTestParDefaut, nettoyerBlindTest, evaluerLibre, aDeviner, QUESTION_BLINDTEST_DEFAUT } from './blindtest';
import { FORMAT_QUIZ, TEMPS_POSSIBLES, TYPES_CASE, QUI_REPOND_CASE, estCaseQuestion } from './types';
import { nettoyerCircuit, estCircuit, casesPourCircuit, corrigerConflits } from './circuit';

/* ---------------- points ---------------- */

export const BONUS_SERIE_PAR_REPONSE = 100;
export const BONUS_SERIE_MAX = 500;

/** Points d'une bonne réponse : round(1000 × (1 − (t / limite) / 2)), doublé si « double points ». */
export function pointsReponse(tempsMs: number, limiteMs: number, mode: Points): number {
  if (mode === 'aucun' || limiteMs <= 0) return 0;
  const t = Math.min(Math.max(tempsMs, 0), limiteMs);
  const base = Math.round(1000 * (1 - (t / limiteMs) / 2));
  return mode === 'double' ? base * 2 : base;
}

/** Bonus de série : +100 par bonne réponse consécutive (à partir de la 2e), plafonné à +500.
 *  `serie` = nombre de bonnes réponses d'affilée, en comptant celle-ci. */
export function bonusSerie(serie: number): number {
  if (serie < 2) return 0;
  return Math.min((serie - 1) * BONUS_SERIE_PAR_REPONSE, BONUS_SERIE_MAX);
}

/** Les types qui ne donnent jamais de points et ne touchent pas à la série */
export const SANS_POINTS: TypeQuestion[] = ['sondage', 'nuage', 'diapo'];
export const comptePoints = (q: Question) => !SANS_POINTS.includes(q.type) && q.points !== 'aucun';
export const aUneBonneReponse = (q: Question) => !SANS_POINTS.includes(q.type);

/* ---------------- texte ---------------- */

/** Compare sans tenir compte de la casse, des accents, des espaces (et de la ponctuation simple). */
export function normaliserTexte(s: string): string {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s.,;:!?'’"«»\-_]+/g, '');
}

/* ---------------- vérification d'une réponse ---------------- */

/** Réponse envoyée par un joueur, selon le type :
 *  quiz / vraifaux / sondage : number[] (indices choisis)
 *  texte / nuage : string ; curseur : number ; puzzle : number[] (indices d'origine dans l'ordre proposé) */
export type ReponseJoueur = number[] | string | number | ReponseBlindTest;

/** types dont la réponse est un choix parmi des blocs de couleur */
export const aDesChoix = (q: Pick<Question, 'type' | 'blindtest'>) =>
  q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage' || (q.type === 'blindtest' && q.blindtest?.mode === 'qcm');

/** Valide la forme d'une réponse (le client n'est jamais cru). Renvoie la réponse nettoyée ou null. */
export function nettoyerReponse(q: Question, r: unknown): ReponseJoueur | null {
  switch (q.type) {
    case 'blindtest': {
      const bt = q.blindtest;
      if (!bt || bt.mode === 'buzzer') return null;   // buzzer : c'est l'animateur qui valide
      if (bt.mode === 'qcm') return nettoyerReponse({ ...q, type: 'quiz', multiple: false }, r);
      if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
      const dv = aDeviner(bt.deviner), x = r as Record<string, unknown>;
      const out: ReponseBlindTest = {};
      if (dv.titre && typeof x.titre === 'string' && x.titre.trim()) out.titre = x.titre.trim().slice(0, 100);
      if (dv.artiste && typeof x.artiste === 'string' && x.artiste.trim()) out.artiste = x.artiste.trim().slice(0, 100);
      return out.titre || out.artiste ? out : null;
    }
    case 'quiz': case 'vraifaux': case 'sondage': {
      const n = (q.reponses || []).length;
      if (!Array.isArray(r)) return null;
      const set = [...new Set(r.filter((x) => Number.isInteger(x) && x >= 0 && x < n))] as number[];
      if (!set.length) return null;
      const multiple = q.type === 'quiz' && !!q.multiple;
      if (!multiple && set.length !== 1) return null;
      return set.sort((a, b) => a - b);
    }
    case 'texte': case 'nuage': {
      if (typeof r !== 'string') return null;
      const t = r.trim().slice(0, q.type === 'nuage' ? 40 : 100);
      return t ? t : null;
    }
    case 'curseur': {
      const c = q.curseur;
      if (typeof r !== 'number' || !Number.isFinite(r) || !c) return null;
      return Math.min(Math.max(r, c.min), c.max);
    }
    case 'puzzle': {
      const n = (q.elements || []).length;
      if (!Array.isArray(r) || r.length !== n) return null;
      const ok = r.every((x) => Number.isInteger(x) && x >= 0 && x < n) && new Set(r).size === n;
      return ok ? (r as number[]) : null;
    }
    default: return null;
  }
}

/** La réponse est-elle juste ? (null = pas de bonne réponse pour ce type) */
export function estCorrecte(q: Question, r: ReponseJoueur | null): boolean | null {
  if (!aUneBonneReponse(q)) return null;
  if (r == null) return false;
  switch (q.type) {
    case 'quiz': case 'vraifaux': {
      const bonnes = (q.reponses || []).map((x, i) => (x.correcte ? i : -1)).filter((i) => i >= 0);
      const choix = r as number[];
      if (q.type === 'quiz' && q.multiple) {
        // réponses multiples : la sélection doit être exactement juste
        return choix.length === bonnes.length && choix.every((i) => bonnes.includes(i));
      }
      return choix.length === 1 && bonnes.includes(choix[0]);
    }
    case 'texte': {
      const t = normaliserTexte(r as string);
      return (q.acceptees || []).some((a) => normaliserTexte(a) === t && t !== '');
    }
    case 'curseur': {
      const c = q.curseur!;
      return Math.abs((r as number) - c.bonne) <= Math.abs(c.tolerance) + 1e-9;
    }
    case 'puzzle': {
      const o = r as number[];
      return o.every((x, i) => x === i);
    }
    case 'blindtest': {
      const bt = q.blindtest;
      if (!bt || bt.mode === 'buzzer') return false;
      if (bt.mode === 'qcm') return estCorrecte({ ...q, type: 'quiz', multiple: false }, r);
      return evaluerLibre(bt, r as ReponseBlindTest).fraction > 0;
    }
    default: return null;
  }
}

/* ---------------- YouTube ---------------- */

/** Extrait l'identifiant d'une vidéo YouTube depuis n'importe quel format de lien (ou l'id seul). */
export function idYoutube(lien: string): { id: string; debut?: number } | null {
  const s = String(lien || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const h = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (h === 'youtu.be') id = u.pathname.split('/')[1] || null;
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    if (u.searchParams.get('v')) id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      if (m) id = m[1];
    }
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start');
  const debut = t ? lireDuree(t) : undefined;
  return debut ? { id, debut } : { id };
}
function lireDuree(t: string): number | undefined {
  if (/^\d+$/.test(t)) return +t;
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m) return undefined;
  const v = (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
  return v || undefined;
}

/* ---------------- plateau ---------------- */

/** Position (colonne, ligne) de la case i dans une grille qui serpente (gauche→droite puis droite→gauche). */
export function positionCase(i: number, colonnes: number): { x: number; y: number } {
  const y = Math.floor(i / colonnes);
  const r = i % colonnes;
  return { x: y % 2 === 0 ? r : colonnes - 1 - r, y };
}

export const COULEURS_EQUIPES = ['#e21b3c', '#1368ce', '#d89e00', '#26890c', '#864cbf', '#0aa3a3', '#e07b00', '#c2185b'];
export const COULEURS_PIONS = [
  '#e21b3c', '#1368ce', '#d89e00', '#26890c', '#864cbf', '#0aa3a3', '#e07b00', '#c2185b',
  '#46178f', '#00897b', '#6d4c41', '#5c6bc0', '#7cb342', '#f4511e', '#8e24aa', '#039be5'
];

export const OBJECTIF_DEFAUT: ObjectifPlateau = { type: 'arrivee', points: 5000, tours: 10, arriveeExacte: false };
export const RECOMPENSES_DEFAUT: Record<Difficulte, { points: number; cases: number }> = {
  facile: { points: 0.5, cases: 0 }, moyen: { points: 1, cases: 0 }, difficile: { points: 2, cases: 0 }
};
/** duel perdu : cases reculées selon la difficulté (objectifs « arrivée » et « tours ») */
export const RECUL_VS: Record<Difficulte, number> = { facile: 1, moyen: 2, difficile: 3 };
/** duel perdu : part des points du gagnant que perd le perdant (objectifs « points » et « tours ») */
export const PERTE_VS = 0.25;

/** pénalité du perdant d'un duel selon l'objectif de la partie */
export function penaliteVS(objectif: ObjectifPlateau['type'], d: Difficulte, gainGagnant: number): { recul: number; perte: number } {
  const perte = Math.max(0, Math.round(gainGagnant * PERTE_VS));
  if (objectif === 'arrivee') return { recul: RECUL_VS[d], perte: 0 };
  if (objectif === 'points') return { recul: 0, perte };
  return { recul: RECUL_VS[d], perte };
}
const estDifficulte = (x: unknown): x is Difficulte => x === 'facile' || x === 'moyen' || x === 'difficile';

/** durée de l'animation d'un pas du pion (une case) à l'écran ; le serveur attend d'autant avant la suite */
export const DUREE_UN_PAS = 280;

/** Case d'arrivée d'un pion qui avance de n : avec « arrivée exacte », le surplus le fait reculer. */
export function caseApresDeplacement(depart: number, n: number, nbCases: number, exacte: boolean, boucle = false): number {
  return deplacement(depart, n, nbCases, { exacte, boucle }).arrivee;
}

/**
 * Déplacement de n cases (négatif = recule), case par case. boucle : après la dernière case on repart
 * du départ (un tour de plateau de plus) ; exacte : le surplus fait reculer depuis l'arrivée ; sinon on s'arrête à l'arrivée.
 */
export function deplacement(depart: number, n: number, nbCases: number, o: { exacte?: boolean; boucle?: boolean } = {}): { arrivee: number; cases: number[]; tours: number } {
  const fin = nbCases - 1;
  const cases: number[] = [];
  let p = Math.max(0, Math.min(fin, depart)), tours = 0, sens = Math.sign(n) || 1;
  for (let k = 0; k < Math.abs(Math.round(n)); k++) {
    if (sens > 0 && p === fin) {
      if (o.boucle) { p = 0; tours++; cases.push(p); continue; }
      if (!o.exacte) break;
      sens = -1;
    }
    if (sens < 0 && p === 0) break;
    p += sens;
    cases.push(p);
  }
  return { arrivee: p, cases, tours };
}

/** chemin case par case jusqu'à une case précise (en avant, ou en arrière si elle est derrière ; en boucle on avance toujours) */
export function cheminVers(depart: number, cible: number, nbCases: number, boucle = false): { arrivee: number; cases: number[]; tours: number } {
  cible = Math.max(0, Math.min(nbCases - 1, Math.round(cible)));
  if (cible === depart) return { arrivee: cible, cases: [], tours: 0 };
  if (cible > depart) return deplacement(depart, cible - depart, nbCases);
  if (boucle) return deplacement(depart, nbCases - depart + cible, nbCases, { boucle: true });
  return deplacement(depart, cible - depart, nbCases);
}

/** angle (degrés, 0 = vers la droite) de la case i vers la case j sur le plateau en serpentin */
export function angleEntreCases(i: number, j: number, colonnes: number): number {
  const a = positionCase(i, colonnes), b = positionCase(j, colonnes);
  return Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
}

export function plateauParDefaut(nbCases = 24): ReglagePlateau {
  const cases: CasePlateau[] = [];
  for (let i = 0; i < nbCases; i++) {
    let type: CasePlateau['type'] = 'question';
    if (i === 0) type = 'depart';
    else if (i === nbCases - 1) type = 'arrivee';
    else if (i % 7 === 4) type = 'bonus';
    else if (i % 9 === 7) type = 'malus';   // jamais là où mène un bonus (et inversement)
    else if (i % 11 === 8) type = 'vs';
    else if (i % 13 === 10) type = 'tousRapide';
    else if (i % 17 === 13) type = 'cible';
    cases.push({ type, questionId: null, effet: type === 'bonus' ? 2 : type === 'malus' || type === 'cible' ? -2 : undefined, difficulte: estCaseQuestion(type) ? (i % 5 === 3 ? 'difficile' : i % 3 === 1 ? 'facile' : 'moyen') : undefined });
  }
  const equipes: Equipe[] = ['Rouge', 'Bleue', 'Jaune', 'Verte'].map((n, i) => ({ id: 'e' + (i + 1), nom: 'Équipe ' + n, couleur: COULEURS_EQUIPES[i] }));
  return { colonnes: 8, circuit: null, cases, equipes: { actif: false, liste: equipes }, de: { actif: true, faces: 6 }, vsAdversaire: 'choix', melangerCases: false, objectif: { ...OBJECTIF_DEFAUT }, recompenses: structuredClone(RECOMPENSES_DEFAUT), auto: true };
}

/** Change la taille du plateau en gardant ce qui existe (la dernière case reste l'arrivée). */
export function redimensionnerPlateau(p: ReglagePlateau, n: number): ReglagePlateau {
  n = Math.max(6, Math.min(100, Math.round(n)));
  const cases = p.cases.slice(0, n).map((c) => ({ ...c }));
  while (cases.length < n) cases.push({ type: 'question', questionId: null });
  cases.forEach((c, i) => { if (c.type === 'arrivee' && i !== n - 1) c.type = 'question'; });
  cases[0] = { ...cases[0], type: 'depart' };
  cases[n - 1] = { ...cases[n - 1], type: 'arrivee' };
  return { ...p, cases };
}

/* ---------------- création / nettoyage des données ---------------- */

export const nouvelId = (n = 10) => {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  const r = (globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto.getRandomValues(new Uint8Array(n)) : null;
  for (let i = 0; i < n; i++) s += a[(r ? r[i] : Math.floor(Math.random() * 256)) % a.length];
  return s;
};

export function nouvelleQuestion(type: TypeQuestion = 'quiz'): Question {
  const q: Question = { id: nouvelId(), type, texte: '', media: null, temps: 20, points: 'standard', chronoApresVideo: false };
  return adapterType(q, type);
}

/** Change le type d'une question en gardant ce qui peut l'être. */
export function adapterType(q: Question, type: TypeQuestion): Question {
  const n: Question = { ...q, type };
  const rep = q.reponses || [];
  if (type === 'quiz' || type === 'sondage' || type === 'blindtest') {
    const base = rep.length >= 2 ? rep.slice(0, 4) : [];
    while (base.length < 4) base.push({ texte: '', correcte: false });
    n.reponses = base.map((r) => ({ texte: q.type === 'vraifaux' ? '' : r.texte, correcte: type === 'sondage' ? false : r.correcte }));
    if (type !== 'sondage' && !n.reponses.some((r) => r.correcte)) n.reponses[0].correcte = true;
    // une seule bonne réponse au blind test (QCM)
    if (type === 'blindtest') { const k = n.reponses.findIndex((r) => r.correcte); n.reponses = n.reponses.map((r, i) => ({ ...r, correcte: i === k })); }
  } else if (type === 'vraifaux') {
    const vrai = rep[0]?.correcte ?? true;
    n.reponses = [{ texte: 'Vrai', correcte: vrai }, { texte: 'Faux', correcte: !vrai }];
  } else delete n.reponses;
  if (type === 'texte') n.acceptees = q.acceptees?.length ? q.acceptees : [''];
  else delete n.acceptees;
  if (type === 'curseur') n.curseur = q.curseur || { min: 0, max: 100, pas: 1, unite: '', bonne: 50, tolerance: 0 };
  else delete n.curseur;
  if (type === 'puzzle') n.elements = q.elements?.length ? q.elements : ['', '', '', ''];
  else delete n.elements;
  if (type !== 'quiz') delete n.multiple;
  if (type === 'sondage' || type === 'nuage' || type === 'diapo') n.points = 'aucun';
  else if (q.points === 'aucun' && SANS_POINTS.includes(q.type)) n.points = 'standard';
  if (type === 'diapo') n.description = q.description || '';
  if (type === 'blindtest') {
    n.blindtest = q.blindtest || blindTestParDefaut();
    if (!n.texte.trim()) n.texte = QUESTION_BLINDTEST_DEFAUT;
    if (n.temps < 10) n.temps = 20;
  } else delete n.blindtest;
  return n;
}

export function nouveauQuiz(titre = 'Nouveau quiz', mode: Quiz['mode'] = 'classique'): Quiz {
  const t = Date.now();
  return {
    format: FORMAT_QUIZ, id: nouvelId(), titre, description: '', couverture: null, mode,
    questions: [nouvelleQuestion('quiz')],
    plateau: mode === 'plateau' ? plateauParDefaut() : undefined,
    cree: t, modifie: t
  };
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');

function nettoyerMedia(m: any): Media | null {
  if (!m || typeof m !== 'object') return null;
  if (m.type === 'image' && typeof m.src === 'string' && m.src) return { type: 'image', src: m.src.slice(0, 2000) };
  if (m.type === 'youtube' && typeof m.id === 'string' && /^[\w-]{11}$/.test(m.id)) {
    const out: Media = { type: 'youtube', id: m.id };
    if (Number.isFinite(m.debut) && m.debut > 0) out.debut = Math.floor(m.debut);
    if (Number.isFinite(m.fin) && m.fin > 0) out.fin = Math.floor(m.fin);
    return out;
  }
  return null;
}

/** Remet un quiz (lu depuis un fichier ou reçu) dans un état valide. Ne lève jamais d'erreur. */
export function normaliserQuiz(x: any): Quiz {
  const q = nouveauQuiz();
  if (!x || typeof x !== 'object') return q;
  q.id = typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) ? x.id : q.id;
  q.titre = str(x.titre, 120) || 'Sans titre';
  q.description = str(x.description, 1000);
  q.couverture = typeof x.couverture === 'string' ? x.couverture.slice(0, 2000) : null;
  q.mode = x.mode === 'plateau' ? 'plateau' : 'classique';
  if (PLAYLISTS.includes(x.bandeOriginale)) q.bandeOriginale = x.bandeOriginale;
  q.cree = num(x.cree, q.cree); q.modifie = num(x.modifie, q.modifie);
  const qs = Array.isArray(x.questions) ? x.questions : [];
  q.questions = qs.slice(0, 300).map((y: any) => {
    const type: TypeQuestion = ([
      'quiz', 'vraifaux', 'texte', 'curseur', 'puzzle', 'sondage', 'nuage', 'diapo', 'blindtest'
    ] as TypeQuestion[]).includes(y?.type) ? y.type : 'quiz';
    let n: Question = {
      id: typeof y?.id === 'string' && y.id ? y.id.slice(0, 40) : nouvelId(),
      type, texte: str(y?.texte, 300), media: nettoyerMedia(y?.media),
      temps: (TEMPS_POSSIBLES as readonly number[]).includes(y?.temps) ? y.temps : 20,
      points: ['standard', 'double', 'aucun'].includes(y?.points) ? y.points : 'standard',
      chronoApresVideo: !!y?.chronoApresVideo
    };
    if (Array.isArray(y?.reponses)) n.reponses = y.reponses.slice(0, 4).map((r: any) => ({ texte: str(r?.texte, 120), correcte: !!r?.correcte }));
    if (typeof y?.multiple === 'boolean') n.multiple = y.multiple;
    if (Array.isArray(y?.acceptees)) n.acceptees = y.acceptees.slice(0, 20).map((a: any) => str(a, 100));
    if (y?.curseur && typeof y.curseur === 'object') {
      const c = y.curseur;
      const min = num(c.min, 0), max = Math.max(num(c.max, 100), min + 1e-9);
      n.curseur = { min, max, pas: Math.max(num(c.pas, 1), 1e-6), unite: str(c.unite, 20), bonne: Math.min(Math.max(num(c.bonne, min), min), max), tolerance: Math.abs(num(c.tolerance, 0)) };
    }
    if (Array.isArray(y?.elements)) n.elements = y.elements.slice(0, 4).map((e: any) => str(e, 80));
    if (typeof y?.description === 'string') n.description = str(y.description, 1000);
    if (estDifficulte(y?.difficulte)) n.difficulte = y.difficulte;
    if (ficheMusique(y?.musique)?.ambiances.includes('question')) n.musique = y.musique;
    if (typeof y?.son === 'string' && /^medias\/[\w.-]+\.(ogg|oga|mp3|wav|webm|flac)$/i.test(y.son)) n.son = y.son;
    if (type === 'blindtest') n.blindtest = nettoyerBlindTest(y?.blindtest);
    n = adapterType(n, type);
    if (type === 'vraifaux' && Array.isArray(y?.reponses)) {
      const vrai = !!y.reponses[0]?.correcte;
      n.reponses = [{ texte: 'Vrai', correcte: vrai }, { texte: 'Faux', correcte: !vrai }];
    }
    return n;
  });
  if (!q.questions.length) q.questions = [nouvelleQuestion()];
  if (x.plateau && typeof x.plateau === 'object') {
    const p = x.plateau, d = plateauParDefaut();
    // ancien réglage global « tout le monde répond » : ses cases question deviennent des cases « tout le monde répond »
    const tous = p.quiRepond === 'tous';
    const cases: CasePlateau[] = Array.isArray(p.cases) ? p.cases.slice(0, 100).map((c: any) => {
      let type: TypeCase = (TYPES_CASE as unknown[]).includes(c?.type) ? c.type : 'question';
      if (tous && type === 'question') type = 'tousBonnes';
      let effet = Number.isFinite(c?.effet) ? Math.max(-20, Math.min(20, Math.round(c.effet))) : undefined;
      if (type === 'cible' && !effet) effet = -2;
      return {
        type, questionId: typeof c?.questionId === 'string' ? c.questionId : null, effet,
        libelle: typeof c?.libelle === 'string' ? c.libelle.slice(0, 40) : undefined,
        difficulte: estDifficulte(c?.difficulte) ? c.difficulte : undefined,
        ...(type === 'blindtest' && (QUI_REPOND_CASE as unknown[]).includes(c?.qui) && c.qui !== 'actif' ? { qui: c.qui as QuiRepondCase } : {})
      };
    }) : d.cases;
    const casesOk = cases.length >= 6 ? cases : d.cases;
    let pl: ReglagePlateau = {
      colonnes: Math.max(3, Math.min(14, Math.round(num(p.colonnes, d.colonnes)))),
      circuit: nettoyerCircuit(p.circuit, casesOk.length),
      cases: casesOk,
      equipes: {
        actif: !!p.equipes?.actif,
        liste: Array.isArray(p.equipes?.liste) && p.equipes.liste.length >= 2
          ? p.equipes.liste.slice(0, 8).map((e: any, i: number) => ({ id: str(e?.id, 20) || 'e' + (i + 1), nom: str(e?.nom, 40) || 'Équipe ' + (i + 1), couleur: /^#[0-9a-f]{6}$/i.test(e?.couleur) ? e.couleur : COULEURS_EQUIPES[i % 8] }))
          : d.equipes.liste
      },
      de: { actif: p.de?.actif !== false, faces: Math.max(2, Math.min(20, Math.round(num(p.de?.faces, 6)))) },
      vsAdversaire: p.vsAdversaire === 'hasard' ? 'hasard' : 'choix',
      melangerCases: !!p.melangerCases,
      auto: p.auto !== false,
      objectif: {
        type: ['arrivee', 'points', 'tours'].includes(p.objectif?.type) ? p.objectif.type : 'arrivee',
        points: Math.max(100, Math.min(1000000, Math.round(num(p.objectif?.points, OBJECTIF_DEFAUT.points)))),
        tours: Math.max(1, Math.min(200, Math.round(num(p.objectif?.tours, OBJECTIF_DEFAUT.tours)))),
        arriveeExacte: !!p.objectif?.arriveeExacte
      },
      recompenses: Object.fromEntries((['facile', 'moyen', 'difficile'] as Difficulte[]).map((k) => [k, {
        points: Math.max(0, Math.min(10, num(p.recompenses?.[k]?.points, RECOMPENSES_DEFAUT[k].points))),
        cases: Math.max(0, Math.min(20, Math.round(num(p.recompenses?.[k]?.cases, RECOMPENSES_DEFAUT[k].cases))))
      }])) as ReglagePlateau['recompenses']
    };
    // objectif « points » avec un tracé : circuit sans arrivée ; sinon chemin en serpentin terminé par l'arrivée
    pl = estCircuit(pl) ? { ...pl, cases: casesPourCircuit(pl.cases) } : redimensionnerPlateau(pl, pl.cases.length);
    q.plateau = pl;
  } else if (q.mode === 'plateau') q.plateau = plateauParDefaut();
  return q;
}

/** Problèmes qui empêchent de jouer une question (affichés dans l'éditeur). */
export function problemesQuestion(q: Question): string[] {
  const p: string[] = [];
  if (!q.texte.trim()) p.push(q.type === 'diapo' ? 'Titre manquant' : 'Question manquante');
  if (q.type === 'quiz' || q.type === 'sondage') {
    const remplies = (q.reponses || []).filter((r) => r.texte.trim());
    if (remplies.length < 2) p.push('Au moins 2 réponses');
    if (q.type === 'quiz' && !(q.reponses || []).some((r) => r.correcte && r.texte.trim())) p.push('Aucune bonne réponse');
  }
  if (q.type === 'texte' && !(q.acceptees || []).some((a) => a.trim())) p.push('Aucune réponse acceptée');
  if (q.type === 'puzzle' && (q.elements || []).filter((e) => e.trim()).length < 3) p.push('Au moins 3 éléments');
  if (q.type === 'curseur' && q.curseur && q.curseur.max <= q.curseur.min) p.push('Le maximum doit dépasser le minimum');
  if (q.type === 'blindtest') {
    const bt = q.blindtest;
    if (!bt?.source) p.push('Extrait manquant (lien YouTube ou fichier audio)');
    else if (bt.mode === 'qcm') {
      if ((q.reponses || []).filter((r) => r.texte.trim()).length < 2) p.push('Au moins 2 réponses');
      if (!(q.reponses || []).some((r) => r.correcte && r.texte.trim())) p.push('Aucune bonne réponse');
    } else {
      const dv = aDeviner(bt.deviner);
      if (dv.titre && !bt.titre.trim()) p.push('Titre du morceau manquant');
      if (dv.artiste && !bt.artiste.trim()) p.push('Artiste manquant');
    }
  }
  return p;
}

/** Prépare une question pour le jeu : retire les réponses vides (quiz, sondage, puzzle). */
export function questionJouable(q: Question): Question {
  const n: Question = { ...q };
  if (q.type === 'quiz' || q.type === 'sondage' || q.type === 'blindtest') n.reponses = (q.reponses || []).filter((r) => r.texte.trim());
  if (q.type === 'puzzle') n.elements = (q.elements || []).filter((e) => e.trim());
  if (q.type === 'texte') n.acceptees = (q.acceptees || []).filter((a) => a.trim());
  return n;
}
