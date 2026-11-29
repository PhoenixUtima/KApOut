// KApOut — génération de questions avec Google Gemini (offre gratuite, clés personnelles dans Paramètres).
// Plusieurs « instances » (une clé chacune) se partagent les tâches selon leurs rôles :
// rédaction → re-vérification (par une autre IA si possible) → images → sons → musiques.
// Pour chaque tâche, on prend l'instance la moins utilisée aujourd'hui. Les clés restent sur ce PC.
import {
  type Question, type TypeQuestion, type Quiz, type Playlist, type Difficulte, type InstanceIA, type RoleIA, type RepartitionNiveaux,
  normaliserQuiz, MUSIQUES, PLAYLISTS, DIFFICULTES, fichesPourIA, instancesPour, jourQuota, modeleSature, trouverDoublons
} from '@kapout/shared';
import { chercherCommons, candidatsCommons, telecharger, type TrouveCommons } from './commons';

export interface DemandeIA {
  theme: string;
  nombre?: number;
  difficulte?: Difficulte;
  /** nombre de questions de chaque niveau (prioritaire sur nombre + difficulte) */
  repartition?: RepartitionNiveaux;
  types: TypeQuestion[];
  public?: string;      // ex. « enfants de 10 ans »
  temps?: number;
  verifier?: boolean;
  images?: boolean;
  sons?: boolean;
  musiques?: boolean;
  /** questions déjà dans le quiz (textes) : l'IA ne doit pas les répéter */
  existantes?: string[];
}

/** accès aux instances (lecture + compteurs), fourni par le serveur */
export interface GestionIA {
  liste(): InstanceIA[];
  modeleDefaut(): string;
  noter(id: string, n: { modele?: string; appel?: boolean; sature?: boolean; erreur?: string }): void;
}

/** enregistrement des médias trouvés (Donnees\Medias) */
export interface OutilsMedias {
  image(b: Buffer): Promise<string>;
  son(b: Buffer, ext: string): Promise<string>;
}

export interface EtapeIA { role: RoleIA; instance: string | null; ok: boolean; detail: string }
export interface VerifIA { id: string; statut: 'ok' | 'corrigee' | 'douteuse'; remarque: string }

// essayés dans l'ordre si le modèle choisi n'existe pas ou est surchargé (Google retire régulièrement les anciens)
const MODELES_SECOURS = ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-pro-latest'];
const IDS_MUSIQUE_QUESTION = MUSIQUES.filter((m) => m.ambiances.includes('question')).map((m) => m.id);

const PROPRIETES_QUESTION = {
  type: { type: 'STRING', enum: ['quiz', 'vraifaux', 'texte', 'curseur', 'puzzle', 'sondage'] },
  texte: { type: 'STRING' },
  difficulte: { type: 'STRING', enum: DIFFICULTES },
  reponses: { type: 'ARRAY', items: { type: 'OBJECT', properties: { texte: { type: 'STRING' }, correcte: { type: 'BOOLEAN' } }, required: ['texte', 'correcte'] } },
  acceptees: { type: 'ARRAY', items: { type: 'STRING' } },
  curseur: {
    type: 'OBJECT',
    properties: { min: { type: 'NUMBER' }, max: { type: 'NUMBER' }, pas: { type: 'NUMBER' }, unite: { type: 'STRING' }, bonne: { type: 'NUMBER' }, tolerance: { type: 'NUMBER' } },
    required: ['min', 'max', 'pas', 'unite', 'bonne', 'tolerance']
  },
  elements: { type: 'ARRAY', items: { type: 'STRING' } }
};

const SCHEMA = {
  type: 'OBJECT',
  properties: { questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: PROPRIETES_QUESTION, required: ['type', 'texte', 'difficulte', 'reponses'] } } },
  required: ['questions']
};

const REGLES_TYPES = [
  `- "quiz" : le tableau "reponses" est OBLIGATOIRE et contient exactement 4 propositions courtes (max 60 caractères, jamais vides), une seule correcte (correcte=true), les autres plausibles.`,
  `- "vraifaux" : reponses = [{"texte":"Vrai","correcte":...},{"texte":"Faux","correcte":...}].`,
  `- "texte" : réponse courte d'un ou deux mots ; acceptees = les orthographes acceptables.`,
  `- "curseur" : réponse numérique. L'objet "curseur" est OBLIGATOIRE : bonne = la vraie réponse (nombre exact), min et max = bornes du curseur qui encadrent largement la réponse SANS la mettre au milieu, pas = précision (1 en général), unite (ex. "m", "km", "ans", "%"), tolerance = écart accepté (0 si valeur exacte). Exemple pour la hauteur de la tour Eiffel : {"min":100,"max":600,"pas":1,"unite":"m","bonne":330,"tolerance":15}. Ne mets pas la réponse dans "reponses".`,
  `- "puzzle" : elements = 4 éléments courts dans le BON ordre (chronologique, taille…), et la question dit selon quel ordre.`,
  `- "sondage" : "reponses" = 2 à 4 propositions (jamais vides), toutes correcte=false.`,
  `- Pour les types sans propositions (texte, curseur, puzzle), "reponses" = [].`,
  `- Question claire, max 120 caractères. Faits exacts et vérifiables uniquement.`,
  `- Aucun doublon : jamais deux questions sur le même fait, ni la même question reformulée, ni deux fois la même bonne réponse.`
];

