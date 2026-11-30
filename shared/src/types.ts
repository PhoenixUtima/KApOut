// KApOut — format des données (quiz, questions, plateau)
// Un quiz = un fichier Donnees/Quiz/<nom>.quiz.json (format "kapout/quiz/1").
import type { Playlist } from './musiques';

export const FORMAT_QUIZ = 'kapout/quiz/1';

export type TypeQuestion =
  | 'quiz'      // 2 à 4 réponses, une ou plusieurs bonnes
  | 'vraifaux'  // Vrai / Faux
  | 'texte'     // réponse à taper
  | 'curseur'   // valeur numérique
  | 'puzzle'    // remettre dans l'ordre
  | 'sondage'   // pas de points
  | 'nuage'     // nuage de mots
  | 'diapo'     // diapositive sans réponse
  | 'blindtest'; // extrait musical à reconnaître (QCM, réponse libre ou buzzer)

export const TYPES_QUESTION: TypeQuestion[] = ['quiz', 'vraifaux', 'texte', 'curseur', 'puzzle', 'sondage', 'nuage', 'diapo', 'blindtest'];

/* ---------------- blind test ---------------- */

export type ModeBlindTest = 'qcm' | 'libre' | 'buzzer';
export const MODES_BLINDTEST: ModeBlindTest[] = ['qcm', 'libre', 'buzzer'];
/** ce que les joueurs doivent trouver (réponse libre et buzzer) */
export type DevinerBlindTest = 'titre' | 'artiste' | 'les2';
export const DEVINER_BLINDTEST: DevinerBlindTest[] = ['titre', 'artiste', 'les2'];
/** extrait : vidéo YouTube ou fichier audio du PC (copié dans Donnees/Medias) */
export type SourceAudio = { type: 'youtube'; id: string } | { type: 'fichier'; src: string };
export const DUREES_EXTRAIT = [5, 10, 15, 20, 30, 45, 60] as const;

/** relance après un refus : unique = plus de buzz ; bourrin = rebuzz tout de suite ; cooldown = rebuzz après un délai */
export type RelanceBuzzer = 'unique' | 'bourrin' | 'cooldown';
export const RELANCES_BUZZER: RelanceBuzzer[] = ['unique', 'bourrin', 'cooldown'];

export interface ReglageBuzzer {
  /** l'extrait se met en pause quand un joueur a la main (et reprend si la file se vide) */
  pauseAudio: boolean;
  /** fixe : mêmes points pour tous ; degressif : moins de points selon le rang d'arrivée du buzz */
  bareme: 'fixe' | 'degressif';
  points: number;
  /** points retirés pour une mauvaise réponse (0 = aucune pénalité) ; compte à chaque refus */
  penalite: number;
  /** un joueur refusé peut-il rebuzzer sur la même carte ? (absent dans un ancien quiz = unique) */
  relance: RelanceBuzzer;
  /** cooldown : secondes d'attente avant de pouvoir rebuzzer */
  delaiRelance: number;
}

export interface ReglageBlindTest {
  source: SourceAudio | null;
  debut: number;               // secondes
  duree: number;               // secondes (DUREES_EXTRAIT)
  mode: ModeBlindTest;
  deviner: DevinerBlindTest;
  titre: string;
  artiste: string;
  variantesTitre: string[];
  variantesArtiste: string[];
  /** pochette montrée à la révélation (sinon la miniature YouTube) */
  pochette?: string | null;
  buzzer: ReglageBuzzer;
}

/** Réponse libre d'un joueur au blind test */
export interface ReponseBlindTest { titre?: string; artiste?: string }

export const TEMPS_POSSIBLES = [5, 10, 20, 30, 60, 90, 120, 240] as const;

export type Points = 'standard' | 'double' | 'aucun';

/** Image : chemin relatif "medias/xxx.webp" (fichier de Donnees/Medias) ou URL http(s). */
export interface MediaImage { type: 'image'; src: string }
/** Vidéo YouTube : identifiant + début/fin en secondes. */
export interface MediaYoutube { type: 'youtube'; id: string; debut?: number; fin?: number }
export type Media = MediaImage | MediaYoutube;

export interface Reponse { texte: string; correcte: boolean }

