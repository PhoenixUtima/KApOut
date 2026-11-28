// KApOut — génération de questions avec Google Gemini (offre gratuite, clé personnelle dans Paramètres).
// Seule fonction de l'appli qui a besoin d'Internet (avec YouTube). La clé reste sur ce PC.
import { type Question, type TypeQuestion, normaliserQuiz } from '@kapout/shared';

export interface DemandeIA {
  theme: string;
  nombre: number;
  difficulte: 'facile' | 'moyen' | 'difficile';
  types: TypeQuestion[];
  public?: string;      // ex. « enfants de 10 ans »
  temps?: number;
}

const MODELES_SECOURS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['quiz', 'vraifaux', 'texte', 'curseur', 'puzzle', 'sondage'] },
          texte: { type: 'STRING' },
          reponses: { type: 'ARRAY', items: { type: 'OBJECT', properties: { texte: { type: 'STRING' }, correcte: { type: 'BOOLEAN' } }, required: ['texte', 'correcte'] } },
          acceptees: { type: 'ARRAY', items: { type: 'STRING' } },
          curseur: {
            type: 'OBJECT',
            properties: { min: { type: 'NUMBER' }, max: { type: 'NUMBER' }, pas: { type: 'NUMBER' }, unite: { type: 'STRING' }, bonne: { type: 'NUMBER' }, tolerance: { type: 'NUMBER' } }
          },
          elements: { type: 'ARRAY', items: { type: 'STRING' } }
        },
        required: ['type', 'texte']
      }
    }
  },
  required: ['questions']
};

function consigne(d: DemandeIA) {
  const types = (d.types.length ? d.types : ['quiz']).join(', ');
  return [
    `Tu écris des questions pour un quiz en temps réel (style jeu télévisé), en français.`,
    `Thème : ${d.theme}.`,
    `Nombre de questions : ${d.nombre}. Difficulté : ${d.difficulte}.${d.public ? ` Public : ${d.public}.` : ''}`,
    `Types autorisés (varie-les) : ${types}.`,
    `Règles :`,
    `- "quiz" : exactement 4 réponses courtes (max 60 caractères), une seule correcte (correcte=true), les autres plausibles.`,
    `- "vraifaux" : reponses = [{"texte":"Vrai","correcte":...},{"texte":"Faux","correcte":...}].`,
    `- "texte" : réponse courte d'un ou deux mots ; acceptees = les orthographes acceptables.`,
    `- "curseur" : réponse numérique ; min, max, pas, unite, bonne, tolerance (0 si valeur exacte).`,
    `- "puzzle" : elements = 4 éléments courts dans le BON ordre (chronologique, taille…), et la question dit selon quel ordre.`,
    `- "sondage" : 2 à 4 réponses, toutes correcte=false.`,
    `- Question claire, max 120 caractères. Faits exacts et vérifiables uniquement.`
  ].join('\n');
}

export async function genererQuestions(cle: string, d: DemandeIA, modele?: string): Promise<Question[]> {
  if (!cle) throw new Error('cleManquante');
  const nombre = Math.max(1, Math.min(30, Math.round(d.nombre || 5)));
  const corps = {
    contents: [{ role: 'user', parts: [{ text: consigne({ ...d, nombre }) }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.8 }
  };
  const modeles = [modele, ...MODELES_SECOURS].filter((m, i, t): m is string => !!m && t.indexOf(m) === i);
  let derniere = 'erreurIA';
  for (const m of modeles) {
    let r: Response;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cle },
        body: JSON.stringify(corps),
        signal: AbortSignal.timeout(60000)
      });
    } catch { throw new Error('horsLigne'); }
    if (r.status === 404) { derniere = 'modeleIntrouvable'; continue; }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      const t = await r.text();
      throw new Error(/API_KEY|key/i.test(t) ? 'cleInvalide' : 'erreurIA');
    }
    if (r.status === 429) throw new Error('quota');
    if (!r.ok) { derniere = 'erreurIA'; continue; }
    const j: any = await r.json();
    const texte = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
    let brut: any;
    try { brut = JSON.parse(texte); } catch { throw new Error('reponseIllisible'); }
    const qs = Array.isArray(brut?.questions) ? brut.questions : [];
    const temps = d.temps || 20;
    // on repasse par la normalisation des quiz : tout ce qui sort de l'IA est nettoyé comme un fichier importé
    const quiz = normaliserQuiz({ titre: 'IA', questions: qs.map((q: any) => ({ ...q, temps, points: q.type === 'sondage' ? 'aucun' : 'standard', difficulte: d.difficulte })) });
    return quiz.questions.filter((q) => q.texte.trim());
  }
  throw new Error(derniere);
}