/** questions déjà dans le quiz (textes, bornés) */
const listeExistantes = (d: DemandeIA): string[] =>
  (Array.isArray(d.existantes) ? d.existantes : []).filter((t): t is string => typeof t === 'string' && !!t.trim()).slice(0, 300).map((t) => t.trim().slice(0, 200));

/** consigne « ne répète pas celles-ci » (au plus 150 questions citées pour ne pas alourdir la demande) */
const consigneDejaPosees = (textes: string[]) => textes.length
  ? [`Ces questions existent déjà : n'en répète AUCUNE, même reformulée, et ne demande pas le même fait :`, ...textes.slice(0, 150).map((t) => `- ${t}`)].join('\n')
  : '';

/** nombre de questions par niveau (total entre 1 et 30) */
export function repartitionDemande(d: DemandeIA): RepartitionNiveaux {
  const n = (v: unknown) => Math.max(0, Math.min(30, Math.round(Number(v) || 0)));
  let r: RepartitionNiveaux = d.repartition
    ? { facile: n(d.repartition.facile), moyen: n(d.repartition.moyen), difficile: n(d.repartition.difficile) }
    : { facile: 0, moyen: 0, difficile: 0, [d.difficulte || 'moyen']: Math.max(1, n(d.nombre) || 5) } as RepartitionNiveaux;
  let total = r.facile + r.moyen + r.difficile;
  if (!total) r = { facile: 0, moyen: 5, difficile: 0 }, total = 5;
  while (total > 30) { const k = (['difficile', 'moyen', 'facile'] as Difficulte[]).find((x) => r[x] > 0)!; r[k]--; total--; }
  return r;
}

function consigne(d: DemandeIA, r: RepartitionNiveaux) {
  const types = (d.types.length ? d.types : ['quiz']).join(', ');
  const niveaux = DIFFICULTES.filter((k) => r[k]).map((k) => `${r[k]} ${k}${r[k] > 1 ? 's' : ''}`).join(', ');
  return [
    `Tu écris des questions pour un quiz en temps réel (style jeu télévisé), en français.`,
    `Thème : ${d.theme}.${d.public ? ` Public : ${d.public}.` : ''}`,
    `Écris exactement ${r.facile + r.moyen + r.difficile} questions : ${niveaux}. Le champ "difficulte" de chaque question indique son niveau (facile = la plupart des gens savent ; moyen = il faut s'y connaître un peu ; difficile = pour les passionnés).`,
    `Types autorisés (varie-les) : ${types}.`,
    `Règles :`, ...REGLES_TYPES,
    consigneDejaPosees(listeExistantes(d))
  ].filter(Boolean).join('\n');
}

/** un nom de modèle Gemini plausible (« gemini-… ») ; sinon on prend les modèles par défaut */
const modeleValide = (m?: string) => (m && /^gemini[\w.-]*$/i.test(m.trim()) ? m.trim() : undefined);

/**
 * Appel Gemini avec réponse JSON imposée, pour un rôle donné : essaie les instances de ce rôle
 * (la moins utilisée d'abord), et pour chacune les modèles de secours si le modèle n'existe pas ou est surchargé.
 */
