// KApOut — événements Socket.IO (liste typée, partagée entre serveur et interfaces).
// Principe : le serveur fait autorité. Il envoie à chacun une « vue » complète de ce qu'il doit afficher
// (événement `etat`), recalculée à chaque changement. Une reconnexion = on renvoie la vue, rien d'autre.
import type { Media, ModeJeu, Points, TypeQuestion, TypeCase, Equipe, Difficulte, ObjectifPlateau, FormePion, CircuitPlateau, SourceAudio, ModeBlindTest, DevinerBlindTest } from './types';
import type { Playlist } from './musiques';
import type { ReponseJoueur } from './regles';

export type Phase =
  | 'lobby'       // salle d'attente (PIN + QR code)
  | 'plateau'     // jeu de plateau : le modérateur déplace les pions
  | 'annonce'     // la question seule (~5 s)
  | 'video'       // la vidéo passe, le chrono démarrera après
  | 'reponses'    // chrono en cours, les joueurs répondent
  | 'resultats'   // répartition des réponses + bonne réponse
  | 'classement'  // top 5
  | 'podium'      // fin : 3e, 2e, 1er
  | 'fin';        // partie terminée (rapport enregistré)

/** Question telle que l'écran projeté la montre (sans les bonnes réponses tant que ce n'est pas fini). */
export interface QuestionPublique {
  index: number; total: number;
  type: TypeQuestion; texte: string; description?: string; media?: Media | null;
  temps: number; points: Points; chronoApresVideo: boolean;
  /** musique choisie pour cette question (id du catalogue), sinon la playlist de la partie */
  musique?: string;
  /** bruitage de la question (joué par l'écran animateur) */
  son?: string;
  reponses?: string[];           // quiz, vraifaux, sondage
  multiple?: boolean;
  curseur?: { min: number; max: number; pas: number; unite: string };
  elements?: { texte: string; i: number }[]; // puzzle : ordre mélangé (i = indice d'origine)
  nbAttendu?: number;            // nombre de réponses attendues (bonnes réponses multiples)
  /** blind test : de quoi jouer l'extrait (le titre et l'artiste ne sont révélés qu'aux résultats) */
  blindtest?: { source: SourceAudio; debut: number; duree: number; mode: ModeBlindTest; deviner: DevinerBlindTest };
}

/** Ce qu'on révèle aux résultats */
export interface Correction {
  bonnes?: number[];             // indices corrects (quiz / vraifaux)
  acceptees?: string[];          // texte
  bonne?: number; tolerance?: number; // curseur
  ordre?: string[];              // puzzle (bon ordre)
  /** blind test : la révélation */
  blindtest?: { titre: string; artiste: string; pochette?: string | null };
}

export interface Statistiques {
  nbReponses: number; nbCorrectes: number;
  repartition?: number[];                       // par réponse (quiz, vraifaux, sondage)
  textes?: { texte: string; n: number; correcte: boolean }[]; // texte, nuage (regroupés)
  valeurs?: { v: number; n: number }[];         // curseur
  puzzleOk?: number;
}

export interface LigneClassement {
  id: string; nom: string; score: number; rang: number; couleur?: string;
  ancienRang?: number; gain?: number; serie?: number;
}

/** blind test en mode buzzer : un buzz dans la file (ordre décidé par l'heure de réception du serveur) */
export interface LigneBuzz { id: string; pseudo: string; rang: number; delaiMs: number }

export interface EtatBlindTestHote {
  /** incrémenté par « Rejouer l'extrait » : l'écran relance l'extrait au début */
  lecture: number;
  /** buzzer : file d'attente (le premier a la main), joueurs refusés, réponse validée */
  file: LigneBuzz[];
  refuses: LigneBuzz[];
  gagnant: { pseudo: string; titre: boolean | null; artiste: boolean | null; points: number } | null;
  /** un joueur a la main : chrono arrêté, extrait en pause si réglé ainsi */
  main: boolean;
  /** temps restant au chrono arrêté (ms) pendant qu'un joueur a la main */
  restant: number | null;
  pauseAudio: boolean;
  /** la bonne réponse, pour que l'animateur juge à l'oral (montrée seulement sur sa fenêtre, à la demande) */
  attendu?: { titre: string; artiste: string };
}

