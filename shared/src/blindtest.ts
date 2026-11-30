// KApOut — blind test : réglages par défaut, nettoyage, comparaison tolérante des réponses libres, barème du buzzer.
// Code pur (sans dépendance) : utilisé par le serveur, l'éditeur et les tests.
import type { ReglageBlindTest, ReponseBlindTest, Points, SourceAudio, DevinerBlindTest } from './types';
import { DUREES_EXTRAIT, MODES_BLINDTEST, DEVINER_BLINDTEST, RELANCES_BUZZER } from './types';

export const QUESTION_BLINDTEST_DEFAUT = 'Quel est ce morceau ?';
export const POINTS_BUZZER_DEFAUT = 1000;
/** buzzer en cooldown : délai par défaut et bornes (secondes) */
export const DELAI_RELANCE_DEFAUT = 5, DELAI_RELANCE_MIN = 1, DELAI_RELANCE_MAX = 60;

export function blindTestParDefaut(): ReglageBlindTest {
  return {
    source: null, debut: 0, duree: 15, mode: 'qcm', deviner: 'les2',
    titre: '', artiste: '', variantesTitre: [], variantesArtiste: [], pochette: null,
    buzzer: { pauseAudio: true, bareme: 'fixe', points: POINTS_BUZZER_DEFAUT, penalite: 0, relance: 'unique', delaiRelance: DELAI_RELANCE_DEFAUT }
  };
}

/** champs à deviner (réponse libre et buzzer) */
export const aDeviner = (d: DevinerBlindTest) => ({ titre: d !== 'artiste', artiste: d !== 'titre' });

const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const liste = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20).map((x) => texte(x, 100)) : []);
const borne = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);

export function nettoyerSource(s: any): SourceAudio | null {
  if (s?.type === 'youtube' && typeof s.id === 'string' && /^[\w-]{11}$/.test(s.id)) return { type: 'youtube', id: s.id };
  if (s?.type === 'fichier' && typeof s.src === 'string' && /^medias\/[\w.-]+\.(ogg|oga|mp3|wav|webm|flac|m4a|aac)$/i.test(s.src)) return { type: 'fichier', src: s.src };
  return null;
}

/** Remet des réglages de blind test (lus dans un fichier, reçus de l'éditeur) dans un état valide. */
export function nettoyerBlindTest(x: any): ReglageBlindTest {
  const d = blindTestParDefaut();
  if (!x || typeof x !== 'object') return d;
  const b = x.buzzer || {};
  return {
    source: nettoyerSource(x.source),
    debut: Math.floor(borne(x.debut, 0, 6 * 3600, 0)),
    duree: (DUREES_EXTRAIT as readonly number[]).includes(x.duree) ? x.duree : d.duree,
    mode: MODES_BLINDTEST.includes(x.mode) ? x.mode : d.mode,
    deviner: DEVINER_BLINDTEST.includes(x.deviner) ? x.deviner : d.deviner,
    titre: texte(x.titre, 120), artiste: texte(x.artiste, 120),
    variantesTitre: liste(x.variantesTitre), variantesArtiste: liste(x.variantesArtiste),
    pochette: typeof x.pochette === 'string' && x.pochette ? x.pochette.slice(0, 2000) : null,
    buzzer: {
      pauseAudio: b.pauseAudio !== false,
      bareme: b.bareme === 'degressif' ? 'degressif' : 'fixe',
      points: Math.round(borne(b.points, 0, 10000, POINTS_BUZZER_DEFAUT)),
      penalite: Math.round(borne(b.penalite, 0, 10000, 0)),
      relance: RELANCES_BUZZER.includes(b.relance) ? b.relance : 'unique',
      delaiRelance: Math.round(borne(b.delaiRelance, DELAI_RELANCE_MIN, DELAI_RELANCE_MAX, DELAI_RELANCE_DEFAUT))
    }
  };
}

/* ---------------- comparaison tolérante ---------------- */

const ARTICLES = /^(the|le|la|les|l|a|an|un|une|des|el|los|las|die|der|das)\s+/;