async function appelGemini(g: GestionIA, role: RoleIA, texte: string, schema: object, temperature: number, eviter?: string): Promise<{ donnees: any; instance: InstanceIA }> {
  const jour = jourQuota();
  const candidates = instancesPour(g.liste(), role, jour, eviter, modeleValide(g.modeleDefaut()));
  if (!candidates.length) throw new Error('cleManquante');
  const corps = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: texte }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature }
  });
  let derniere = 'erreurIA';
  for (const inst of candidates) {
    // modèles à essayer, sans ceux dont cette clé a déjà épuisé le quota du jour (Google compte par modèle)
    const modeles = [modeleValide(inst.modele), modeleValide(g.modeleDefaut()), ...MODELES_SECOURS]
      .filter((m, i, t): m is string => !!m && t.indexOf(m) === i && !modeleSature(inst, m, jour));
    if (!modeles.length) derniere = 'quota';
    instance: for (const m of modeles) {
      let r: Response;
      g.noter(inst.id, { modele: m, appel: true });
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': inst.cle }, body: corps,
          signal: AbortSignal.timeout(40000)
        });
      } catch (e: any) {
        // trop lent (modèle surchargé) : modèle suivant ; pas de réseau du tout : hors ligne
        if (e?.name === 'TimeoutError' || e?.name === 'AbortError') { derniere = 'quota'; continue; }
        throw new Error('horsLigne');
      }
      if (r.status === 404) { derniere = 'modeleIntrouvable'; continue; }
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        const t = await r.text();
        if (/API_KEY|key/i.test(t)) { g.noter(inst.id, { erreur: 'cleInvalide' }); derniere = 'cleInvalide'; break instance; }
        derniere = 'erreurIA'; continue;
      }
      if (r.status === 429) {
        // quota du jour de ce modèle épuisé (« …PerDay… ») : on le retient ; limite par minute : juste passer au modèle suivant
        if (/PerDay/i.test(await r.text().catch(() => ''))) g.noter(inst.id, { modele: m, sature: true });
        derniere = 'quota'; continue;
      }
      if (!r.ok) { derniere = r.status === 503 ? 'quota' : 'erreurIA'; continue; }                    // 503 = surchargé : modèle suivant
      const j: any = await r.json();
      const texteRep = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
      if (inst.erreur) g.noter(inst.id, { erreur: '' });
      try { return { donnees: JSON.parse(texteRep), instance: inst }; } catch { derniere = 'reponseIllisible'; continue; }
    }
  }
  throw new Error(derniere);
}

/**
 * Question « curseur » : l'IA oublie parfois l'objet curseur (le curseur restait alors à 50 sur 0–100) ou donne
 * des bornes incohérentes. On récupère la réponse où elle l'a mise et on recalcule des bornes ; null = inutilisable.
 */
export function reparerCurseur(q: any, hasard = Math.random): any | null {
  if (q?.type !== 'curseur') return q;
  const c: any = q.curseur && typeof q.curseur === 'object' ? { ...q.curseur } : {};
  const nb = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(/\s/g, '').replace(',', '.')) : NaN);
  const extraire = (v: unknown) => { const m = String(v ?? '').replace(/(\d)[\s\u00a0\u202f](?=\d{3}(\D|$))/g, '$1').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : NaN; };
  let bonne = nb(c.bonne);
  if (!Number.isFinite(bonne)) {
    const pistes = [q.bonne, q.valeur, ...(Array.isArray(q.acceptees) ? q.acceptees : []), ...(Array.isArray(q.reponses) ? q.reponses.filter((r: any) => r?.correcte).map((r: any) => r.texte) : [])];
    bonne = pistes.map(extraire).find(Number.isFinite) ?? NaN;
  }
  if (!Number.isFinite(bonne)) return null;
  let min = nb(c.min), max = nb(c.max), pas = nb(c.pas);
  const decimales = (String(bonne).split('.')[1] || '').length;
  if (!(pas > 0) || Math.abs((bonne - (Number.isFinite(min) ? min : 0)) / pas - Math.round((bonne - (Number.isFinite(min) ? min : 0)) / pas)) > 1e-6) pas = decimales ? 10 ** -Math.min(decimales, 3) : 1;
  // bornes absentes, incohérentes, ou réponse pile au milieu (trop facile à deviner) : on en recalcule
  const milieu = Number.isFinite(min) && Number.isFinite(max) && Math.abs(bonne - (min + max) / 2) < (max - min) * 0.02;
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max && bonne >= min && bonne <= max) || milieu) {
    const arrondi = (x: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(Math.abs(x), 1))); return Math.ceil(x / p) * p; };
    const annee = Number.isInteger(bonne) && bonne >= 1000 && bonne <= 2100 && /ann[ée]e|quand|si[èe]cle/i.test(String(q.texte || ''));
    if (annee) { min = Math.floor((bonne - 20 - hasard() * 80) / 10) * 10; max = min + (hasard() < 0.5 ? 150 : 200); }
    else if (bonne >= 0) { min = 0; max = arrondi(Math.max(bonne, 1) * (1.4 + hasard() * 1.4)); if (max <= bonne) max = arrondi(bonne * 2); }
    else { max = 0; min = -arrondi(-bonne * (1.4 + hasard() * 1.4)); }
  }
  const tolerance = nb(c.tolerance);
  return { ...q, reponses: undefined, acceptees: undefined, curseur: { min, max, pas, unite: typeof c.unite === 'string' ? c.unite : '', bonne, tolerance: tolerance >= 0 ? tolerance : 0 } };
}

/**
 * Propositions de réponse : l'IA oublie parfois le tableau « reponses » ou le renvoie vide (la question
 * arrivait alors avec 4 cases vides). On récupère ce qui peut l'être ; null = question à refaire.
 */