export interface JoueurLobby { id: string; pseudo: string; connecte: boolean; equipe?: string | null; a_repondu?: boolean }

export interface PionPlateau {
  id: string; nom: string; couleur: string; position: number; score: number; membres?: number;
  forme: FormePion;
  /** tours de plateau terminés (objectif « tours ») */
  tours: number;
  /** dernier déplacement, case par case (sans la case de départ), pour l'animation */
  trajet: { id: number; cases: number[] } | null;
  /** tombé sur une case « aléatoire » : au prochain jet de dé, il ira sur une case question au hasard à portée du dé */
  aleatoire?: boolean;
}
export type CaseVue = { type: TypeCase; effet?: number; libelle?: string; aQuestion: boolean; difficulte?: Difficulte };

/** qui répond à la question en cours (selon la case) */
export type ModeQuestionPlateau = 'actif' | 'vs' | 'tousRapide' | 'tousBonnes';
/**
 * choix en attente : pion visé par un bonus / malus (cible), adversaire d'un duel (vs), ou case où aller quand le chemin
 * se sépare (chemin : circuit de l'objectif « points » ; effet = nombre de cases, destinations = cases possibles).
 * pion = celui qui choisit (pour un chemin : le pion qui se déplace).
 */
export interface ChoixPlateau {
  type: 'cible' | 'vs' | 'chemin'; pion: string; effet?: number; cibles: string[]; destinations?: number[]; fin: number | null;
  /** chemin après un jet de dé : n'importe quelle case à « effet » cases ou moins (le pion prend le chemin le plus court) */
  jusqua?: boolean;
}
/** conséquences d'une question sur le plateau (appliquées par les règles automatiques, sinon par l'animateur) */
export interface ResultatPlateau {
  pion: string; correcte: boolean | null; difficulte: Difficulte; cases: number;
  mode: ModeQuestionPlateau;
  /** duel / plus rapide : le pion gagnant (null = personne) */
  gagnant?: string | null;
  /** duel : le perdant, ce qu'il recule et les points qu'il perd */
  perdant?: string | null; recul?: number; perte?: number;
  /** déplacements à faire, dans l'ordre */
  mouvements: { pion: string; cases: number }[];
}

export interface EtatPlateau {
  colonnes: number;
  /** objectif « points » : tracé du circuit (sinon chemin en serpentin) */
  circuit: CircuitPlateau | null;
  cases: CaseVue[];
  pions: PionPlateau[];
  actif: string | null;          // pion dont c'est le tour
  de: { actif: boolean; faces: number; valeur: number | null; lancement: number; manuel: boolean };
  equipes: boolean;
  /** résultat de la dernière question : difficulté jouée et déplacements (à appliquer par l'animateur sans règles automatiques) */
  dernierResultat?: ResultatPlateau | null;
  /** choix en attente (cible / adversaire) */
  choix: ChoixPlateau | null;
  /** question en cours : qui répond, et l'adversaire du duel */
  modeQuestion: ModeQuestionPlateau | null;
  adversaire: string | null;
  vsAdversaire: 'choix' | 'hasard';
  /** les cases viennent de changer de place (objectif « tours ») : id pour l'animation, tour atteint */
  melange: { id: number; tour: number } | null;
  /** objectif « tours » : le premier pion fait son dernier tour */
  dernierTour: boolean;
  objectif: ObjectifPlateau;
  recompenses: Record<Difficulte, { points: number; cases: number }>;
  tour: number;                  // numéro du tour de table (commence à 1)
  /** objectif atteint : le gagnant (la partie peut continuer si l'animateur le souhaite) */
  gagnant: { id: string; nom: string; couleur: string } | null;
  /** difficulté de la question en cours (null hors question) */
  difficulteEnCours: Difficulte | null;
  /** règles automatiques activées */
  auto: boolean;
  /** dernier effet appliqué automatiquement (bonus, malus, récompense) — affiché en bandeau */
  evenement: { id: number; pion: string; type: 'bonus' | 'malus' | 'recompense' | 'de' | 'aleatoire'; cases: number } | null;
}

/** durées possibles de l'enchaînement automatique (secondes) */
export const DUREES_AUTO = [5, 8, 10, 15, 20, 30] as const;

