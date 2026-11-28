// KApOut — génération de questions avec Google Gemini (offre gratuite, clé personnelle dans Paramètres).
// Seule fonction de l'appli qui a besoin d'Internet (avec YouTube). La clé reste sur ce PC.
import { type Question, type TypeQuestion, type Quiz, type Playlist, normaliserQuiz, MUSIQUES, PLAYLISTS, fichesPourIA } from '@kapout/shared';

export interface DemandeIA {
  theme: string;
  nombre: number;
  difficulte: 'facile' | 'moyen' | 'difficile';
  types: TypeQuestion[];
  public?: string;      // ex. « enfants de 10 ans »
  temps?: number;
}

// essayés dans l'ordre si le modèle choisi n'existe pas ou est surchargé (Google retire régulièrement les anciens)
const MODELES_SECOURS = ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-pro-latest'];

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
          elements: { type: 'ARRAY', items: { type: 'STRING' } },
          musique: { type: 'STRING', enum: MUSIQUES.filter((m) => m.ambiances.includes('question')).map((m) => m.id) }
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
    `- Question claire, max 120 caractères. Faits exacts et vérifiables uniquement.`,
    `- "musique" : choisis pour chaque question le morceau qui lui va le mieux (thème, public, difficulté, temps de réponse), parmi :`,
    fichesPourIA('question')
  ].join('\n');
}

/** un nom de modèle Gemini plausible (« gemini-… ») ; sinon on prend les modèles par défaut */
const modeleValide = (m?: string) => (m && /^gemini[\w.-]*$/i.test(m.trim()) ? m.trim() : undefined);

/** appel Gemini avec réponse JSON imposée ; essaie les modèles de secours si le modèle n'existe pas */
async function appelGemini(cle: string, modele: string | undefined, texte: string, schema: object, temperature: number): Promise<any> {
  if (!cle) throw new Error('cleManquante');
  const corps = {
    contents: [{ role: 'user', parts: [{ text: texte }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature }
  };
  const modeles = [modeleValide(modele), ...MODELES_SECOURS].filter((m, i, t): m is string => !!m && t.indexOf(m) === i);
  let derniere = 'erreurIA';
  for (const m of modeles) {
    let r: Response;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cle },
        body: JSON.stringify(corps),
        signal: AbortSignal.timeout(40000)
      });
    } catch (e: any) {
      // trop lent (modèle surchargé) : on essaie le suivant ; pas de réseau du tout : hors ligne
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') { derniere = 'quota'; continue; }
      throw new Error('horsLigne');
    }
    if (r.status === 404) { derniere = 'modeleIntrouvable'; continue; }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      const t = await r.text();
      throw new Error(/API_KEY|key/i.test(t) ? 'cleInvalide' : 'erreurIA');
    }
    if (r.status === 429) throw new Error('quota');
    if (!r.ok) { derniere = r.status === 503 ? 'quota' : 'erreurIA'; continue; }  // 503 = surchargé : modèle suivant
    const j: any = await r.json();
    const texteRep = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
    try { return JSON.parse(texteRep); } catch { throw new Error('reponseIllisible'); }
  }
  throw new Error(derniere);
}

export async function genererQuestions(cle: string, d: DemandeIA, modele?: string): Promise<Question[]> {
  const nombre = Math.max(1, Math.min(30, Math.round(d.nombre || 5)));
  const brut = await appelGemini(cle, modele, consigne({ ...d, nombre }), SCHEMA, 0.8);
  const qs = Array.isArray(brut?.questions) ? brut.questions : [];
  const temps = d.temps || 20;
  // on repasse par la normalisation des quiz : tout ce qui sort de l'IA est nettoyé comme un fichier importé
  const quiz = normaliserQuiz({ titre: 'IA', questions: qs.map((q: any) => ({ ...q, temps, points: q.type === 'sondage' ? 'aucun' : 'standard', difficulte: d.difficulte })) });
  return quiz.questions.filter((q) => q.texte.trim());
}

/** L'IA lit les fiches des musiques et choisit la bande originale du quiz et la musique de chaque question */
export async function choisirMusiques(cle: string, quiz: Quiz, modele?: string): Promise<{ bandeOriginale: Playlist; questions: { id: string; musique: string }[]; raison: string }> {
  const qs = quiz.questions.filter((q) => q.type !== 'diapo').slice(0, 120);
  if (!qs.length) return { bandeOriginale: 'melange', questions: [], raison: '' };
  const idsQuestion = MUSIQUES.filter((m) => m.ambiances.includes('question')).map((m) => m.id);
  const schema = {
    type: 'OBJECT',
    properties: {
      bandeOriginale: { type: 'STRING', enum: PLAYLISTS },
      raison: { type: 'STRING' },
      questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, musique: { type: 'STRING', enum: idsQuestion } }, required: ['id', 'musique'] } }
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
  const brut = await appelGemini(cle, modele, texte, schema, 0.4);
  const ids = new Set(qs.map((q) => q.id));
  return {
    bandeOriginale: PLAYLISTS.includes(brut?.bandeOriginale) ? brut.bandeOriginale : 'melange',
    questions: (Array.isArray(brut?.questions) ? brut.questions : []).filter((x: any) => ids.has(x?.id) && idsQuestion.includes(x?.musique)).map((x: any) => ({ id: x.id, musique: x.musique })),
    raison: typeof brut?.raison === 'string' ? brut.raison.slice(0, 400) : ''
  };
}