export function reparerReponses(q: any): any | null {
  if (!q || typeof q !== 'object' || !String(q.texte ?? '').trim()) return null;
  const liste = (l: unknown): any[] => (Array.isArray(l) ? l : []);
  const reps = liste(q.reponses)
    .map((r) => (typeof r === 'string' ? { texte: r.trim(), correcte: false } : { texte: String(r?.texte ?? '').trim(), correcte: r?.correcte === true }))
    .filter((r, i, t) => r.texte && t.findIndex((x) => x.texte.toLowerCase() === r.texte.toLowerCase()) === i);
  const acc = liste(q.acceptees).map((a) => String(a ?? '').trim()).filter(Boolean);
  switch (q.type) {
    case 'quiz': {
      const bonne = reps.find((r) => r.correcte);
      if (bonne && reps.length >= 2) {
        // une seule bonne réponse, et elle doit rester dans les 4 gardées
        const autres = reps.filter((r) => r !== bonne).slice(0, 3);
        return { ...q, reponses: reps.filter((r) => r === bonne || autres.includes(r)).map((r) => ({ texte: r.texte, correcte: r === bonne })) };
      }
      // pas de propositions mais une réponse à taper : c'est en fait une question « texte »
      const libres = acc.length ? acc : reps.length === 1 && bonne ? [bonne.texte] : [];
      return libres.length ? { ...q, type: 'texte', reponses: undefined, acceptees: libres } : null;
    }
    case 'sondage':
      return reps.length >= 2 ? { ...q, reponses: reps.slice(0, 4).map((r) => ({ texte: r.texte, correcte: false })) } : null;
    case 'vraifaux': {
      const bonne = reps.find((r) => r.correcte);
      if (!bonne) return null;
      const vrai = /^(vrai|true|oui)/i.test(bonne.texte);
      return { ...q, reponses: [{ texte: 'Vrai', correcte: vrai }, { texte: 'Faux', correcte: !vrai }] };
    }
    case 'texte': {
      const a = acc.length ? acc : reps.filter((r) => r.correcte).map((r) => r.texte);
      return a.length ? { ...q, reponses: undefined, acceptees: a } : null;
    }
    case 'puzzle':
      return liste(q.elements).filter((e) => String(e ?? '').trim()).length >= 3 ? q : null;
    default:
      return q;
  }
}

/** réparation complète d'une question brute de l'IA (null = inutilisable) */
export const reparerQuestion = (q: any) => reparerReponses(reparerCurseur(q));

/** l'IA met presque toujours la bonne réponse en premier (donc en rouge) : on mélange les propositions */
export function melangerPropositions<Q extends { type?: string; reponses?: { texte: string; correcte: boolean }[] }>(q: Q, hasard = Math.random): Q {
  if (q.type !== 'quiz' || !q.reponses || q.reponses.length < 2) return q;
  const r = [...q.reponses];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return { ...q, reponses: r };
}

const nettoyer = (qs: any[], temps: number, defaut: Difficulte) =>
  normaliserQuiz({ titre: 'IA', questions: qs.map((q: any) => reparerQuestion(q)).filter(Boolean).map((q: any) => melangerPropositions(q)).map((q: any) => ({ ...q, temps, points: q?.type === 'sondage' ? 'aucun' : 'standard', difficulte: DIFFICULTES.includes(q?.difficulte) ? q.difficulte : defaut })) })
    .questions.filter((q) => q.texte.trim());

const resume = (q: Question) => {
  const rep = q.reponses?.map((r) => (r.correcte ? `[${r.texte}]` : r.texte)).join(' / ')
    || (q.acceptees ? `[${q.acceptees.join(' | ')}]` : '')
    || (q.curseur ? `[${q.curseur.bonne} ${q.curseur.unite}] entre ${q.curseur.min} et ${q.curseur.max}` : '')
    || (q.elements ? q.elements.join(' > ') : '');
  return `${q.texte} → ${rep}`;
};

const SCHEMA_VERIF = {
  type: 'OBJECT',
  properties: { questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { ...PROPRIETES_QUESTION, statut: { type: 'STRING', enum: ['ok', 'corrigee', 'douteuse'] }, remarque: { type: 'STRING' } }, required: ['type', 'texte', 'difficulte', 'reponses', 'statut'] } } },
  required: ['questions']
};
const CHAMPS_CONTENU = ['reponses', 'acceptees', 'curseur', 'elements'] as const;

/** contenu corrigé par l'IA, réglages de la question d'origine gardés (id, média, temps, points, musique…) */
function fusionner(orig: Question, c: Question): Question {
  // difficulté : corrigée seulement si la question en avait une (sinon l'IA en inventerait une)
  const n: any = { ...orig, type: c.type, texte: c.texte, difficulte: orig.difficulte ? c.difficulte ?? orig.difficulte : undefined };
  if (!n.difficulte) delete n.difficulte;
  for (const k of CHAMPS_CONTENU) { if (c[k] !== undefined) n[k] = c[k]; else delete n[k]; }
  if (n.type !== 'quiz') delete n.multiple;
  return n;
}
const contenu = (q: Question) => JSON.stringify([q.type, q.texte, q.difficulte, ...CHAMPS_CONTENU.map((k) => q[k])]);