export interface OptionsPartie {
  questionsAleatoires: boolean;
  /** quiz / sondage : ordre (donc couleur) des réponses tiré au sort à chaque question posée */
  reponsesAleatoires: boolean;
  enchainementAuto: boolean;     // résultats / classement passent tout seuls après « dureeAuto » secondes
  dureeAuto: number;             // secondes (DUREES_AUTO)
  musique: boolean;
  playlist: Playlist;
}

/** Vue de l'animateur (fenêtre de l'appli et écran projeté) */
export interface VueHote {
  pin: string; quizId: string; titre: string; mode: ModeJeu;
  phase: Phase; pause: boolean;
  maintenant: number;            // horloge serveur (pour corriger le décalage)
  finPhase: number | null;       // fin du chrono (horloge serveur), null = pas de chrono / en pause
  dureePhase: number | null;     // ms
  restantPause?: number | null;
  joueurs: JoueurLobby[];
  nbConnectes: number;
  question?: QuestionPublique | null;
  nbReponses: number;
  correction?: Correction | null;
  stats?: Statistiques | null;
  classement?: LigneClassement[];  // top (5 en cours, tout pour le podium)
  classementEquipes?: LigneClassement[];
  plateau?: EtatPlateau | null;
  options: OptionsPartie;
  equipes?: Equipe[] | null;
  derniereQuestion: boolean;
  urlJoueur?: string;
  rapport?: string | null;       // fichier du rapport une fois la partie finie
  blindtest?: EtatBlindTestHote | null;
}

/** Vue d'un joueur (téléphone) : uniquement ce dont il a besoin. */
export interface VueJoueur {
  pin: string; pseudo: string; phase: Phase; pause: boolean;
  maintenant: number; finPhase: number | null;
  equipe?: { nom: string; couleur: string } | null;
  score: number; rang: number; nbJoueurs: number;
  question?: {
    index: number; total: number; type: TypeQuestion;
    nbChoix?: number; multiple?: boolean; nbAttendu?: number;
    curseur?: { min: number; max: number; pas: number; unite: string };
    elements?: { texte: string; i: number }[];
    peutRepondre: boolean;          // false = ce n'est pas son tour (plateau) / vidéo en cours
    pourQui?: string;               // plateau : nom du pion qui répond
    blindtest?: { mode: ModeBlindTest; deviner: DevinerBlindTest; tempsMs: number };
  } | null;
  /** blind test en mode buzzer : sa place dans la file (1 = il a la main), éliminé (refusé en relance « unique »),
   *  rate = nombre de refus quand il peut rebuzzer (bourrin / cooldown), attente = ms avant de pouvoir rebuzzer (cooldown), qui a la main */
  buzz?: { rang: number | null; refuse: boolean; rate?: number; attente?: number; peutBuzzer: boolean; main: string | null } | null;
  aRepondu: boolean;
  resultat?: {
    correcte: boolean | null; points: number; bonus: number; serie: number;
    repondu: boolean; ecartAvecSuivant?: number | null; rangSuivant?: number | null;
    /** blind test : ce qui était juste (titre / artiste ; null = pas demandé) */
    detail?: { titre: boolean | null; artiste: boolean | null } | null;
  } | null;
  plateau?: {
    position: number; nbCases: number; actif: boolean; nomActif?: string; gagnant?: string | null; difficulte?: Difficulte | null;
    /** de quoi dessiner le plateau sur le téléphone */
    colonnes: number; circuit: CircuitPlateau | null; cases: CaseVue[]; pions: PionPlateau[]; monPion: string | null; actifId: string | null;
    boucle: boolean; forme: FormePion; melange?: number; dernierTour?: boolean;
    /** choix en attente : moi = c'est à ce joueur de choisir */
    choix?: (ChoixPlateau & { moi: boolean; nomPion: string }) | null;
    /** dé (animé sur le plateau du téléphone aussi) ; peutLancer = bouton « Lancer le dé » pour ce joueur */
    de: { actif: boolean; faces: number; valeur: number | null; lancement: number; manuel: boolean };
    peutLancer: boolean;
    /** duel en cours : les deux pions */
    duel?: { a: string; b: string } | null;
  } | null;
  exclu?: boolean;
}

/** partie qui tourne sur le serveur (l'animateur peut en avoir plusieurs et passer de l'une à l'autre) */
export interface ResumePartie { pin: string; titre: string; mode: 'classique' | 'plateau'; phase: Phase; joueurs: number; debut: number }