/** casse, accents, ponctuation, « & », articles en tête (the / le / la / les…) et espaces ignorés */
export function normaliserTitre(s: string): string {
  let t = String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' et ')
    .replace(/[’'`]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  t = t.replace(ARTICLES, '');
  return t.replace(/\band\b/g, 'et').replace(/\s+/g, '');
}

/** distance de Levenshtein (nombre de lettres à changer), arrêtée dès qu'elle dépasse `max` */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    let mini = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cour.push(v);
      if (v < mini) mini = v;
    }
    if (mini > max) return max + 1;
    prec = cour;
  }
  return prec[b.length];
}

/** fautes de frappe tolérées selon la longueur de la réponse attendue */
export const fautesTolerees = (n: number) => (n <= 4 ? 0 : n <= 8 ? 1 : n <= 16 ? 2 : 3);

/** formes acceptées d'une réponse : telle quelle, et sans ce qui est entre parenthèses / après « - » (Remastered, feat.…) */
function formes(attendu: string): string[] {
  const f = new Set<string>();
  const ajouter = (s: string) => { const n = normaliserTitre(s); if (n) f.add(n); };
  ajouter(attendu);
  ajouter(attendu.replace(/[([{].*?[)\]}]/g, ' '));
  ajouter(attendu.replace(/\s[-–—]\s.*$/, ''));
  ajouter(attendu.replace(/\b(feat|ft|featuring)\b.*$/i, ''));
  return [...f];
}

/** la saisie correspond-elle à l'une des réponses attendues (avec une petite tolérance aux fautes) ? */
export function correspond(saisie: string | undefined, attendus: string[]): boolean {
  const s = normaliserTitre(saisie || '');
  if (!s) return false;
  for (const a of attendus) {
    for (const f of formes(a)) {
      if (f === s) return true;
      const tol = fautesTolerees(f.length);
      if (tol && levenshtein(s, f, tol) <= tol) return true;
    }
  }
  return false;
}

/** réponse libre : ce qui est juste, et la part des points gagnée (titre et artiste comptent chacun pour moitié) */
export function evaluerLibre(bt: ReglageBlindTest, r: ReponseBlindTest | null): { titre: boolean | null; artiste: boolean | null; fraction: number } {
  const dv = aDeviner(bt.deviner);
  const titre = dv.titre ? correspond(r?.titre, [bt.titre, ...bt.variantesTitre].filter((x) => x.trim())) : null;
  const artiste = dv.artiste ? correspond(r?.artiste, [bt.artiste, ...bt.variantesArtiste].filter((x) => x.trim())) : null;
  const demandes = [titre, artiste].filter((x) => x !== null) as boolean[];
  return { titre, artiste, fraction: demandes.length ? demandes.filter(Boolean).length / demandes.length : 0 };
}

/** buzzer : points d'une réponse validée (rang = ordre d'arrivée du buzz, 1 = le premier) */
export function pointsBuzzer(bt: ReglageBlindTest, rang: number, fraction: number, mode: Points): number {
  if (mode === 'aucun' || fraction <= 0) return 0;
  const coef = bt.buzzer.bareme === 'degressif' ? Math.max(0.25, 1 - 0.25 * (Math.max(1, rang) - 1)) : 1;
  const base = Math.round(bt.buzzer.points * coef * Math.min(1, fraction));
  return mode === 'double' ? base * 2 : base;
}

/** miniature d'une vidéo YouTube (révélation sans pochette) */
export const miniatureYoutube = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** « 1:05 » ⇄ 65 secondes (champ de départ de l'extrait) */
export function lireMinutes(s: string): number | null {
  const t = String(s || '').trim();
  if (/^\d+$/.test(t)) return +t;
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/);
  if (!m) return null;
  return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]);
}
export function ecrireMinutes(s: number): string {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0');
}

/** « Artiste - Titre (Clip officiel) » (titre d'une vidéo YouTube) → { artiste, titre } */
export function devinerDepuisTitreVideo(titreVideo: string, chaine = ''): { titre: string; artiste: string } {
  const propre = (s: string) => s.replace(/[([{][^)\]}]*(official|officiel|clip|video|vidéo|audio|lyrics?|paroles|hd|4k|remaster)[^)\]}]*[)\]}]/gi, '').replace(/\s+/g, ' ').trim();
  const t = propre(titreVideo);
  const m = t.match(/^(.+?)\s[-–—|]\s(.+)$/);
  if (m) return { artiste: m[1].trim(), titre: m[2].trim() };
  return { titre: t, artiste: chaine.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() };
}