/**
 * Vérifie un lot de questions (30 au plus) : faits, bonne réponse unique, orthographe, niveau, doublons.
 * Renvoie les questions (corrigées ou d'origine, mêmes id) et le statut de chacune.
 */
async function verifierLot(g: GestionIA, lot: Question[], contexte: string, eviter?: string): Promise<{ questions: Question[]; verifs: VerifIA[]; instance: InstanceIA }> {
  const texte = [
    `Tu es le vérificateur d'un quiz en français (${contexte}). Voici les questions (JSON).`,
    `Vérifie CHACUNE : faits exacts, une seule bonne réponse (sauf sondage), mauvaises réponses vraiment fausses, niveau de difficulté juste, orthographe, question compréhensible sans ambiguïté.`,
    `Renvoie TOUTES les questions dans le MÊME ordre et le même format. statut : "ok" (rien à changer), "corrigee" (tu as corrigé, explique en une phrase dans remarque), "douteuse" (tu n'es pas sûr des faits : explique dans remarque).`,
    `Règles des types :`, ...REGLES_TYPES,
    JSON.stringify(lot.map(({ id, media, temps, points, musique, son, chronoApresVideo, description, ...q }) => q))
  ].join('\n');
  const v = await appelGemini(g, 'verification', texte, SCHEMA_VERIF, 0.2, eviter);
  const brut: any[] = Array.isArray(v.donnees?.questions) ? v.donnees.questions : [];
  if (brut.length !== lot.length) throw new Error('reponseIllisible');
  const questions = brut.map((b, i) => {
    // une question abîmée par la vérification (curseur, propositions disparues…) : on garde la version d'origine
    const r = reparerQuestion(b);
    if (!r) return lot[i];
    const n = normaliserQuiz({ titre: 'v', questions: [{ ...r, temps: lot[i].temps, points: lot[i].points }] }).questions[0];
    return n.texte.trim() ? fusionner(lot[i], n) : lot[i];
  });
  const verifs = brut.map((x, i): VerifIA => ({
    id: lot[i].id,
    statut: ['ok', 'corrigee', 'douteuse'].includes(x?.statut) ? x.statut : 'ok',
    remarque: typeof x?.remarque === 'string' ? x.remarque.slice(0, 300) : ''
  }));
  return { questions, verifs, instance: v.instance };
}

export interface ResultatVerifQuiz {
  id: string;
  statut: 'ok' | 'corrigee' | 'douteuse' | 'echec';
  remarque: string;
  /** version corrigée proposée (null = rien à changer) */
  correction: Question | null;
}

/** Vérifie toutes les questions d'un quiz existant, par lots de 20 ; rien n'est modifié ici, l'animateur choisit ensuite. */
export async function verifierQuiz(g: GestionIA, quiz: Quiz): Promise<{ resultats: ResultatVerifQuiz[]; instances: string[] }> {
  const aVerifier = quiz.questions.filter((q) => q.texte.trim() && q.type !== 'diapo' && q.type !== 'nuage' && q.type !== 'blindtest');
  const contexte = `titre : ${quiz.titre}${quiz.description ? `, description : ${quiz.description.slice(0, 300)}` : ''}`;
  const resultats: ResultatVerifQuiz[] = [];
  const instances = new Set<string>();
  let erreur: unknown = null;
  for (let i = 0; i < aVerifier.length; i += 20) {
    const lot = aVerifier.slice(i, i + 20);
    try {
      const v = await verifierLot(g, lot, contexte);
      instances.add(v.instance.nom);
      lot.forEach((q, k) => {
        const c = v.questions[k], s = v.verifs[k];
        const change = contenu(c) !== contenu(q);
        resultats.push({ id: q.id, statut: s.statut === 'douteuse' ? 'douteuse' : change ? 'corrigee' : 'ok', remarque: s.remarque, correction: change ? c : null });
      });
    } catch (e) {
      erreur = e;
      for (const q of lot) resultats.push({ id: q.id, statut: 'echec', remarque: '', correction: null });
    }
  }
  if (erreur && !resultats.some((r) => r.statut !== 'echec')) throw erreur;
  return { resultats, instances: [...instances] };
}