export interface ReglageCurseur {
  min: number; max: number; pas: number; unite: string;
  bonne: number; tolerance: number;
}

export interface Question {
  id: string;
  type: TypeQuestion;
  texte: string;              // question (ou titre pour une diapositive)
  description?: string;       // texte de la diapositive
  media?: Media | null;
  temps: number;              // secondes
  points: Points;
  /** vidéo YouTube : le chrono démarre après la vidéo (true) ou pendant (false) */
  chronoApresVideo?: boolean;
  reponses?: Reponse[];       // quiz, vraifaux, sondage
  multiple?: boolean;         // quiz : réponses multiples
  acceptees?: string[];       // texte
  curseur?: ReglageCurseur;   // curseur
  elements?: string[];        // puzzle : dans le BON ordre (3 ou 4)
  /** plateau : une case « difficile » sans question attachée pioche d'abord parmi les questions difficiles */
  difficulte?: Difficulte;
  /** musique de la question (id du catalogue MUSIQUES) ; absente = la playlist de la partie */
  musique?: string;
  /** bruitage lié à la question (medias/xxx.ogg…), joué sur l'écran au début de la question */
  son?: string;
  /** blind test : extrait, mode de réponse, bonne réponse (le mode QCM utilise `reponses`) */
  blindtest?: ReglageBlindTest;
}

/* ---------------- mode jeu de plateau ---------------- */

/**
 * question = case « joueur par joueur » (seul le pion dont c'est le tour répond) · cible = bonus / malus que le joueur
 * applique à un pion de son choix · vs = duel contre un autre pion · tousRapide = tout le monde répond, seul le plus
 * rapide à bien répondre gagne · tousBonnes = tout le monde répond, toutes les bonnes réponses gagnent les points (pas d'avance)
 * · blindtest = blind test du niveau de la case (les autres cases n'en tirent jamais) ; qui répond : `qui` (pion actif par défaut)
 * · aleatoire = case question CACHÉE (en partie elle a l'air d'une case question et pose sa question) : en plus, le pion qui tombe
 *   dessus ira, à son prochain jet de dé, sur une case question au hasard à portée du dé ; puis elle change de place en secret
 *   (l'éditeur fixe son emplacement de départ)
 * (une version plus ancienne lit les types inconnus comme des cases question)
 */
export type TypeCase = 'depart' | 'question' | 'bonus' | 'malus' | 'vide' | 'arrivee' | 'cible' | 'vs' | 'tousRapide' | 'tousBonnes' | 'blindtest' | 'aleatoire';
export const TYPES_CASE: TypeCase[] = ['depart', 'question', 'blindtest', 'bonus', 'malus', 'cible', 'aleatoire', 'vs', 'tousRapide', 'tousBonnes', 'vide', 'arrivee'];
/** cases qui posent une question (elles ont une difficulté) */
export const CASES_QUESTION: TypeCase[] = ['question', 'vs', 'tousRapide', 'tousBonnes', 'blindtest', 'aleatoire'];
export const estCaseQuestion = (t: TypeCase | undefined) => !!t && CASES_QUESTION.includes(t);
/** case blind test : seul le pion actif répond (perso), ou tout le monde (le plus rapide gagne / chaque bonne réponse marque) */
export type QuiRepondCase = 'actif' | 'tousRapide' | 'tousBonnes';
export const QUI_REPOND_CASE: QuiRepondCase[] = ['actif', 'tousRapide', 'tousBonnes'];
export type Difficulte = 'facile' | 'moyen' | 'difficile';
export const DIFFICULTES: Difficulte[] = ['facile', 'moyen', 'difficile'];

export interface CasePlateau {
  type: TypeCase;
  /** question attachée (id) ; vide = question au hasard parmi celles pas encore posées */
  questionId?: string | null;
  /** bonus / malus / cible : nombre de cases à avancer (+) ou reculer (-) */
  effet?: number;
  libelle?: string;
  /** case qui pose une question : difficulté (multiplie les points, fait avancer plus ou moins) — « moyen » par défaut */
  difficulte?: Difficulte;
  /** case blind test : qui répond (absent = le pion actif) */
  qui?: QuiRepondCase;
}

export interface Equipe { id: string; nom: string; couleur: string }