export type Ack<T = {}> = (r: ({ ok: true } & T) | { ok: false; erreur: string }) => void;

export interface ServeurVersClient {
  'hote:etat': (v: VueHote) => void;
  'joueur:etat': (v: VueJoueur) => void;
  'joueur:exclu': () => void;
  'hote:joueurArrive': (p: { pseudo: string }) => void;
  'hote:de': (p: { valeur: number; faces: number }) => void;
  'partie:fermee': () => void;
  /** parties en cours (pas finies), envoyé à toutes les fenêtres de l'appli à chaque changement */
  'hote:parties': (l: ResumePartie[]) => void;
}

export interface CreerPartie { quizId: string; options?: Partial<OptionsPartie> }

export interface ClientVersServeur {
  /* joueur */
  'joueur:verifierPin': (pin: string, ack: Ack<{ equipes: Equipe[] | null; titre: string }>) => void;
  'joueur:rejoindre': (p: { pin: string; pseudo: string; equipe?: string | null }, ack: Ack<{ token: string }>) => void;
  'joueur:reprendre': (p: { pin: string; token: string }, ack: Ack) => void;
  'joueur:repondre': (p: { index: number; reponse: ReponseJoueur }, ack: Ack) => void;
  'joueur:quitter': () => void;
  'joueur:pion': (forme: FormePion) => void;
  /** case cible / VS : le joueur dont c'est le tour choisit un pion */
  'joueur:plateauCible': (pionId: string) => void;
  /** circuit : case choisie quand le chemin se sépare */
  'joueur:plateauChemin': (position: number) => void;
  'joueur:plateauDe': () => void;
  /** blind test, mode buzzer : un seul buzz par carte */
  'joueur:buzz': (p: { index: number }, ack: Ack<{ rang: number }>) => void;
  /* animateur (clé de l'appli obligatoire à la connexion) */
  'hote:creer': (p: CreerPartie, ack: Ack<{ pin: string }>) => void;
  'hote:suivre': (pin: string | null, ack: Ack<{ pin: string }>) => void;
  'hote:demarrer': () => void;
  'hote:suivant': () => void;
  'hote:passer': () => void;
  'hote:pause': (v: boolean) => void;
  'hote:exclure': (joueurId: string) => void;
  'hote:terminer': () => void;
  'hote:fermer': () => void;
  /** ferme une partie précise (même si cette fenêtre ne la suit pas) */
  'hote:fermerPartie': (pin: string) => void;
  'hote:videoFinie': (index: number) => void;
  'hote:options': (o: Partial<OptionsPartie>) => void;
  'hote:changerEquipe': (p: { joueurId: string; equipe: string }) => void;
  'hote:melangerEquipes': () => void;
  /* blind test */
  'hote:rejouerExtrait': () => void;
  /** le joueur qui a la main a bien répondu (validation partielle possible : titre seul / artiste seul) */
  'hote:buzzValider': (p: { titre: boolean; artiste: boolean }) => void;
  'hote:buzzRefuser': () => void;
  /* plateau */
  'hote:plateauActif': (pionId: string) => void;
  'hote:plateauTourSuivant': () => void;
  /** valeur = dé physique (remplace le jet) */
  'hote:plateauDe': (p?: { valeur?: number }) => void;
  /** double-clic sur une case : le pion y va case par case et les règles s'appliquent */
  'hote:plateauAller': (p: { pionId: string; position: number }) => void;
  'hote:plateauDeplacer': (p: { pionId: string; position: number }) => void;
  'hote:plateauQuestion': (p: { questionId?: string | null }) => void;
  /** l'animateur choisit à la place du joueur (cible / adversaire) */
  'hote:plateauCible': (pionId: string) => void;
  'hote:plateauChemin': (position: number) => void;
  /** circuit, sans règles automatiques : avancer (ou reculer) un pion de n cases en suivant les flèches */
  /** circuit : de = déplacement du dé (n'importe quelle case à « cases » ou moins) */
  'hote:plateauAvancer': (p: { pionId: string; cases: number; de?: boolean }) => void;
}

export interface DonneesSocket { role?: 'hote' | 'joueur'; pin?: string; joueurId?: string }