/** Génère des questions en faisant travailler les instances chacune sur son rôle */
export async function genererQuestions(g: GestionIA, d: DemandeIA, medias?: OutilsMedias): Promise<{ questions: Question[]; verifs: VerifIA[]; etapes: EtapeIA[] }> {
  const r = repartitionDemande(d);
  const temps = d.temps || 20;
  const etapes: EtapeIA[] = [];
  const defaut: Difficulte = r.moyen ? 'moyen' : r.facile ? 'facile' : 'difficile';

  // 1) rédaction (indispensable : une erreur ici arrête tout)
  const red = await appelGemini(g, 'redaction', consigne(d, r), SCHEMA, 0.8);
  const brutes: any[] = Array.isArray(red.donnees?.questions) ? red.donnees.questions : [];
  let questions = nettoyer(brutes, temps, defaut);
  // questions sans propositions (ou sans bonne réponse) : on demande à l'IA de les compléter, une fois
  const aRefaire = brutes.filter((q) => q && String(q.texte ?? '').trim() && !reparerQuestion(q));
  if (aRefaire.length) {
    try {
      const texte = [
        `Ces questions de quiz (JSON) sont incomplètes : il manque les propositions de réponse, la bonne réponse ou les éléments.`,
        `Complète CHACUNE sans changer la question ni son type, et renvoie-les toutes.`,
        `Règles des types :`, ...REGLES_TYPES,
        JSON.stringify(aRefaire.map(({ type, texte, difficulte, reponses, acceptees, curseur, elements }) => ({ type, texte, difficulte, reponses, acceptees, curseur, elements })))
      ].join('\n');
      const c = await appelGemini(g, 'redaction', texte, SCHEMA, 0.3);
      questions = questions.concat(nettoyer(Array.isArray(c.donnees?.questions) ? c.donnees.questions : [], temps, defaut));
    } catch { /* on garde les questions complètes */ }
  }

  // doublons (entre elles ou avec le quiz) : retirés, puis remplacés une fois par de nouvelles questions
  const existantes = listeExistantes(d).map((texte) => ({ texte }));
  const sansDoublons = (l: Question[]) => { const dbl = trouverDoublons(l, existantes); return { gardees: l.filter((_, i) => !dbl.has(i)), retirees: l.filter((_, i) => dbl.has(i)) }; };
  let doublons = 0;
  {
    const x = sansDoublons(questions);
    doublons = x.retirees.length;
    questions = x.gardees;
    if (x.retirees.length) {
      try {
        const rr: RepartitionNiveaux = { facile: 0, moyen: 0, difficile: 0 };
        for (const q of x.retirees) rr[q.difficulte || defaut]++;
        const texte = [consigne({ ...d, existantes: [] }, rr), consigneDejaPosees([...listeExistantes(d), ...questions.map((q) => q.texte)])].join('\n');
        const c = await appelGemini(g, 'redaction', texte, SCHEMA, 0.9);
        questions = sansDoublons(questions.concat(nettoyer(Array.isArray(c.donnees?.questions) ? c.donnees.questions : [], temps, defaut))).gardees;
      } catch { /* on garde les questions sans doublon */ }
    }
  }
  const ordre: Record<Difficulte, number> = { facile: 0, moyen: 1, difficile: 2 };
  questions.sort((a, b) => ordre[a.difficulte || 'moyen'] - ordre[b.difficulte || 'moyen']);
  const compte = DIFFICULTES.map((k) => questions.filter((q) => q.difficulte === k).length);
  etapes.push({ role: 'redaction', instance: red.instance.nom, ok: true, detail: `${questions.length} (${compte.join(' / ')})${doublons ? ` · ${doublons} doublon${doublons > 1 ? 's' : ''} remplacé${doublons > 1 ? 's' : ''}` : ''}` });
  let verifs: VerifIA[] = [];

  // les étapes suivantes sont facultatives : si l'une échoue, on garde ce qu'on a
  const etape = async (role: RoleIA, fn: () => Promise<{ instance: string; detail: string }>) => {
    try { const x = await fn(); etapes.push({ role, instance: x.instance, ok: true, detail: x.detail }); }
    catch (e: any) { etapes.push({ role, instance: null, ok: false, detail: e?.message || 'erreurIA' }); }
  };

  // 2) re-vérification par une autre instance si possible
  if (d.verifier !== false && questions.length) await etape('verification', async () => {
    const v = await verifierLot(g, questions, `thème : ${d.theme}${d.public ? `, public : ${d.public}` : ''}`, red.instance.id);
    questions = v.questions;
    verifs = v.verifs;
    // une correction peut créer un doublon : on le retire
    const apres = sansDoublons(questions);
    if (apres.retirees.length) { questions = apres.gardees; verifs = verifs.filter((x) => questions.some((q) => q.id === x.id)); }
    const nb = (s: string) => verifs.filter((x) => x.statut === s).length;
    return { instance: v.instance.nom, detail: `${nb('ok')} / ${nb('corrigee')} / ${nb('douteuse')}${apres.retirees.length ? ` · −${apres.retirees.length} doublon${apres.retirees.length > 1 ? 's' : ''}` : ''}` };
  });

  // 3) images : l'IA donne des mots de recherche, on prend la première photo trouvée sur Wikimedia Commons
  const chercherImages = async () => {
    const schema = { type: 'OBJECT', properties: { medias: { type: 'ARRAY', items: { type: 'OBJECT', properties: { numero: { type: 'INTEGER' }, recherche: { type: 'STRING' } }, required: ['numero', 'recherche'] } } }, required: ['medias'] };
    const texte = [
      `Pour chaque question de quiz ci-dessous, donne des mots de recherche EN ANGLAIS (2 à 4 mots) pour trouver une photo sur Wikimedia Commons qui illustre le sujet SANS donner la réponse. Laisse "recherche" vide si aucune image ne convient.`,
      ...questions.map((q, i) => `${i + 1}. ${resume(q)}`)
    ].join('\n');
    const x = await appelGemini(g, 'images', texte, schema, 0.3);
    const liste: { numero: number; recherche: string }[] = (Array.isArray(x.donnees?.medias) ? x.donnees.medias : [])
      .filter((m: any) => Number.isInteger(m?.numero) && m.numero >= 1 && m.numero <= questions.length && typeof m.recherche === 'string' && m.recherche.trim());
    let trouves = 0;
    if (medias) {
      for (let i = 0; i < liste.length; i += 4) {
        await Promise.all(liste.slice(i, i + 4).map(async (m) => {
          const t = await chercherCommons(m.recherche, 'image');
          const b = t && (await telecharger(t.url, 15e6));
          if (!t || !b) return;
          try { const src = await medias.image(b); questions[m.numero - 1] = { ...questions[m.numero - 1], media: { type: 'image', src } }; trouves++; } catch {}
        }));
      }
    }
    return { instance: x.instance.nom, detail: `${trouves} / ${liste.length}` };
  };

  // 4) sons : l'IA propose des recherches (de la plus précise à la plus large), KApOut récupère les fichiers,
  //    puis l'IA re-vérifie la liste et choisit le fichier qui correspond vraiment (ou aucun)
  const chercherSons = async () => {
    const schemaA = { type: 'OBJECT', properties: { sons: { type: 'ARRAY', items: { type: 'OBJECT', properties: { numero: { type: 'INTEGER' }, recherches: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['numero', 'recherches'] } } }, required: ['sons'] };
    const texteA = [
      `Pour chaque question de quiz ci-dessous, propose un SON (bruitage) en lien direct avec la question, à chercher sur Wikimedia Commons (cri d'animal, instrument, moteur, ambiance…).`,
      `"recherches" : 1 à 3 recherches EN ANGLAIS, de la plus précise à la plus large (ex. ["lion roar", "lion sound", "lion"]). Le son ne doit pas donner la réponse.`,
      `Ne mets rien (liste vide) quand aucun son n'a vraiment de sens : c'est souvent le cas, ne force pas.`,
      ...questions.map((q, i) => `${i + 1}. ${resume(q)}`)
    ].join('\n');
    const a = await appelGemini(g, 'sons', texteA, schemaA, 0.3);
    const demandes: { numero: number; recherches: string[] }[] = (Array.isArray(a.donnees?.sons) ? a.donnees.sons : [])
      .filter((m: any) => Number.isInteger(m?.numero) && m.numero >= 1 && m.numero <= questions.length && Array.isArray(m.recherches))
      .map((m: any) => ({ numero: m.numero, recherches: m.recherches.filter((r: unknown) => typeof r === 'string' && r.trim()).slice(0, 3) }))
      .filter((m: { recherches: string[] }) => m.recherches.length);
    if (!demandes.length) return { instance: a.instance.nom, detail: '0 / 0' };
    // candidats de chaque question (doublons retirés), au plus 8
    const candidats = new Map<number, TrouveCommons[]>();
    await Promise.all(demandes.map(async (m) => {
      const vus = new Set<string>(); const l: TrouveCommons[] = [];
      for (const r of m.recherches) {
        for (const c of await candidatsCommons(r, 'son', 6)) if (!vus.has(c.titre) && l.length < 8) { vus.add(c.titre); l.push(c); }
        if (l.length >= 4) break;
      }
      if (l.length) candidats.set(m.numero, l);
    }));
    if (!candidats.size) return { instance: a.instance.nom, detail: `0 / ${demandes.length}` };
    const schemaB = { type: 'OBJECT', properties: { choix: { type: 'ARRAY', items: { type: 'OBJECT', properties: { numero: { type: 'INTEGER' }, fichier: { type: 'INTEGER' } }, required: ['numero', 'fichier'] } } }, required: ['choix'] };
    const texteB = [
      `Vérification des bruitages trouvés sur Wikimedia Commons. Pour chaque question, choisis le numéro du fichier dont le TITRE montre qu'il s'agit vraiment du bon son (ex. un vrai rugissement de lion, pas une danse du lion ni une prononciation du mot). Réponds 0 si aucun ne convient vraiment. Le son ne doit pas donner la réponse.`,
      ...[...candidats.entries()].map(([n, l]) => `Question ${n}. ${resume(questions[n - 1])}\n${l.map((c, k) => `  ${k + 1}) ${c.titre.replace(/^File:/, '')}`).join('\n')}`)
    ].join('\n');
    const b = await appelGemini(g, 'sons', texteB, schemaB, 0.1, a.instance.id);
    let trouves = 0;
    if (medias) {
      await Promise.all((Array.isArray(b.donnees?.choix) ? b.donnees.choix : []).map(async (c: any) => {
        const l = candidats.get(c?.numero);
        const f = l && Number.isInteger(c?.fichier) && c.fichier >= 1 ? l[c.fichier - 1] : undefined;
        if (!f) return;
        const buf = await telecharger(f.url, 8e6);
        if (!buf) return;
        try { const src = await medias.son(buf, f.ext); questions[c.numero - 1] = { ...questions[c.numero - 1], son: src }; trouves++; } catch {}
      }));
    }
    const noms = a.instance.id === b.instance.id ? a.instance.nom : `${a.instance.nom} + ${b.instance.nom}`;
    return { instance: noms, detail: `${trouves} / ${demandes.length}` };
  };
  if (d.images && questions.length) await etape('images', chercherImages);
  if (d.sons && questions.length) await etape('sons', chercherSons);

  // 5) musiques
  if (d.musiques !== false && questions.length) await etape('musiques', async () => {
    const m = await choisirMusiques(g, normaliserQuiz({ titre: d.theme, description: d.public || '', questions }));
    const parId = new Map(m.questions.map((x) => [x.id, x.musique]));
    questions = questions.map((q) => (parId.has(q.id) ? { ...q, musique: parId.get(q.id) } : q));
    return { instance: m.instance, detail: String(parId.size) };
  });

  return { questions, verifs, etapes };
}

