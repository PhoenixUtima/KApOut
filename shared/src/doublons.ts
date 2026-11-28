// Détection des questions en double (même question, ou même fait demandé autrement).
// Sert pendant la génération IA (serveur) et dans la fenêtre de résultat (interface).
import type { Question } from './types';

// mots trop courants pour distinguer deux questions
const VIDES = new Set(('le la les l un une des du de d au aux a à et ou en est sont quel quelle quels quelles qui que quoi qu ' +
  'combien comment pourquoi ou où quand ce cet cette ces son sa ses leur leurs dans sur par pour avec sans plus moins ' +
  'tres très il elle ils elles on se s y ne pas vrai faux the of is ville pays nom annee appelle appele').split(' '));

/** mots significatifs d'un texte (minuscules, sans accents, réduits à leur racine : 5 premières lettres, « France » = « française ») */
export function motsCles(texte: string): Set<string> {
  const mots = String(texte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter((m) => m && !VIDES.has(m))
    .map((m) => m.slice(0, 5));
  return new Set(mots);
}

const compact = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** bonne réponse d'une question, sous une forme comparable (null si elle ne distingue rien : vrai/faux, sondage…) */
export function cleReponse(q: Partial<Question>): string | null {
  switch (q.type) {
    case 'quiz': { const r = (q.reponses || []).filter((x) => x.correcte).map((x) => compact(x.texte)).filter(Boolean).sort(); return r.length ? r.join('|') : null; }
    case 'texte': return compact(q.acceptees?.find((a) => a.trim()) || '') || null;
    case 'curseur': return q.curseur ? 'n' + q.curseur.bonne : null;
    case 'puzzle': return (q.elements || []).map(compact).join('>') || null;
    default: return null;
  }
}

/**
 * Deux questions sont-elles des doublons ? Même texte, ou presque les mêmes mots (≥ 75 %),
 * ou la même bonne réponse avec une bonne part de mots en commun (≥ 40 %).
 */
export function sontDoublons(a: Partial<Question>, b: Partial<Question>): boolean {
  const ta = compact(a.texte || ''), tb = compact(b.texte || '');
  if (!ta || !tb) return false;
  if (ta === tb) return true;
  const ma = motsCles(a.texte || ''), mb = motsCles(b.texte || '');
  if (!ma.size || !mb.size) return false;
  let communs = 0;
  for (const m of ma) if (mb.has(m)) communs++;
  const jaccard = communs / (ma.size + mb.size - communs);
  if (jaccard >= 0.75) return true;
  const ra = cleReponse(a), rb = cleReponse(b);
  return !!ra && ra === rb && jaccard >= 0.4;
}

/**
 * Doublons d'une liste : pour chaque question en double, l'indice de la question qu'elle répète
 * (dans la liste, la première gardée) ou « existante » (déjà dans le quiz). Les questions sans doublon n'y sont pas.
 */
export function trouverDoublons(liste: Partial<Question>[], existantes: Partial<Question>[] = []): Map<number, number | 'existante'> {
  const res = new Map<number, number | 'existante'>();
  liste.forEach((q, i) => {
    if (existantes.some((e) => sontDoublons(q, e))) { res.set(i, 'existante'); return; }
    for (let k = 0; k < i; k++) if (!res.has(k) && sontDoublons(q, liste[k])) { res.set(i, k); return; }
  });
  return res;
}