/** formes de pion au choix des joueurs (dans le salon d'attente) */
export const FORMES_PION = ['classique', 'cheval', 'voiture', 'meeple', 'd20', 'dragon', 'fusee', 'couronne'] as const;
export type FormePion = typeof FORMES_PION[number];
export const estFormePion = (x: unknown): x is FormePion => (FORMES_PION as readonly unknown[]).includes(x);

/**
 * objectif « points » : plateau en circuit (pas d'arrivée), façon anneau + traverses. Les cases sont posées sur une grille
 * largeur × hauteur ; on avance en suivant les flèches (suivantes) et, à un embranchement, le joueur choisit sa case.
 * Les cases de l'anneau viennent d'abord (0 = départ, sens des aiguilles d'une montre), puis celles des traverses.
 */
export interface CircuitPlateau {
  largeur: number;
  hauteur: number;
  positions: { x: number; y: number }[];
  /** cases où l'on peut aller depuis la case i (plusieurs = embranchement) */
  suivantes: number[][];
}

export interface ReglagePlateau {
  colonnes: number;            // largeur de la grille (le chemin serpente)
  /** objectif « points » : tracé du circuit (ignoré par les autres objectifs) */
  circuit?: CircuitPlateau | null;
  cases: CasePlateau[];        // la taille du plateau = cases.length
  equipes: { actif: boolean; liste: Equipe[] };
  de: { actif: boolean; faces: number };
  /** case VS : l'adversaire est choisi par le joueur (sur son téléphone) ou tiré au hasard */
  vsAdversaire: 'choix' | 'hasard';
  /** objectif « tours » (et circuit) : les cases (hors départ / arrivée) changent de place chaque fois qu'un pion est le premier à boucler un tour */
  melangerCases: boolean;
  /** condition de victoire */
  objectif: ObjectifPlateau;
  /** récompense d'une bonne réponse selon la difficulté de la case */
  recompenses: Record<Difficulte, { points: number; cases: number }>;
  /** règles de base automatiques : jet de dé → le pion avance → question / bonus / malus selon la case → joueur suivant */
  auto: boolean;
}

/**
 * arrivee : le premier sur la dernière case gagne · points : le premier à N points (plateau en circuit, sans arrivée) ·
 * tours : le plateau est une boucle (après la dernière case on repart du départ) ; quand un pion a fait N tours,
 * le meilleur score gagne
 */
export interface ObjectifPlateau {
  type: 'arrivee' | 'points' | 'tours';
  points: number;
  tours: number;
  /** il faut tomber pile sur l'arrivée (sinon le pion recule du surplus) */
  arriveeExacte: boolean;
}

export type ModeJeu = 'classique' | 'plateau';

export interface Quiz {
  format: typeof FORMAT_QUIZ;
  id: string;
  titre: string;
  description: string;
  couverture?: string | null;  // image (même règle que MediaImage.src)
  mode: ModeJeu;
  questions: Question[];
  plateau?: ReglagePlateau;
  /** bande originale proposée au lancement de la partie */
  bandeOriginale?: Playlist;
  cree: number;
  modifie: number;
}

/** Résumé pour la liste du tableau de bord */
export interface QuizResume {
  id: string; fichier: string; titre: string; description: string;
  couverture?: string | null; mode: ModeJeu; nbQuestions: number; modifie: number;
}

/* ---------------- rapports ---------------- */

export interface RapportReponse {
  joueur: string; reponse: unknown; correcte: boolean | null; points: number; tempsMs: number | null;
}
export interface RapportQuestion {
  index: number; type: TypeQuestion; texte: string; pointsMode: Points;
  nbReponses: number; nbCorrectes: number; tauxReussite: number | null;
  reponses: RapportReponse[];
}
export interface RapportJoueur {
  pseudo: string; equipe?: string; score: number; rang: number; bonnes: number; repondues: number;
}
export interface Rapport {
  format: 'kapout/rapport/1';
  quizId: string; quizTitre: string; mode: ModeJeu;
  debut: number; fin: number; pin: string;
  joueurs: RapportJoueur[];
  questions: RapportQuestion[];
  equipes?: { nom: string; score: number; position?: number }[];
}
export interface RapportResume {
  fichier: string; quizTitre: string; debut: number; nbJoueurs: number; nbQuestions: number; mode: ModeJeu;
}