/** L'IA lit les fiches des musiques et choisit la bande originale du quiz et la musique de chaque question */
export async function choisirMusiques(g: GestionIA, quiz: Quiz): Promise<{ bandeOriginale: Playlist; questions: { id: string; musique: string }[]; raison: string; instance: string }> {
  const qs = quiz.questions.filter((q) => q.type !== 'diapo').slice(0, 120);
  if (!qs.length) return { bandeOriginale: 'melange', questions: [], raison: '', instance: '' };
  const schema = {
    type: 'OBJECT',
    properties: {
      bandeOriginale: { type: 'STRING', enum: PLAYLISTS },
      raison: { type: 'STRING' },
      questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, musique: { type: 'STRING', enum: IDS_MUSIQUE_QUESTION } }, required: ['id', 'musique'] } }
    },
    required: ['bandeOriginale', 'questions']
  };
  const texte = [
    `Tu es le directeur musical d'un quiz en temps réel (jeu télévisé). Choisis les musiques à partir des fiches ci-dessous.`,
    `Quiz : « ${quiz.titre} »${quiz.description ? ` — ${quiz.description}` : ''}. Mode : ${quiz.mode === 'plateau' ? 'jeu de plateau' : 'classique'}.`,
    `1) "bandeOriginale" : la playlist (funk, jazz, electro, rock, ou melange) qui va le mieux avec le thème et le public du quiz ; elle sert pour l'accueil, le plateau et le podium.`,
    `2) Pour CHAQUE question, "musique" : le morceau de question le plus adapté (thème, ton, difficulté, temps de réponse : temps courts = morceaux rapides et tendus ; questions longues ou de réflexion = moins de tension). Varie les morceaux d'une question à l'autre, en restant cohérent avec la bande originale quand c'est possible.`,
    `3) "raison" : une phrase en français qui explique ton choix.`,
    `Fiches des musiques :`, fichesPourIA(),
    `Questions (id | type | temps | difficulté | texte) :`,
    ...qs.map((q) => `${q.id} | ${q.type} | ${q.temps} s | ${q.difficulte || '-'} | ${q.texte.slice(0, 160)}`)
  ].join('\n');
  const { donnees: brut, instance } = await appelGemini(g, 'musiques', texte, schema, 0.4);
  const ids = new Set(qs.map((q) => q.id));
  return {
    bandeOriginale: PLAYLISTS.includes(brut?.bandeOriginale) ? brut.bandeOriginale : 'melange',
    questions: (Array.isArray(brut?.questions) ? brut.questions : []).filter((x: any) => ids.has(x?.id) && IDS_MUSIQUE_QUESTION.includes(x?.musique)).map((x: any) => ({ id: x.id, musique: x.musique })),
    raison: typeof brut?.raison === 'string' ? brut.raison.slice(0, 400) : '',
    instance: instance.nom
  };
}
