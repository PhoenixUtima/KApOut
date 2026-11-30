// KApOut — une partie en cours (machine à états), sans rien savoir du réseau.
// lobby → annonce → (video) → reponses → resultats → classement → … → podium → fin
// Mode plateau : lobby → plateau → annonce → … → resultats → plateau → … → podium
// Le serveur fait autorité : temps de réponse mesuré ici (horloge serveur), une seule réponse par joueur et par question.
import { randomBytes, randomInt } from 'crypto';
import {
  type Quiz, type Question, type Phase, type VueHote, type VueJoueur, type OptionsPartie, type LigneClassement,
  type Statistiques, type Correction, type QuestionPublique, type ReponseJoueur, type Rapport, type EtatPlateau,
  type Equipe, type PionPlateau, type Difficulte, type ModeQuestionPlateau, type ChoixPlateau, type ResultatPlateau,
  estCaseQuestion, penaliteVS,
  pointsReponse, bonusSerie, comptePoints, estCorrecte, nettoyerReponse, questionJouable, problemesQuestion,
  normaliserTexte, nettoyerPseudo, pseudoInjurieux, COULEURS_PIONS, MOTS_INTERDITS_DEFAUT, PLAYLISTS, DUREES_AUTO,
  deplacement, cheminVers, estFormePion, DUREE_UN_PAS, type FormePion, type ReponseBlindTest, type EtatBlindTestHote, type LigneBuzz,
  aDesChoix, aDeviner, evaluerLibre, pointsBuzzer, casesAtteignables,
  type CircuitPlateau, type Trajet, estCircuit, changerObjectif, casesADistance, versDepart, cheminCircuit, voisinsCircuit,
  melangerSansConflit } from '@kapout/shared';
import { FileBuzz, type Buzz } from './buzzer';

export const DUREE_ANNONCE = 5000;
export const MAX_JOUEURS = 500;

type Detail = { titre: boolean | null; artiste: boolean | null };
interface ReponseEnregistree {
  reponse: ReponseJoueur; tempsMs: number; correcte: boolean | null; points: number; bonus: number;
  /** blind test : titre / artiste trouvés */
  detail?: Detail | null;
  /** blind test en mode buzzer : rang d'arrivée du buzz et part des points accordée par l'animateur (0 = refusé) */
  buzz?: { rang: number; fraction: number; /** nombre de refus sur la carte (bourrin / cooldown : peut dépasser 1) */ refus?: number };
}
interface ResultatQuestion {
  correcte: boolean | null; points: number; bonus: number; serie: number; repondu: boolean; detail?: Detail | null;
}
export interface Joueur {
  id: string; token: string; pseudo: string; equipe: string | null; couleur: string;
  score: number; serie: number; connecte: boolean;
  reponses: Map<number, ReponseEnregistree>;   // clé = numéro de question posée (0, 1, 2…)
  resultat: ResultatQuestion | null;            // résultat de la dernière question
  bonnes: number; repondues: number;
  forme: FormePion;
}

export interface Notification { hote?: boolean; joueurs?: 'tous' | string[] }

export interface DepsPartie {
  notifier: (n: Notification) => void;
  /** la partie est finie : enregistrer le rapport ; renvoie le nom du fichier */
  enregistrerRapport?: (r: Rapport) => string | null;
  motsInterdits?: () => string[];
  filtreActif?: () => boolean;
}

/** le dé 3D est secoué puis roule avant que le pion bouge */
export const DUREE_DE = 3600;
const DUREE_DE_MANUEL = 500, DUREE_PAS = 1300, DUREE_EFFET = 2400;  // règles automatiques du plateau (ms)
/** case cible / VS : temps laissé au joueur pour choisir (règles automatiques) avant un tirage au sort */
export const DUREE_CHOIX = 25000;
export const OPTIONS_DEFAUT: OptionsPartie = { questionsAleatoires: false, reponsesAleatoires: true, enchainementAuto: true, dureeAuto: 10, musique: true, playlist: 'melange' };

/** pourquoi un pion se déplace (bandeau à l'écran) ; manuel = l'animateur, sans bandeau */
type TypeDeplacement = 'bonus' | 'malus' | 'recompense' | 'de' | 'manuel';

function melanger<T>(t: T[]): T[] {
  const a = t.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export class Partie {
  readonly pin: string;
  readonly quiz: Quiz;
  readonly debut = Date.now();
  options: OptionsPartie;
  phase: Phase = 'lobby';
  pause = false;
  joueurs = new Map<string, Joueur>();
  private tokens = new Map<string, string>();
  private bannis = new Set<string>();

  /** questions jouables (dans l'ordre de jeu) */
  private questions: Question[];
  /** numéro de la question posée (0, 1, 2…) — sert aussi de clé des réponses */
  numero = -1;
  question: Question | null = null;
  private questionPublique: QuestionPublique | null = null;
  private puzzleMelange: { texte: string; i: number }[] | undefined;
  private debutReponses = 0;
  finPhase: number | null = null;
  dureePhase: number | null = null;
  private restantPause: number | null = null;
  private debutPause = 0;
  private minuteur: ReturnType<typeof setTimeout> | null = null;
  private stats: Statistiques | null = null;
  private correction: Correction | null = null;
  private rangsAvant = new Map<string, number>();
  private rangsAvantEquipes = new Map<string, number>();
  private gainsDerniere = new Map<string, number>();
  private historique: { question: Question; numero: number; eligibles: string[] }[] = [];
  rapport: string | null = null;
  fin: number | null = null;
  derniereActivite = Date.now();

  /* plateau */
  private positions = new Map<string, number>();
  private actif: string | null = null;
  private de = { valeur: null as number | null, lancement: 0, manuel: false };
  private toursFaits = new Map<string, number>();
  private trajets = new Map<string, { id: number; cases: number[] }>();
  /** pions tombés sur une case « aléatoire » : leur prochain jet de dé les mène sur une case question au hasard */
  private aleatoires = new Set<string>();
  /**
   * cases aléatoires CACHÉES : en partie elles ont l'air de cases question (le vrai type n'est envoyé à personne) ;
   * déclenchées, elles changent de place en secret. L'éditeur ne fixe que leur emplacement de départ.
   */
  private casesAlea = new Set<number>();
  /** pion qui vient de déclencher une case aléatoire (règles auto : pas de question, joueur suivant) */
  private aleaDeclenche: string | null = null;
  private numTrajet = 0;
  private formesEquipes = new Map<string, FormePion>();
  /** règles automatiques : dé déjà lancé pour ce tour, dernier effet affiché */
  private evenement: EtatPlateau['evenement'] = null;
  private posees = new Set<string>();
  private dernierResultatPlateau: EtatPlateau['dernierResultat'] = null;
  private difficulteEnCours: Difficulte = 'moyen';
  private tour = 1;
  private gagnant: string | null = null;
  private eligibles: Set<string> | null = null;   // joueurs qui doivent répondre à la question en cours
  /** qui répond à la question en cours (selon la case), adversaire du duel, choix en attente (cible / adversaire) */
  private modeQuestion: ModeQuestionPlateau | null = null;
  private adversaire: string | null = null;
  private choixPlateau: ChoixPlateau | null = null;
  /** objectif « tours » : plus grand nombre de tours bouclés, dernier mélange des cases */
  private toursMax = 0;
  private melange: EtatPlateau['melange'] = null;
  /** circuit (objectif « points ») : cases occupées avant (pour reculer par le même chemin), déplacement qui attend le choix d'une case */
  private attenteChemin: { pion: string; options: Trajet[]; n: number; type: TypeDeplacement; suite: (pas: number) => void } | null = null;

  /* blind test */
  private buzz = new FileBuzz();
  private lectureExtrait = 0;
  /** buzzer : temps restant au chrono quand un joueur a pris la main (chrono arrêté pendant qu'il répond) */
  private restantMain: number | null = null;
  private debutMain = 0;

  /** pendant l'envoi des vues : classement et pions calculés une seule fois pour tous les joueurs */
  private cache: { cl?: LigneClassement[]; pions?: PionPlateau[] } | null = null;

  constructor(pin: string, quiz: Quiz, private deps: DepsPartie, options?: Partial<OptionsPartie>) {
    this.pin = pin;
    this.quiz = quiz;
    this.options = { ...OPTIONS_DEFAUT, ...(quiz.bandeOriginale ? { playlist: quiz.bandeOriginale } : {}), ...(options || {}) };
    let qs = quiz.questions.filter((q) => problemesQuestion(q).length === 0).map(questionJouable);
    if (this.options.questionsAleatoires && quiz.mode === 'classique') qs = melanger(qs);
    this.questions = qs;
    if (this.estPlateau && quiz.plateau?.equipes.actif) for (const e of quiz.plateau.equipes.liste) this.positions.set(e.id, 0);
    // quiz « premier à N points » enregistré avant les circuits : un circuit est tiré pour la partie (le fichier ne change pas)
    if (this.estPlateau && quiz.plateau!.objectif.type === 'points' && !estCircuit(quiz.plateau)) quiz.plateau = changerObjectif(quiz.plateau!, 'points', { blindTest: this.questions.some((x) => x.type === 'blindtest') });
    this.circuit = this.estPlateau && estCircuit(quiz.plateau) ? quiz.plateau!.circuit! : null;
    this.voisins = this.circuit ? voisinsCircuit(this.circuit) : null;
    // cases aléatoires : déguisées en cases question pour la partie (en mémoire seulement)
    if (this.estPlateau) {
      quiz.plateau!.cases = quiz.plateau!.cases.map((c, i) => {
        if (c.type !== 'aleatoire') return c;
        this.casesAlea.add(i);
        return { type: 'question', questionId: c.questionId ?? null, difficulte: c.difficulte || 'moyen', ...(c.libelle ? { libelle: c.libelle } : {}) };
      });
    }
  }
  /** objectif « points » : tracé du circuit (null = chemin en serpentin) */
  readonly circuit: CircuitPlateau | null;
  /** circuit : cases voisines (pas de sens, on va dans toutes les directions) */
  private readonly voisins: number[][] | null;

  get estPlateau() { return this.quiz.mode === 'plateau' && !!this.quiz.plateau; }
  private get enQuestion() { return ['annonce', 'video', 'reponses', 'resultats'].includes(this.phase); }
  get avecEquipes() { return this.estPlateau && !!this.quiz.plateau!.equipes.actif; }
  get equipes(): Equipe[] { return this.avecEquipes ? this.quiz.plateau!.equipes.liste : []; }
  get nbQuestions() { return this.questions.length; }
  get estBuzzer() { return this.question?.type === 'blindtest' && this.question.blindtest?.mode === 'buzzer'; }

  /** calcule plusieurs vues d'affilée sans refaire le classement pour chacune (500 joueurs → 1 tri au lieu de 500) */
  lot<T>(fn: () => T): T {
    if (this.cache) return fn();
    this.cache = {};
    try { return fn(); } finally { this.cache = null; }
  }

  private changement(n: Notification = { hote: true, joueurs: 'tous' }) {
    this.derniereActivite = Date.now();
    this.deps.notifier(n);
  }
  private minuter(ms: number, fn: () => void) {
    this.arreterMinuteur();
    this.minuteur = setTimeout(() => { this.minuteur = null; fn(); }, ms);
  }
  private arreterMinuteur() { if (this.minuteur) { clearTimeout(this.minuteur); this.minuteur = null; } }
  detruire() { this.arreterMinuteur(); }

  /* ---------------- joueurs ---------------- */

  verifierPseudo(brut: string): { ok: true; pseudo: string } | { ok: false; erreur: string } {
    const pseudo = nettoyerPseudo(brut);
    if (pseudo.replace(/\s/g, '').length < 2) return { ok: false, erreur: 'pseudoCourt' };
    if ((this.deps.filtreActif?.() ?? true) && pseudoInjurieux(pseudo, this.deps.motsInterdits?.() ?? MOTS_INTERDITS_DEFAUT)) return { ok: false, erreur: 'pseudoRefuse' };
    const n = normaliserTexte(pseudo);
    for (const j of this.joueurs.values()) if (normaliserTexte(j.pseudo) === n) return { ok: false, erreur: 'pseudoPris' };
    return { ok: true, pseudo };
  }

  rejoindre(pseudoBrut: string, equipe?: string | null): { ok: true; joueur: Joueur } | { ok: false; erreur: string } {
    if (this.phase === 'podium' || this.phase === 'fin') return { ok: false, erreur: 'partieFinie' };
    if (this.joueurs.size >= MAX_JOUEURS) return { ok: false, erreur: 'complet' };
    const v = this.verifierPseudo(pseudoBrut);
    if (!v.ok) return v;
    const id = randomBytes(6).toString('hex');
    const token = randomBytes(18).toString('base64url');
    let eq: string | null = null;
    if (this.avecEquipes) eq = this.equipes.some((e) => e.id === equipe) ? equipe! : this.equipeLaMoinsRemplie();
    const j: Joueur = {
      id, token, pseudo: v.pseudo, equipe: eq, couleur: COULEURS_PIONS[this.joueurs.size % COULEURS_PIONS.length],
      score: 0, serie: 0, connecte: true, reponses: new Map(), resultat: null, bonnes: 0, repondues: 0, forme: 'classique'
    };
    this.joueurs.set(id, j);
    this.tokens.set(token, id);
    if (this.estPlateau && !this.avecEquipes) this.positions.set(id, 0);
    this.changement({ hote: true, joueurs: [id] });
    return { ok: true, joueur: j };
  }

  private equipeLaMoinsRemplie(): string {
    const n = new Map(this.equipes.map((e) => [e.id, 0]));
    for (const j of this.joueurs.values()) if (j.equipe) n.set(j.equipe, (n.get(j.equipe) || 0) + 1);
    return [...n.entries()].sort((a, b) => a[1] - b[1])[0][0];
  }

  reprendre(token: string): Joueur | null {
    if (this.bannis.has(token)) return null;
    const id = this.tokens.get(token);
    const j = id ? this.joueurs.get(id) : undefined;
    if (!j) return null;
    j.connecte = true;
    this.changement({ hote: true, joueurs: [j.id] });
    return j;
  }

  deconnecte(id: string) {
    const j = this.joueurs.get(id);
    if (!j) return;
    j.connecte = false;
    this.retirerDeLaFile(id);
    this.changement({ hote: true, joueurs: [] });
    if (this.phase === 'reponses') this.verifierToutLeMondeARepondu();
  }

  quitter(id: string) {
    const j = this.joueurs.get(id);
    if (!j) return;
    if (this.phase === 'lobby') { this.joueurs.delete(id); this.tokens.delete(j.token); this.positions.delete(id); }
    else j.connecte = false;
    this.retirerDeLaFile(id);
    this.changement({ hote: true, joueurs: [] });
  }

  exclure(id: string): boolean {
    const j = this.joueurs.get(id);
    if (!j) return false;
    this.joueurs.delete(id);
    this.tokens.delete(j.token);
    this.bannis.add(j.token);
    this.positions.delete(id);
    this.aleatoires.delete(id);
    if (this.actif === id) this.actif = null;
    this.retirerDeLaFile(id);
    this.changement({ hote: true, joueurs: 'tous' });
    if (this.phase === 'reponses') this.verifierToutLeMondeARepondu();
    return true;
  }

  changerEquipe(id: string, equipe: string) {
    const j = this.joueurs.get(id);
    if (!j || !this.equipes.some((e) => e.id === equipe)) return;
    j.equipe = equipe;
    this.changement({ hote: true, joueurs: [id] });
  }

  melangerEquipes() {
    if (!this.avecEquipes) return;
    const ids = this.equipes.map((e) => e.id);
    melanger([...this.joueurs.values()]).forEach((j, i) => { j.equipe = ids[i % ids.length]; });
    this.changement();
  }

  /* ---------------- déroulé ---------------- */

  demarrer() {
    if (this.phase !== 'lobby' || !this.questions.length) return;
    if (this.estPlateau) {
      this.phase = 'plateau';
      this.actif = this.pions()[0]?.id ?? null;
      this.finPhase = null;
      this.changement();
    } else this.poserQuestion(0);
  }

  /** pose la question this.questions[i] */
  private poserQuestion(i: number, q?: Question) {
    this.numero++;
    this.question = q || this.questions[i];
    // l'ordre des réponses (et donc leur couleur) change à chaque fois : la bonne n'est pas toujours la rouge
    if (this.options.reponsesAleatoires && (this.question.type === 'quiz' || this.question.type === 'sondage' || (aDesChoix(this.question) && this.question.type === 'blindtest')) && (this.question.reponses?.length || 0) > 1) {
      this.question = { ...this.question, reponses: melanger(this.question.reponses!) };
    }
    this.stats = null; this.correction = null;
    const rb = this.question.type === 'blindtest' ? this.question.blindtest?.buzzer : undefined;
    this.buzz.vider(rb?.relance, rb?.delaiRelance); this.lectureExtrait = 0; this.restantMain = null;
    for (const j of this.joueurs.values()) j.resultat = null;
    this.puzzleMelange = undefined;
    if (this.question.type === 'puzzle') {
      const el = (this.question.elements || []).map((texte, k) => ({ texte, i: k }));
      let m = melanger(el);
      for (let essai = 0; essai < 10 && m.every((x, k) => x.i === k); essai++) m = melanger(el);
      this.puzzleMelange = m;
    }
    this.questionPublique = this.publique(this.question, this.estPlateau ? this.numero : i);
    this.eligibles = this.calculerEligibles();
    this.phase = 'annonce';
    this.pause = false;
    if (this.question.type === 'diapo') { this.finPhase = null; this.dureePhase = null; this.arreterMinuteur(); }
    else {
      this.finPhase = Date.now() + DUREE_ANNONCE; this.dureePhase = DUREE_ANNONCE;
      this.minuter(DUREE_ANNONCE, () => this.apresAnnonce());
    }
    this.changement();
  }

  private calculerEligibles(): Set<string> | null {
    if (!this.estPlateau || !this.actif) return null;
    const m = this.modeQuestion;
    if (m === 'tousRapide' || m === 'tousBonnes') return null;
    const pions = m === 'vs' && this.adversaire ? [this.actif, this.adversaire] : [this.actif];
    return new Set(pions.flatMap((p) => this.membres(p)).map((j) => j.id));
  }
  /** joueurs d'un pion (le joueur lui-même, ou les membres de l'équipe) */
  private membres(pion: string): Joueur[] {
    if (this.avecEquipes) return [...this.joueurs.values()].filter((j) => j.equipe === pion);
    const j = this.joueurs.get(pion);
    return j ? [j] : [];
  }
  private pionDe(j: Joueur) { return this.avecEquipes ? j.equipe : j.id; }
  private estEligible(id: string) { return !this.eligibles || this.eligibles.has(id); }

  private apresAnnonce() {
    const q = this.question!;
    if (q.media?.type === 'youtube' && q.chronoApresVideo && q.type !== 'blindtest') {
      this.phase = 'video';
      // sécurité : si l'écran ne signale jamais la fin de la vidéo, on démarre quand même
      const duree = q.media.fin ? Math.max(5, q.media.fin - (q.media.debut || 0)) : 600;
      this.finPhase = null; this.dureePhase = null;
      this.minuter((duree + 15) * 1000, () => this.ouvrirReponses());
      this.changement();
    } else this.ouvrirReponses();
  }

  videoFinie(numero: number) {
    if (this.phase === 'video' && numero === this.numero) this.ouvrirReponses();
  }

  private ouvrirReponses() {
    const q = this.question!;
    this.phase = 'reponses';
    this.debutReponses = Date.now();
    this.dureePhase = q.temps * 1000;
    this.finPhase = this.debutReponses + this.dureePhase;
    this.minuter(this.dureePhase, () => this.terminerQuestion());
    this.changement();
    this.verifierToutLeMondeARepondu();
  }

  /** réponse d'un joueur. Renvoie un code d'erreur ou null. */
  repondre(id: string, numero: number, brut: unknown): string | null {
    const j = this.joueurs.get(id);
    if (!j) return 'inconnu';
    if (this.phase !== 'reponses' || this.pause) return 'tropTard';
    if (numero !== this.numero) return 'tropTard';
    if (!this.estEligible(id)) return 'pasTonTour';
    if (j.reponses.has(this.numero)) return 'dejaRepondu';
    const q = this.question!;
    const r = nettoyerReponse(q, brut);
    if (r == null) return 'reponseInvalide';
    const tempsMs = Math.min(Math.max(Date.now() - this.debutReponses, 0), q.temps * 1000);
    j.reponses.set(this.numero, { reponse: r, tempsMs, correcte: null, points: 0, bonus: 0 });
    this.changement({ hote: true, joueurs: [id] });
    this.verifierToutLeMondeARepondu();
    return null;
  }

  private attendus(): Joueur[] {
    return [...this.joueurs.values()].filter((j) => j.connecte && this.estEligible(j.id));
  }
  nbReponses(): number {
    if (this.estBuzzer && this.phase !== 'resultats') return this.buzz.nbBuzz;
    let n = 0;
    for (const j of this.joueurs.values()) if (j.reponses.has(this.numero) && this.estEligible(j.id)) n++;
    return n;
  }
  private verifierToutLeMondeARepondu() {
    if (this.phase !== 'reponses' || this.pause) return;
    const att = this.attendus();
    if (this.estBuzzer) {
      // buzzer : la carte se termine quand tout le monde est éliminé (relance « unique »), ou par validation / fin du temps
      if (att.length > 0 && !this.buzz.main && att.every((j) => this.buzz.estElimine(j.id))) this.terminerQuestion();
      return;
    }
    if (att.length > 0 && att.every((j) => j.reponses.has(this.numero))) this.terminerQuestion();
  }

  /* ---------------- blind test : buzzer ---------------- */

  /** un joueur buzze ; renvoie sa place dans la file ou un code d'erreur */
  buzzer(id: string, numero: number): { rang: number } | { erreur: string } {
    const j = this.joueurs.get(id);
    if (!j) return { erreur: 'inconnu' };
    if (!this.estBuzzer || this.phase !== 'reponses' || this.pause || numero !== this.numero) return { erreur: 'tropTard' };
    if (!this.estEligible(id)) return { erreur: 'pasTonTour' };
    const avaitMain = !!this.buzz.main;
    const rang = this.buzz.buzzer(id, Date.now() - this.debutReponses);
    if (rang == null) return { erreur: this.buzz.attente(id) > 0 ? 'patiente' : 'dejaBuzze' };
    if (!avaitMain) this.prendreMain();
    this.changement();
    return { rang };
  }

  /** quelqu'un a la main : le chrono s'arrête pendant qu'il répond à voix haute */
  private prendreMain() {
    if (this.restantMain != null) return;
    this.restantMain = this.finPhase != null ? Math.max(0, this.finPhase - Date.now()) : (this.restantPause ?? 0);
    this.debutMain = Date.now();
    this.arreterMinuteur();
    this.finPhase = null;
  }

  /** la file est vide : le chrono repart (et l'extrait reprend à l'écran) */
  private rendreMain() {
    if (this.restantMain == null || this.phase !== 'reponses') { this.restantMain = null; return; }
    const r = Math.max(1000, this.restantMain);
    this.restantMain = null;
    this.debutReponses += (this.pause ? this.debutPause : Date.now()) - this.debutMain;   // le temps passé à répondre ne compte pas
    if (this.pause) { this.restantPause = r; return; }
    this.finPhase = Date.now() + r;
    this.minuter(r, () => this.terminerQuestion());
  }

  private retirerDeLaFile(id: string) {
    if (!this.estBuzzer || this.phase !== 'reponses') return;
    if (this.buzz.retirer(id) && !this.buzz.main) this.rendreMain();
  }

  /** l'animateur valide la réponse orale (titre et/ou artiste) : points, puis révélation */
  buzzValider(titre: boolean, artiste: boolean) {
    if (!this.estBuzzer || this.phase !== 'reponses' || !this.buzz.main) return;
    const dv = aDeviner(this.question!.blindtest!.deviner);
    const v = this.buzz.valider(dv.titre ? !!titre : null, dv.artiste ? !!artiste : null);
    if (!v) return this.buzzRefuser();
    this.pause = false; this.restantPause = null; this.restantMain = null;
    this.terminerQuestion();
  }

  /** l'animateur refuse : la main passe au suivant de la file ; file vide → les autres peuvent buzzer, le chrono repart */
  buzzRefuser() {
    const refuse = this.estBuzzer && this.phase === 'reponses' ? this.buzz.refuser() : null;
    if (!refuse) return;
    if (!this.buzz.main) this.rendreMain();
    // cooldown : prévenir le téléphone du refusé quand il peut rebuzzer
    const attente = this.buzz.attente(refuse.id);
    if (attente > 0) {
      const n = this.numero;
      setTimeout(() => { if (this.numero === n && this.phase === 'reponses') this.changement(); }, attente + 50);
    }
    this.changement();
    this.verifierToutLeMondeARepondu();
  }

  /** « Rejouer l'extrait » : l'écran relance l'extrait au début */
  rejouerExtrait() {
    if (this.question?.type !== 'blindtest' || !['reponses', 'resultats', 'classement'].includes(this.phase)) return;
    this.lectureExtrait++;
    this.changement({ hote: true });
  }

  /** points d'une réponse selon le type (blind test : titre et artiste comptent chacun pour moitié ; buzzer : barème de la carte) */
  private noter(q: Question, rep: ReponseEnregistree): { correcte: boolean | null; points: number; detail?: Detail | null } {
    const limite = q.temps * 1000;
    if (q.type === 'blindtest' && q.blindtest && q.blindtest.mode !== 'qcm') {
      if (q.blindtest.mode === 'buzzer') {
        const b = rep.buzz!, perte = q.blindtest.buzzer.penalite * Math.max(1, b.refus ?? 1);
        if (b.fraction <= 0) return { correcte: false, points: -perte, detail: rep.detail };
        // bonne réponse après un ou plusieurs refus (bourrin / cooldown) : chaque refus coûte la pénalité, jamais sous 0
        const pts = pointsBuzzer(q.blindtest, b.rang, b.fraction, q.points);
        return { correcte: true, points: Math.max(0, pts - (b.refus ? perte : 0)), detail: rep.detail };
      }
      const e = evaluerLibre(q.blindtest, rep.reponse as ReponseBlindTest);
      return { correcte: e.fraction > 0, points: Math.round(pointsReponse(rep.tempsMs, limite, q.points) * e.fraction), detail: { titre: e.titre, artiste: e.artiste } };
    }
    const correcte = estCorrecte(q, rep.reponse);
    return { correcte, points: correcte ? pointsReponse(rep.tempsMs, limite, q.points) : 0 };
  }

  /** buzzer : les réponses (validée, refusées) deviennent des réponses enregistrées, comme pour les autres types */
  private enregistrerBuzz() {
    const ajouter = (b: Buzz, fraction: number, detail: Detail | null) => {
      const j = this.joueurs.get(b.id);
      const refus = this.buzz.nbRefus(b.id);
      if (j) j.reponses.set(this.numero, { reponse: 'buzz', tempsMs: b.t, correcte: null, points: 0, bonus: 0, buzz: { rang: b.rang, fraction, refus }, detail });
    };
    const v = this.buzz.valide;
    // une seule réponse par joueur : la validée si elle existe, sinon son premier refus (les refus sont comptés à part)
    const vus = new Set<string>();
    if (v) { ajouter(v, v.fraction, { titre: v.titre, artiste: v.artiste }); vus.add(v.id); }
    for (const b of this.buzz.refuses) if (!vus.has(b.id)) { vus.add(b.id); ajouter(b, 0, null); }
  }

  /** fin du temps (ou tout le monde a répondu, ou « Passer ») : calcul des points */
  private terminerQuestion() {
    if (this.phase !== 'reponses') return;
    this.arreterMinuteur();
    const q = this.question!;
    this.memoriserRangs();
    if (this.estBuzzer) this.enregistrerBuzz();
    this.restantMain = null;
    const avecPoints = comptePoints(q);
    const correcteType = estCorrecte(q, null) !== null; // le type a une bonne réponse
    const eligibles: string[] = [];
    this.gainsDerniere.clear();
    for (const j of this.joueurs.values()) {
      if (!this.estEligible(j.id)) { j.resultat = null; continue; }
      eligibles.push(j.id);
      const rep = j.reponses.get(this.numero);
      if (rep) {
        j.repondues++;
        const n = this.noter(q, rep);
        rep.correcte = n.correcte;
        rep.detail = n.detail ?? rep.detail;
        if (rep.correcte) j.bonnes++;
        if (avecPoints) {
          if (rep.correcte) {
            j.serie++;
            rep.points = n.points;
            if (this.estPlateau) rep.points = Math.round(rep.points * this.quiz.plateau!.recompenses[this.difficulteEnCours].points);
            rep.bonus = bonusSerie(j.serie);
          } else {
            j.serie = 0;
            rep.points = Math.max(n.points, -j.score) || 0;   // (|| 0 : pas de « -0 ») pénalité du buzzer : le score ne descend pas sous 0
          }
        }
        // (question sans points : la série ne bouge pas)
        j.score += rep.points + rep.bonus;
        this.gainsDerniere.set(j.id, rep.points + rep.bonus);
        j.resultat = { correcte: rep.correcte, points: rep.points, bonus: rep.bonus, serie: j.serie, repondu: true, detail: rep.detail };
      } else {
        if (avecPoints) j.serie = 0;
        j.resultat = { correcte: correcteType ? false : null, points: 0, bonus: 0, serie: j.serie, repondu: false };
      }
    }
    this.historique.push({ question: q, numero: this.numero, eligibles });
    this.stats = this.calculerStats(q);
    this.correction = this.calculerCorrection(q);
    if (this.estPlateau && this.actif) this.dernierResultatPlateau = this.resultatPlateau();
    if (this.estPlateau) this.verifierVictoire();
    this.phase = 'resultats';
    this.finPhase = null; this.dureePhase = null;
    this.programmerAuto();
    this.changement();
  }

  /**
   * plateau : conséquences de la question selon la case.
   * joueur par joueur : le pion avance de la récompense s'il a juste · tout le monde (bonnes réponses) : chacun garde ses
   * points, personne n'avance · tout le monde (plus rapide) : seul le plus rapide à bien répondre garde ses points et avance ·
   * duel : le plus rapide des deux à bien répondre gagne (points + récompense) ; le perdant ne gagne rien et, selon
   * l'objectif, recule (arrivée), perd 1/4 des points du gagnant (points) ou les deux (tours).
   */
  private resultatPlateau(): ResultatPlateau {
    const pl = this.quiz.plateau!;
    const d = this.difficulteEnCours;
    const gainCases = pl.recompenses[d].cases;
    const actif = this.actif!;
    const mode = this.modeQuestion || 'actif';
    const base = { pion: actif, difficulte: d, mode, cases: 0, mouvements: [] as ResultatPlateau['mouvements'] };
    const aUneReponse = estCorrecte(this.question!, null) !== null;
    const tempsDe = (j: Joueur) => j.reponses.get(this.numero)?.tempsMs ?? Infinity;
    if (mode === 'actif') {
      const correcte = this.resultatDuPion(actif);
      const cases = correcte ? gainCases : 0;
      return { ...base, correcte, cases, mouvements: cases > 0 ? [{ pion: actif, cases }] : [] };
    }
    if (mode === 'tousBonnes') return { ...base, correcte: this.resultatDuPion(actif) };
    if (mode === 'tousRapide') {
      const bons = [...this.joueurs.values()].filter((j) => j.resultat?.correcte).sort((a, b) => tempsDe(a) - tempsDe(b));
      for (const j of bons.slice(1)) this.annulerGain(j);
      const gagnant = bons[0] ? this.pionDe(bons[0]) : null;
      return { ...base, correcte: aUneReponse ? gagnant === actif : null, gagnant, cases: gagnant ? gainCases : 0, mouvements: gagnant && gainCases > 0 ? [{ pion: gagnant, cases: gainCases }] : [] };
    }
    // duel
    const adv = this.adversaire;
    if (!adv) return { ...base, correcte: this.resultatDuPion(actif) };
    const meilleur = (pion: string) => (this.resultatDuPion(pion) ? Math.min(...this.membres(pion).filter((j) => j.resultat?.correcte).map(tempsDe)) : Infinity);
    const ta = meilleur(actif), tb = meilleur(adv);
    if (ta === Infinity && tb === Infinity) return { ...base, correcte: aUneReponse ? false : null, gagnant: null, perdant: null };
    const gagnant = ta <= tb ? actif : adv;
    const perdant = gagnant === actif ? adv : actif;
    for (const j of this.membres(perdant)) this.annulerGain(j);
    const gain = Math.max(0, ...this.membres(gagnant).map((j) => this.gainsDerniere.get(j.id) || 0));
    const { recul, perte } = penaliteVS(pl.objectif.type, d, gain);
    if (perte) for (const j of this.membres(perdant)) this.retirerPoints(j, perte);
    const mouvements: ResultatPlateau['mouvements'] = [];
    if (gainCases > 0) mouvements.push({ pion: gagnant, cases: gainCases });
    if (recul > 0) mouvements.push({ pion: perdant, cases: -recul });
    return { ...base, correcte: gagnant === actif, gagnant, perdant, recul, perte, cases: gainCases, mouvements };
  }

  /** le joueur ne garde pas les points gagnés à cette question (duel perdu, pas le plus rapide) */
  private annulerGain(j: Joueur) {
    const g = this.gainsDerniere.get(j.id) || 0;
    if (g <= 0) return;
    j.score -= g;
    this.gainsDerniere.set(j.id, 0);
    const r = j.reponses.get(this.numero);
    if (r) { r.points = 0; r.bonus = 0; }
    if (j.resultat) j.resultat = { ...j.resultat, points: 0, bonus: 0 };
  }
  /** duel perdu : le joueur perd des points (jamais sous 0) */
  private retirerPoints(j: Joueur, n: number) {
    const p = Math.min(n, Math.max(0, j.score));
    if (!p) return;
    j.score -= p;
    this.gainsDerniere.set(j.id, (this.gainsDerniere.get(j.id) || 0) - p);
    const r = j.reponses.get(this.numero);
    if (r) r.points -= p;
    if (j.resultat) j.resultat = { ...j.resultat, points: j.resultat.points - p };
  }

  /** plateau : le pion a-t-il bien répondu ? (équipe : au moins la moitié des membres) */
  private resultatDuPion(pion: string): boolean | null {
    if (estCorrecte(this.question!, null) === null) return null;
    const membres = this.membres(pion);
    if (!membres.length) return false;
    const ok = membres.filter((j) => j.resultat?.correcte).length;
    return ok * 2 >= membres.length && ok > 0;
  }

  private memoriserRangs() {
    this.rangsAvant.clear();
    for (const l of this.classement()) this.rangsAvant.set(l.id, l.rang);
    this.rangsAvantEquipes.clear();
    for (const l of this.classementEquipes()) this.rangsAvantEquipes.set(l.id, l.rang);
  }

  /** Bouton « Suivant » de l'animateur */
  suivant() {
    this.arreterMinuteur();
    switch (this.phase) {
      case 'lobby': return this.demarrer();
      case 'annonce':
        if (this.question?.type === 'diapo') return this.apresQuestion();
        return this.passer();
      case 'video': case 'reponses': return this.passer();
      case 'resultats':
        if (this.estPlateau) return this.retourPlateau();
        if (this.estDerniere()) return this.allerPodium();
        this.phase = 'classement'; this.finPhase = null; this.dureePhase = null;
        this.programmerAuto();
        return this.changement();
      case 'classement': return this.apresQuestion();
      case 'plateau':
        if (this.quiz.plateau!.auto && this.quiz.plateau!.de.actif) { this.plateauDe(); return; }
        return this.poserQuestionPlateau({});
      case 'podium': return this.terminerPartie();
      default: return;
    }
  }

  private apresQuestion() {
    if (this.estPlateau) return this.retourPlateau();
    const i = this.numero + 1;
    if (i >= this.questions.length) return this.allerPodium();
    this.poserQuestion(i);
  }

  estDerniere() { return !this.estPlateau && this.numero >= this.questions.length - 1; }

  /** Bouton « Passer » : annonce → réponses, vidéo → réponses, réponses → résultats */
  passer() {
    if (this.pause) this.mettreEnPause(false);
    this.restantMain = null;
    if (this.phase === 'annonce') {
      if (this.question?.type === 'diapo') return this.apresQuestion();
      this.arreterMinuteur(); return this.apresAnnonce();
    }
    if (this.phase === 'video') { this.arreterMinuteur(); return this.ouvrirReponses(); }
    if (this.phase === 'reponses') return this.terminerQuestion();
  }

  mettreEnPause(v: boolean) {
    if (v === this.pause) return;
    if (v) {
      if (!['annonce', 'reponses', 'resultats', 'classement'].includes(this.phase)) return;
      this.pause = true;
      this.debutPause = Date.now();
      this.restantPause = this.minuteur && this.finPhase ? Math.max(0, this.finPhase - Date.now()) : null;
      this.arreterMinuteur();
      this.finPhase = null;
    } else {
      this.pause = false;
      const duree = Date.now() - this.debutPause;
      if (this.phase === 'reponses') this.debutReponses += duree; // la pause ne compte pas dans le temps de réponse
      if (this.restantMain != null) this.debutMain += duree;     // ni dans le temps où un joueur avait la main (déjà compté)
      if (this.restantPause != null) {
        const r = this.restantPause;
        this.finPhase = Date.now() + r;
        const phase = this.phase;
        this.minuter(r, () => {
          if (phase === 'annonce') this.apresAnnonce();
          else if (phase === 'reponses') this.terminerQuestion();
          else this.suivant();
        });
      } else this.programmerAuto();
      this.restantPause = null;
    }
    this.changement();
    if (!v) this.verifierToutLeMondeARepondu();
  }

  /** enchaînement automatique : résultats / classement passent tout seuls (compte à rebours visible) */
  private programmerAuto() {
    if (!this.options.enchainementAuto || this.pause || (this.phase !== 'resultats' && this.phase !== 'classement')) return;
    const ms = this.options.dureeAuto * 1000;
    this.finPhase = Date.now() + ms; this.dureePhase = ms;
    this.minuter(ms, () => this.suivant());
  }

  changerOptions(o: Partial<OptionsPartie>) {
    const avant = `${this.options.enchainementAuto}:${this.options.dureeAuto}`;
    if (typeof o.enchainementAuto === 'boolean') this.options.enchainementAuto = o.enchainementAuto;
    if (typeof o.dureeAuto === 'number' && (DUREES_AUTO as readonly number[]).includes(o.dureeAuto)) this.options.dureeAuto = o.dureeAuto;
    // changé pendant les résultats ou le classement : on relance (ou on arrête) le compte à rebours
    if (avant !== `${this.options.enchainementAuto}:${this.options.dureeAuto}` && !this.pause && (this.phase === 'resultats' || this.phase === 'classement')) {
      this.arreterMinuteur(); this.finPhase = null; this.dureePhase = null;
      this.programmerAuto();
    }
    if (typeof o.musique === 'boolean') this.options.musique = o.musique;
    if (typeof o.playlist === 'string' && (PLAYLISTS as string[]).includes(o.playlist)) this.options.playlist = o.playlist;
    if (typeof o.reponsesAleatoires === 'boolean' && this.phase === 'lobby') this.options.reponsesAleatoires = o.reponsesAleatoires;
    if (typeof o.questionsAleatoires === 'boolean' && this.phase === 'lobby' && this.quiz.mode === 'classique') {
      this.options.questionsAleatoires = o.questionsAleatoires;
      const qs = this.quiz.questions.filter((q) => problemesQuestion(q).length === 0).map(questionJouable);
      this.questions = o.questionsAleatoires ? melanger(qs) : qs;
    }
    this.changement({ hote: true });
  }

  /** « Terminer la partie » : podium tout de suite */
  terminer() {
    if (this.phase === 'lobby') return this.terminerPartie();
    if (this.phase === 'podium' || this.phase === 'fin') return this.terminerPartie();
    if (this.phase === 'reponses') this.terminerQuestion();
    this.allerPodium();
  }

  private allerPodium() {
    this.arreterMinuteur();
    this.pause = false;
    this.memoriserRangs();
    this.phase = 'podium';
    this.finPhase = null;
    this.fin = Date.now();
    if (!this.rapport && this.historique.length && this.deps.enregistrerRapport) {
      try { this.rapport = this.deps.enregistrerRapport(this.creerRapport()); } catch (e) { console.error(e); }
    }
    this.changement();
  }

  private terminerPartie() {
    this.arreterMinuteur();
    this.phase = 'fin';
    this.fin = this.fin || Date.now();
    this.changement();
  }

  /* ---------------- plateau ---------------- */

  pions(): PionPlateau[] {
    if (!this.estPlateau) return [];
    if (this.cache?.pions) return this.cache.pions;
    const p = this.calculerPions();
    if (this.cache) this.cache.pions = p;
    return p;
  }
  private calculerPions(): PionPlateau[] {
    if (this.avecEquipes) {
      return this.equipes.map((e) => {
        const membres = [...this.joueurs.values()].filter((j) => j.equipe === e.id);
        return { id: e.id, nom: e.nom, couleur: e.couleur, position: this.positions.get(e.id) || 0, score: this.scoreEquipe(e.id), membres: membres.length, ...this.infosPion(e.id), forme: this.formesEquipes.get(e.id) || 'classique' };
      });
    }
    return [...this.joueurs.values()].map((j) => ({ id: j.id, nom: j.pseudo, couleur: j.couleur, position: this.positions.get(j.id) || 0, score: j.score, ...this.infosPion(j.id), forme: j.forme }));
  }
  private infosPion(id: string) { return { tours: this.toursFaits.get(id) || 0, trajet: this.trajets.get(id) || null, ...(this.aleatoires.has(id) ? { aleatoire: true } : {}) }; }

  /** le joueur choisit la forme de son pion (en équipe : la forme de l'équipe = le dernier choix d'un membre) */
  choisirPion(id: string, forme: unknown) {
    const j = this.joueurs.get(id);
    if (!j || !estFormePion(forme) || this.phase === 'fin') return;
    j.forme = forme;
    if (j.equipe) this.formesEquipes.set(j.equipe, forme);
    this.changement();
  }

  get boucle() { return this.quiz.plateau?.objectif.type === 'tours'; }
  /** objectif « tours » : le premier pion entame son dernier tour (petit trophée sur la case de fin de tour) */
  private get dernierTour() { return this.boucle && !this.gagnant && this.toursMax >= this.quiz.plateau!.objectif.tours - 1; }

  /** déplace un pion le long du chemin (case par case) ; renvoie le nombre de cases parcourues */
  private bouger(pion: string, d: { cases: number[]; arrivee: number; tours: number }): number {
    this.positions.set(pion, d.arrivee);
    if (this.casesAlea.has(d.arrivee) && this.phase !== 'lobby') this.declencherAlea(pion, d.arrivee);
    if (d.tours) this.toursFaits.set(pion, (this.toursFaits.get(pion) || 0) + d.tours);
    if (d.cases.length) this.trajets.set(pion, { id: ++this.numTrajet, cases: d.cases });
    const t = this.toursFaits.get(pion) || 0;
    if (d.tours && t > this.toursMax) {
      this.toursMax = t;
      const pl = this.quiz.plateau!;
      if (pl.melangerCases && ((this.boucle && t < pl.objectif.tours) || this.circuit)) this.melangerCases();
    }
    return d.cases.length;
  }

  /** le pion tombe sur une case aléatoire cachée : il est marqué, la case se révèle (bandeau) puis part ailleurs en secret */
  private declencherAlea(pion: string, ici: number) {
    this.aleatoires.add(pion);
    this.aleaDeclenche = pion;
    this.casesAlea.delete(ici);
    const place = this.placeAlea([ici]);
    this.casesAlea.add(place ?? ici);
  }
  /** bandeau « case aléatoire » (règles auto après un jet de dé : quand le pion est arrivé, par resoudreCase) */
  private annoncerAlea(pion: string) {
    this.evenement = { id: (this.evenement?.id || 0) + 1, pion, type: 'aleatoire', cases: 0 };
  }
  /** nouvel emplacement secret d'une case aléatoire : une case question au hasard (pas une autre case aléatoire) */
  private placeAlea(eviter: number[]): number | null {
    const cs = this.quiz.plateau!.cases;
    const libres = cs.map((c, i) => (c.type === 'question' && !this.casesAlea.has(i) && !eviter.includes(i) ? i : -1)).filter((i) => i >= 0);
    return libres.length ? libres[randomInt(libres.length)] : null;
  }

  /**
   * le premier pion vient de boucler un tour (ou, en circuit, de repasser par le départ) : les cases (hors départ / arrivée)
   * changent de place avec leurs réglages, sans qu'un bonus / malus puisse mener sur un autre bonus / malus
   */
  private melangerCases() {
    const pl = this.quiz.plateau!;
    pl.cases = melangerSansConflit(pl);  // quiz relu du disque à chaque partie : le fichier ne change pas
    for (const i of [...this.casesAlea]) {
      if (pl.cases[i]?.type === 'question') continue;
      this.casesAlea.delete(i);
      this.casesAlea.add(this.placeAlea([]) ?? i);
    }
    this.casesVueCache = null;
    this.melange = { id: (this.melange?.id || 0) + 1, tour: this.toursMax };
  }

  private scoreEquipe(id: string) {
    const m = [...this.joueurs.values()].filter((j) => j.equipe === id);
    return m.length ? Math.round(m.reduce((s, j) => s + j.score, 0) / m.length) : 0;
  }

  plateauActif(pion: string) {
    if (this.phase !== 'plateau' && this.phase !== 'lobby') return;
    if (!this.pions().some((p) => p.id === pion)) return;
    if (this.phase === 'plateau') this.arreterMinuteur();
    this.actif = pion;
    this.aleaDeclenche = null;
    this.choixPlateau = null;
    this.de.valeur = null;
    this.de.manuel = false;
    this.changement();
  }

  plateauTourSuivant() {
    if (this.phase !== 'plateau') return;
    this.arreterMinuteur();
    this.aleaDeclenche = null;
    const ps = this.pions();
    if (!ps.length) return;
    const i = ps.findIndex((p) => p.id === this.actif);
    if (i >= 0 && i + 1 >= ps.length) this.tour++;
    this.actif = ps[(i + 1) % ps.length].id;
    this.choixPlateau = null;
    this.verifierVictoire();
    this.de.valeur = null;
    this.de.manuel = false;
    this.dernierResultatPlateau = null;
    this.changement();
  }

  /** le pion peut-il lancer le dé depuis le téléphone ? (son tour, rien en attente, pas encore lancé) */
  private peutLancer(pion: string | null | undefined): boolean {
    const pl = this.quiz.plateau;
    return !!pion && this.phase === 'plateau' && !!pl?.de.actif && pion === this.actif && this.de.valeur == null
      && !this.choixPlateau && !this.gagnant && !(pl.auto && this.minuteur);
  }
  /** bouton « Lancer le dé » du téléphone (un joueur du pion dont c'est le tour) */
  joueurDe(joueurId: string): void {
    const j = this.joueurs.get(joueurId);
    if (j && this.peutLancer(this.pionDe(j))) this.plateauDe();
  }

  /** jet de dé ; valeur = résultat d'un dé physique tapé par l'animateur (remplace le jet) */
  plateauDe(valeur?: number): number | null {
    if (this.phase !== 'plateau' || !this.quiz.plateau!.de.actif) return null;
    const auto = this.quiz.plateau!.auto;
    if (auto && (this.de.valeur != null || !this.actif || this.gagnant || this.minuteur)) return null;  // un seul jet par tour
    const manuel = valeur != null;
    if (manuel && !(Number.isInteger(valeur) && valeur! >= 1 && valeur! <= 99)) return null;
    this.de.valeur = manuel ? valeur! : randomInt(1, this.quiz.plateau!.de.faces + 1);
    this.de.manuel = manuel;
    this.de.lancement = Date.now();
    if (auto) {
      const v = this.de.valeur, pion = this.actif!;
      this.minuter(manuel ? DUREE_DE_MANUEL : DUREE_DE, () => {
        this.deplacerAuto(pion, v, 'de', (pas) => { if (!this.gagnant) this.minuter(DUREE_PAS + pas * DUREE_UN_PAS, () => this.resoudreCase()); });
      });
    }
    this.changement();
    return this.de.valeur;
  }

  /**
   * trajets possibles pour un déplacement de n cases (plusieurs = le joueur choisit). Circuit (pas de sens) : avec le dé,
   * toutes les cases à n cases ou moins ; bonus / Cases + : les cases à exactement n cases ; recul : vers le départ.
   * Toujours par le chemin le plus court.
   */
  private trajetsPossibles(pion: string, n: number, type?: TypeDeplacement): Trajet[] {
    const pl = this.quiz.plateau!;
    const pos = this.positions.get(pion) || 0;
    if (this.circuit && type === 'de' && n > 0) { const t = casesAtteignables(this.circuit, pos, n, this.voisins!); if (t.length) return t; }
    if (this.circuit) return n >= 0 ? casesADistance(this.circuit, pos, n, this.voisins!) : [versDepart(this.circuit, pos, -n, this.voisins!)];
    return [deplacement(pos, n, pl.cases.length, { exacte: pl.objectif.arriveeExacte, boucle: this.boucle })];
  }

  /**
   * déplace le pion (case par case), affiche l'effet, puis suite(nombre de cases parcourues).
   * Circuit : si le chemin se sépare, le pion qui se déplace choisit sa case (tirage au sort s'il tarde, en règles auto).
   */
  private deplacerAuto(pion: string, n: number, type: TypeDeplacement, suite: (pas: number) => void = () => {}): void {
    // case « aléatoire » : ce jet de dé mène sur une case question tirée au hasard parmi celles à portée du dé
    if (type === 'de' && n > 0 && this.aleatoires.delete(pion)) {
      const t = this.trajetAleatoire(pion, n);
      if (t) return this.appliquerDeplacement(pion, t, n, type, suite);
    }
    const options = this.trajetsPossibles(pion, n, type);
    if (options.length > 1) {
      const auto = this.quiz.plateau!.auto;
      this.attenteChemin = { pion, options, n, type, suite };
      const jusqua = type === 'de' && !!this.circuit;
      this.choixPlateau = { type: 'chemin', pion, effet: n, cibles: [], destinations: options.map((o) => o.arrivee), fin: auto ? Date.now() + DUREE_CHOIX : null, ...(jusqua ? { jusqua } : {}) };
      // s'il tarde : une des cases les plus lointaines, au hasard (comme un déplacement normal)
      const loin = options.filter((o) => o.cases.length === Math.max(...options.map((x) => x.cases.length)));
      if (auto) this.minuter(DUREE_CHOIX, () => this.plateauChemin(loin[randomInt(loin.length)].arrivee));
      else this.arreterMinuteur();
      this.changement();
      return;
    }
    this.appliquerDeplacement(pion, options[0], n, type, suite);
  }
  /** case question au hasard parmi celles à n cases ou moins (circuit : dans toutes les directions) ; null s'il n'y en a pas */
  private trajetAleatoire(pion: string, n: number): Trajet | null {
    const pl = this.quiz.plateau!;
    const pos = this.positions.get(pion) || 0;
    let options: Trajet[];
    if (this.circuit) options = casesAtteignables(this.circuit, pos, n, this.voisins!);
    else {
      const parArrivee = new Map<number, Trajet>();
      for (let k = 1; k <= n; k++) {
        const t = deplacement(pos, k, pl.cases.length, { exacte: pl.objectif.arriveeExacte, boucle: this.boucle });
        if (t.arrivee !== pos && !parArrivee.has(t.arrivee)) parArrivee.set(t.arrivee, t);
      }
      options = [...parArrivee.values()];
    }
    const questions = options.filter((t) => estCaseQuestion(pl.cases[t.arrivee]?.type) && !this.casesAlea.has(t.arrivee));
    return questions.length ? questions[randomInt(questions.length)] : null;
  }
  private appliquerDeplacement(pion: string, t: Trajet, n: number, type: TypeDeplacement, suite: (pas: number) => void) {
    const pas = this.bouger(pion, t);
    this.evenement = { id: (this.evenement?.id || 0) + 1, pion, type: type === 'manuel' ? 'de' : type, cases: n };
    if (this.aleaDeclenche === pion && !(this.quiz.plateau!.auto && type === 'de')) this.annoncerAlea(pion);
    this.verifierVictoire();
    this.changement();
    suite(pas);
  }

  /** circuit : case choisie quand le chemin se sépare (par un joueur du pion qui se déplace, ou par l'animateur) */
  plateauChemin(position: number, joueurId?: string): void {
    const ch = this.choixPlateau, a = this.attenteChemin;
    if (this.phase !== 'plateau' || !ch || ch.type !== 'chemin' || !a || a.pion !== ch.pion) return;
    const t = a.options.find((o) => o.arrivee === Math.round(position));
    if (!t) return;
    if (joueurId) {
      const j = this.joueurs.get(joueurId);
      if (!j || this.pionDe(j) !== ch.pion) return;
    }
    this.arreterMinuteur();
    this.choixPlateau = null;
    this.attenteChemin = null;
    this.appliquerDeplacement(a.pion, t, a.n, a.type, a.suite);
  }

  /**
   * circuit, sans règles automatiques : l'animateur déplace un pion de n cases (n < 0 : vers le départ) ; de = valeur du dé
   * (le joueur peut s'arrêter avant). Le pion qui bouge choisit sa case s'il y en a plusieurs.
   */
  plateauAvancer(pion: string, n: number, de = false) {
    if (!this.estPlateau || this.phase !== 'plateau' || !Number.isInteger(n) || !n || Math.abs(n) > 99) return;
    if (!this.pions().some((p) => p.id === pion)) return;
    this.arreterMinuteur();
    this.choixPlateau = null;
    this.deplacerAuto(pion, n, de && n > 0 ? 'de' : 'manuel');
  }

  /** règles automatiques : la case d'arrivée décide de la suite */
  private resoudreCase() {
    if (this.phase !== 'plateau' || !this.actif || this.gagnant) return;
    const c = this.quiz.plateau!.cases[this.positions.get(this.actif) || 0];
    if (this.aleaDeclenche === this.actif) {   // case aléatoire : bandeau, puis sa question comme une case question
      this.aleaDeclenche = null;
      this.annoncerAlea(this.actif);
      this.changement();
      return this.minuter(DUREE_EFFET, () => (this.questions.length ? this.poserQuestionPlateau({}) : this.plateauTourSuivant()));
    }
    if (estCaseQuestion(c?.type) && this.questions.length) return this.poserQuestionPlateau({});
    if (c?.type === 'cible' && c.effet) return this.demanderChoix('cible', c.effet);
    if ((c?.type === 'bonus' || c?.type === 'malus') && c.effet) {
      this.deplacerAuto(this.actif, c.type === 'bonus' ? Math.abs(c.effet) : -Math.abs(c.effet), c.type, (pas) => {
        if (!this.gagnant) this.minuter(DUREE_EFFET + pas * DUREE_UN_PAS, () => this.plateauTourSuivant());
      });
      return;
    }
    this.minuter(DUREE_PAS, () => this.plateauTourSuivant());
  }

  /** cases à viser : un malus (ou un duel) vise un autre pion ; un bonus peut aussi être pour soi */
  private ciblesPossibles(type: 'cible' | 'vs', effet?: number): string[] {
    const ps = this.pions();
    return ps.filter((p) => (type === 'cible' && (effet ?? 0) > 0) || p.id !== this.actif).map((p) => p.id);
  }

  /** case cible / VS : le joueur dont c'est le tour choisit sur son téléphone (tirage au sort s'il tarde, en règles auto) */
  private demanderChoix(type: 'cible' | 'vs', effet?: number): void {
    if (!this.actif) return;
    const cibles = this.ciblesPossibles(type, effet);
    const auto = this.quiz.plateau!.auto;
    if (!cibles.length) {
      // personne à viser (joueur seul) : duel → question normale, cible → rien
      if (type === 'vs') { this.adversaire = null; this.modeQuestion = 'actif'; return this.poserQuestionPlateau({}, true); }
      if (auto) this.minuter(DUREE_PAS, () => this.plateauTourSuivant());
      return this.changement();
    }
    this.choixPlateau = { type, pion: this.actif, effet, cibles, fin: auto ? Date.now() + DUREE_CHOIX : null };
    if (auto) this.minuter(DUREE_CHOIX, () => { if (this.choixPlateau) this.plateauCible(cibles[randomInt(cibles.length)]); });
    this.changement();
  }

  /**
   * choix de la cible / de l'adversaire : par le joueur dont c'est le tour (joueurId), ou par l'animateur — qui peut aussi
   * choisir sans demande en cours si le pion actif est sur une case cible / VS (sans règles automatiques)
   */
  plateauCible(pionId: string, joueurId?: string): void {
    if (this.phase !== 'plateau' || !this.actif) return;
    let ch = this.choixPlateau;
    if (!ch && !joueurId) {
      const c = this.quiz.plateau!.cases[this.positions.get(this.actif) || 0];
      if (c?.type === 'cible' && c.effet) ch = { type: 'cible', pion: this.actif, effet: c.effet, cibles: this.ciblesPossibles('cible', c.effet), fin: null };
      else if (c?.type === 'vs') ch = { type: 'vs', pion: this.actif, cibles: this.ciblesPossibles('vs'), fin: null };
    }
    if (!ch || ch.type === 'chemin' || !ch.cibles.includes(pionId)) return;
    if (joueurId) {
      const j = this.joueurs.get(joueurId);
      if (!j || this.pionDe(j) !== ch.pion) return;
    }
    this.arreterMinuteur();
    this.choixPlateau = null;
    if (ch.type === 'vs') { this.adversaire = pionId; return this.poserQuestionPlateau({}, true); }
    this.deplacerAuto(pionId, ch.effet!, ch.effet! > 0 ? 'bonus' : 'malus', (pas) => {
      if (this.quiz.plateau!.auto && !this.gagnant) this.minuter(DUREE_EFFET + pas * DUREE_UN_PAS, () => this.plateauTourSuivant());
    });
  }

  plateauDeplacer(pion: string, position: number) {
    if (!this.estPlateau || !['plateau', 'resultats', 'lobby'].includes(this.phase)) return;
    if (!this.pions().some((p) => p.id === pion)) return;
    const n = this.quiz.plateau!.cases.length;
    if (this.phase === 'plateau') { this.arreterMinuteur(); this.choixPlateau = null; }  // l'animateur reprend la main
    if (!Number.isFinite(position)) return;
    const depart = this.positions.get(pion) || 0;
    this.bouger(pion, this.circuit ? cheminCircuit(this.circuit, depart, position, this.voisins!) : cheminVers(depart, position, n));
    if (this.aleaDeclenche === pion) this.annoncerAlea(pion);
    this.verifierVictoire();
    this.changement();
  }

  /**
   * Double-clic de l'animateur sur une case (dé physique, déplacement à la main) : le pion y va case par case
   * (en boucle : toujours en avant) puis, avec les règles automatiques, la case décide de la suite.
   */
  plateauAller(pion: string, position: number) {
    if (!this.estPlateau || !['plateau', 'lobby'].includes(this.phase) || !Number.isFinite(position)) return;
    if (!this.pions().some((p) => p.id === pion)) return;
    this.arreterMinuteur();
    this.choixPlateau = null;
    if (this.phase === 'plateau') this.actif = pion;
    this.aleatoires.delete(pion);   // le déplacement du tour remplace le jet de dé (la case d'arrivée peut le remettre)
    const depart = this.positions.get(pion) || 0;
    const pas = this.bouger(pion, this.circuit ? cheminCircuit(this.circuit, depart, position, this.voisins!) : cheminVers(depart, position, this.quiz.plateau!.cases.length, this.boucle));
    if (this.aleaDeclenche === pion && !(this.phase === 'plateau' && this.quiz.plateau!.auto)) this.annoncerAlea(pion);
    this.verifierVictoire();
    if (this.phase === 'plateau' && this.quiz.plateau!.auto && pas && !this.gagnant) {
      this.de.valeur = this.de.valeur ?? pas;   // compte comme le déplacement du tour
      this.minuter(DUREE_PAS + pas * DUREE_UN_PAS, () => this.resoudreCase());
    }
    this.changement();
  }

  /** pose la question de la case ; adversaireChoisi = l'adversaire du duel vient d'être choisi (sinon on le demande) */
  poserQuestionPlateau(p: { questionId?: string | null }, adversaireChoisi = false): void {
    if (this.phase !== 'plateau' || !this.questions.length) return;
    let q: Question | undefined;
    const c = this.actif ? this.quiz.plateau!.cases[this.positions.get(this.actif) || 0] : undefined;
    // qui répond, selon la case
    let mode: ModeQuestionPlateau = 'actif';
    if (c?.type === 'tousRapide' || c?.type === 'tousBonnes') mode = c.type;
    else if (c?.type === 'blindtest' && c.qui && c.qui !== 'actif') mode = c.qui;
    else if (c?.type === 'vs' && this.actif) {
      const autres = this.ciblesPossibles('vs');
      if (autres.length) {
        if (!adversaireChoisi || !this.adversaire || !autres.includes(this.adversaire)) {
          if (this.quiz.plateau!.vsAdversaire === 'choix') { this.arreterMinuteur(); return this.demanderChoix('vs'); }
          this.adversaire = autres[randomInt(autres.length)];
        }
        mode = 'vs';
      }
    }
    if (mode !== 'vs') this.adversaire = null;
    this.modeQuestion = mode;
    this.choixPlateau = null;
    const niveauCase: Difficulte | undefined = estCaseQuestion(c?.type) ? c!.difficulte || 'moyen' : undefined;
    if (p.questionId) q = this.questions.find((x) => x.id === p.questionId);
    if (!q && c?.questionId) q = this.questions.find((x) => x.id === c.questionId);
    if (!q) {
      // au hasard, en respectant la difficulté de la case : d'abord une question pas encore posée de ce niveau,
      // sinon une de ce niveau déjà posée ; s'il n'y en a aucune de ce niveau, le niveau le plus proche
      // case blind test : un blind test ; les autres cases : jamais de blind test (s'il n'y a pas le bon genre, n'importe laquelle)
      const genre = (x: Question) => (c?.type === 'blindtest') === (x.type === 'blindtest');
      const sansDiapo = this.questions.filter((x) => x.type !== 'diapo');
      const jouables = sansDiapo.some(genre) ? sansDiapo.filter(genre) : sansDiapo;
      const libres = jouables.filter((x) => !this.posees.has(x.id));
      const niv = (x: Question) => x.difficulte || 'moyen';
      const ordre: Difficulte[] = niveauCase === 'facile' ? ['facile', 'moyen', 'difficile'] : niveauCase === 'difficile' ? ['difficile', 'moyen', 'facile'] : niveauCase ? ['moyen', 'facile', 'difficile'] : [];
      const candidats = ordre.flatMap((d) => [libres.filter((x) => niv(x) === d), jouables.filter((x) => niv(x) === d)]);
      const choix = [...candidats, libres, jouables, this.questions].find((l) => l.length)!;
      q = choix[randomInt(choix.length)];
    }
    this.difficulteEnCours = niveauCase || q.difficulte || 'moyen';
    this.posees.add(q.id);
    this.dernierResultatPlateau = null;
    this.poserQuestion(0, q);
  }

  /** objectif atteint ? Le gagnant est annoncé ; l'animateur choisit quand passer au podium. */
  private verifierVictoire() {
    if (!this.estPlateau || this.gagnant) return;
    const o = this.quiz.plateau!.objectif;
    const ps = this.pions();
    if (!ps.length) return;
    let g: PionPlateau | undefined;
    if (o.type === 'arrivee') {
      const fin = this.quiz.plateau!.cases.length - 1;
      const arrives = ps.filter((p) => p.position >= fin);
      g = arrives.find((p) => p.id === this.actif) || arrives.sort((a, b) => b.score - a.score)[0];
    } else if (o.type === 'points') {
      g = ps.filter((p) => p.score >= o.points).sort((a, b) => b.score - a.score)[0];
    } else if (ps.some((p) => p.tours >= o.tours)) {
      g = [...ps].sort((a, b) => this.ordrePlateau(a, b))[0];
    }
    if (g) this.gagnant = g.id;
  }

  /** ordre du classement plateau selon l'objectif ; le gagnant reste premier */
  private ordrePlateau(a: { id: string; position: number; score: number }, b: { id: string; position: number; score: number }) {
    if (this.gagnant && (a.id === this.gagnant) !== (b.id === this.gagnant)) return a.id === this.gagnant ? -1 : 1;
    const avance = (x: { id: string; position: number }) => (this.toursFaits.get(x.id) || 0) * 1000 + x.position;
    return this.quiz.plateau!.objectif.type === 'arrivee' ? b.position - a.position || b.score - a.score : b.score - a.score || avance(b) - avance(a);
  }

  private retourPlateau() {
    this.phase = 'plateau';
    this.finPhase = null;
    this.eligibles = null;
    this.modeQuestion = null;
    this.adversaire = null;
    this.de.valeur = null;
    this.de.manuel = false;
    this.changement();
    if (this.quiz.plateau!.auto && this.actif && !this.gagnant) {
      // déplacements dus à la question (récompense du gagnant, recul du perdant d'un duel), l'un après l'autre
      const r = this.dernierResultatPlateau;
      const mouvements = r && r.pion === this.actif ? r.mouvements.filter((m) => m.cases) : [];
      const enchainer = (i: number) => {
        if (this.gagnant) return;
        if (i >= mouvements.length) { this.dernierResultatPlateau = null; return this.plateauTourSuivant(); }
        const m = mouvements[i];
        this.deplacerAuto(m.pion, m.cases, m.cases > 0 ? 'recompense' : 'malus', (pas) => this.minuter(DUREE_EFFET + pas * DUREE_UN_PAS, () => enchainer(i + 1)));
      };
      this.minuter(DUREE_PAS, () => (mouvements.length ? enchainer(0) : this.plateauTourSuivant()));
    }
  }

  private casesVueCache: EtatPlateau['cases'] | null = null;
  private casesVue(): EtatPlateau['cases'] {
    return this.casesVueCache ||= this.quiz.plateau!.cases.map((c) => ({ type: c.type, effet: c.effet, libelle: c.libelle, aQuestion: !!c.questionId, difficulte: estCaseQuestion(c.type) ? c.difficulte || 'moyen' : undefined }));
  }

  private etatPlateau(): EtatPlateau | null {
    if (!this.estPlateau) return null;
    const pl = this.quiz.plateau!;
    const g = this.gagnant ? this.pions().find((p) => p.id === this.gagnant) : undefined;
    return {
      colonnes: pl.colonnes,
      circuit: this.circuit,
      cases: this.casesVue(),
      pions: this.pions(), actif: this.actif,
      de: { actif: pl.de.actif, faces: pl.de.faces, valeur: this.de.valeur, lancement: this.de.lancement, manuel: this.de.manuel },
      equipes: this.avecEquipes,
      dernierResultat: this.dernierResultatPlateau,
      choix: this.choixPlateau, vsAdversaire: pl.vsAdversaire,
      melange: this.melange, dernierTour: this.dernierTour,
      modeQuestion: this.enQuestion ? this.modeQuestion : null,
      adversaire: this.enQuestion ? this.adversaire : null,
      auto: pl.auto, evenement: this.evenement,
      objectif: pl.objectif, recompenses: pl.recompenses, tour: this.tour,
      gagnant: g ? { id: g.id, nom: g.nom, couleur: g.couleur } : null,
      difficulteEnCours: ['annonce', 'video', 'reponses', 'resultats'].includes(this.phase) ? this.difficulteEnCours : null
    };
  }

  /* ---------------- calculs pour l'affichage ---------------- */

  private publique(q: Question, index: number): QuestionPublique {
    const p: QuestionPublique = {
      index, total: this.estPlateau ? 0 : this.questions.length,
      type: q.type, texte: q.texte, description: q.description, media: q.type === 'blindtest' ? null : q.media || null,
      temps: q.temps, points: q.points, chronoApresVideo: !!q.chronoApresVideo && q.media?.type === 'youtube' && q.type !== 'blindtest'
    };
    if (q.musique && q.type !== 'blindtest') p.musique = q.musique;
    if (q.son) p.son = q.son;
    if (q.reponses && (q.type !== 'blindtest' || aDesChoix(q))) p.reponses = q.reponses.map((r) => r.texte);
    if (q.type === 'blindtest' && q.blindtest?.source) {
      const b = q.blindtest;
      p.blindtest = { source: b.source!, debut: b.debut, duree: b.duree, mode: b.mode, deviner: b.deviner };
    }
    if (q.type === 'quiz' && q.multiple) { p.multiple = true; p.nbAttendu = (q.reponses || []).filter((r) => r.correcte).length; }
    if (q.curseur) p.curseur = { min: q.curseur.min, max: q.curseur.max, pas: q.curseur.pas, unite: q.curseur.unite };
    if (this.puzzleMelange) p.elements = this.puzzleMelange;
    return p;
  }

  private calculerCorrection(q: Question): Correction | null {
    switch (q.type) {
      case 'quiz': case 'vraifaux': return { bonnes: (q.reponses || []).map((r, i) => (r.correcte ? i : -1)).filter((i) => i >= 0) };
      case 'texte': return { acceptees: q.acceptees };
      case 'curseur': return { bonne: q.curseur!.bonne, tolerance: q.curseur!.tolerance };
      case 'puzzle': return { ordre: q.elements };
      case 'blindtest': {
        const b = q.blindtest!;
        const c: Correction = { blindtest: { titre: b.titre, artiste: b.artiste, pochette: b.pochette } };
        if (b.mode === 'qcm') c.bonnes = (q.reponses || []).map((r, i) => (r.correcte ? i : -1)).filter((i) => i >= 0);
        return c;
      }
      default: return null;
    }
  }

  private calculerStats(q: Question): Statistiques {
    const reps = [...this.joueurs.values()].map((j) => j.reponses.get(this.numero)).filter(Boolean) as ReponseEnregistree[];
    const s: Statistiques = { nbReponses: reps.length, nbCorrectes: reps.filter((r) => r.correcte).length };
    if (aDesChoix(q)) {
      s.repartition = (q.reponses || []).map(() => 0);
      for (const r of reps) for (const i of r.reponse as number[]) s.repartition[i]++;
    } else if (q.type === 'blindtest' && q.blindtest?.mode === 'libre') {
      const g = new Map<string, { texte: string; n: number; correcte: boolean }>();
      for (const r of reps) {
        const t = this.texteReponse(q, r.reponse);
        const e = g.get(t.toLowerCase()) || { texte: t, n: 0, correcte: !!r.correcte };
        e.n++;
        g.set(t.toLowerCase(), e);
      }
      s.textes = [...g.values()].sort((a, b) => b.n - a.n).slice(0, 60);
    } else if (q.type === 'texte' || q.type === 'nuage') {
      const g = new Map<string, { texte: string; n: number; correcte: boolean; formes: Map<string, number> }>();
      for (const r of reps) {
        const brut = String(r.reponse).trim();
        const k = normaliserTexte(brut) || brut.toLowerCase();
        const e = g.get(k) || { texte: brut, n: 0, correcte: !!r.correcte, formes: new Map() };
        e.n++;
        e.formes.set(brut, (e.formes.get(brut) || 0) + 1);
        g.set(k, e);
      }
      s.textes = [...g.values()].map((e) => ({
        texte: [...e.formes.entries()].sort((a, b) => b[1] - a[1])[0][0], n: e.n, correcte: e.correcte
      })).sort((a, b) => b.n - a.n).slice(0, 60);
    } else if (q.type === 'curseur') {
      const m = new Map<number, number>();
      for (const r of reps) m.set(r.reponse as number, (m.get(r.reponse as number) || 0) + 1);
      s.valeurs = [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => a.v - b.v);
    } else if (q.type === 'puzzle') s.puzzleOk = s.nbCorrectes;
    return s;
  }

  classement(): LigneClassement[] {
    if (this.cache?.cl) return this.cache.cl;
    const cl = this.calculerClassement();
    if (this.cache) this.cache.cl = cl;
    return cl;
  }
  private calculerClassement(): LigneClassement[] {
    const t = [...this.joueurs.values()].sort((a, b) => b.score - a.score || a.pseudo.localeCompare(b.pseudo));
    let rang = 0, dernier = NaN;
    return t.map((j, i) => {
      if (j.score !== dernier) { rang = i + 1; dernier = j.score; }
      return {
        id: j.id, nom: j.pseudo, score: j.score, rang, couleur: j.couleur, serie: j.serie,
        ancienRang: this.rangsAvant.get(j.id), gain: this.gainsDerniere.get(j.id) || 0
      };
    });
  }

  classementEquipes(): LigneClassement[] {
    if (!this.avecEquipes) return [];
    // plateau : d'abord la position sur le plateau, puis le score
    const t = [...this.pions()].sort((a, b) => this.ordrePlateau(a, b));
    let rang = 0, cle = '';
    return t.map((p, i) => {
      const c = p.position + ':' + p.score;
      if (c !== cle) { rang = i + 1; cle = c; }
      return { id: p.id, nom: p.nom, score: p.score, rang, couleur: p.couleur, ancienRang: this.rangsAvantEquipes.get(p.id) };
    });
  }

  /** podium plateau sans équipes : position d'abord, score ensuite */
  private classementPodium(): LigneClassement[] {
    if (!this.estPlateau || this.avecEquipes) return this.classement();
    const c = this.classement().map((l) => ({ ...l }));
    const pos = (id: string) => this.positions.get(id) || 0;
    c.sort((a, b) => this.ordrePlateau({ id: a.id, position: pos(a.id), score: a.score }, { id: b.id, position: pos(b.id), score: b.score }));
    let rang = 0, cle = '';
    c.forEach((l, i) => { const k = pos(l.id) + ':' + l.score; if (k !== cle) { rang = i + 1; cle = k; } l.rang = rang; });
    return c;
  }

  vueHote(urlJoueur?: string): VueHote {
    const enCours = this.phase === 'reponses' || this.phase === 'video' || this.phase === 'annonce';
    const montreClassement = this.phase === 'classement' || this.phase === 'podium' || this.phase === 'fin' || this.phase === 'plateau' || this.phase === 'resultats';
    const cl = this.phase === 'podium' || this.phase === 'fin' ? this.classementPodium() : this.classement();
    return {
      pin: this.pin, quizId: this.quiz.id, titre: this.quiz.titre, mode: this.quiz.mode,
      phase: this.phase, pause: this.pause, maintenant: Date.now(),
      finPhase: this.finPhase, dureePhase: this.dureePhase, restantPause: this.restantPause,
      joueurs: [...this.joueurs.values()].map((j) => ({
        id: j.id, pseudo: j.pseudo, connecte: j.connecte, equipe: j.equipe,
        a_repondu: enCours ? j.reponses.has(this.numero) : undefined
      })),
      nbConnectes: [...this.joueurs.values()].filter((j) => j.connecte).length,
      question: this.phase === 'lobby' || this.phase === 'plateau' || this.phase === 'podium' || this.phase === 'fin' ? null : this.questionPublique,
      nbReponses: this.nbReponses(),
      correction: this.phase === 'resultats' ? this.correction : null,
      stats: this.phase === 'resultats' ? this.stats : null,
      classement: montreClassement ? (this.phase === 'podium' || this.phase === 'fin' ? cl : cl.slice(0, this.phase === 'plateau' ? 8 : 5)) : undefined,
      classementEquipes: this.avecEquipes ? this.classementEquipes() : undefined,
      plateau: this.etatPlateau(),
      options: this.options,
      equipes: this.avecEquipes ? this.equipes : null,
      derniereQuestion: this.estDerniere(),
      urlJoueur,
      rapport: this.rapport,
      blindtest: this.etatBlindTest()
    };
  }

  private etatBlindTest(): EtatBlindTestHote | null {
    const q = this.question;
    if (q?.type !== 'blindtest' || !q.blindtest || !['annonce', 'reponses', 'resultats', 'classement'].includes(this.phase)) return null;
    const ligne = (b: Buzz): LigneBuzz => ({ id: b.id, pseudo: this.joueurs.get(b.id)?.pseudo ?? '?', rang: b.rang, delaiMs: b.t });
    const v = this.buzz.valide;
    const gagnant = v ? this.joueurs.get(v.id) : undefined;
    return {
      lecture: this.lectureExtrait,
      file: this.buzz.file.map(ligne),
      refuses: this.buzz.refuses.map(ligne),
      gagnant: v && gagnant ? { pseudo: gagnant.pseudo, titre: v.titre, artiste: v.artiste, points: gagnant.reponses.get(this.numero)?.points ?? 0 } : null,
      main: !!this.buzz.main,
      restant: this.restantMain,
      pauseAudio: q.blindtest.buzzer.pauseAudio,
      attendu: q.blindtest.mode === 'buzzer' ? { titre: q.blindtest.titre, artiste: q.blindtest.artiste } : undefined
    };
  }

  vueJoueur(id: string): VueJoueur | null {
    const j = this.joueurs.get(id);
    if (!j) return null;
    const cl = this.phase === 'podium' || this.phase === 'fin' ? this.classementPodium() : this.classement();
    const moi = cl.findIndex((l) => l.id === id);
    const ligne = cl[moi];
    const q = this.questionPublique;
    const eq = j.equipe ? this.equipes.find((e) => e.id === j.equipe) : null;
    const v: VueJoueur = {
      pin: this.pin, pseudo: j.pseudo, phase: this.phase, pause: this.pause,
      maintenant: Date.now(), finPhase: this.finPhase,
      equipe: eq ? { nom: eq.nom, couleur: eq.couleur } : null,
      score: j.score, rang: ligne?.rang ?? 0, nbJoueurs: this.joueurs.size,
      aRepondu: j.reponses.has(this.numero),
      question: null, resultat: null
    };
    if (q && ['annonce', 'video', 'reponses', 'resultats', 'classement'].includes(this.phase)) {
      const eligible = this.estEligible(id);
      const pionActif = this.pions().find((p) => p.id === this.actif);
      const pionAdv = this.modeQuestion === 'vs' && this.adversaire ? this.pions().find((p) => p.id === this.adversaire) : undefined;
      v.question = {
        index: q.index, total: q.total, type: q.type,
        nbChoix: q.reponses?.length, multiple: q.multiple, nbAttendu: q.nbAttendu,
        curseur: q.curseur, elements: q.elements,
        peutRepondre: eligible && this.phase === 'reponses',
        pourQui: !eligible ? (pionAdv && pionActif ? `${pionActif.nom} / ${pionAdv.nom}` : pionActif?.nom) : undefined,
        blindtest: q.blindtest ? { mode: q.blindtest.mode, deviner: q.blindtest.deviner, tempsMs: q.temps * 1000 } : undefined
      };
      if (this.estBuzzer && this.phase === 'reponses') {
        const main = this.buzz.main;
        const attente = this.buzz.attente(id);
        v.buzz = {
          rang: this.buzz.position(id), refuse: this.buzz.estElimine(id),
          rate: this.buzz.avecRelance && this.buzz.estRefuse(id) ? this.buzz.nbRefus(id) : 0,
          attente: attente > 0 ? attente : 0,
          peutBuzzer: eligible && !this.pause && this.buzz.peutBuzzer(id),
          main: main ? this.joueurs.get(main.id)?.pseudo ?? null : null
        };
      }
    }
    if ((this.phase === 'resultats' || this.phase === 'classement' || this.phase === 'plateau') && j.resultat) {
      const devant = moi > 0 ? cl.slice(0, moi).reverse().find((l) => l.score > j.score) : undefined;
      v.resultat = { ...j.resultat, ecartAvecSuivant: devant ? devant.score - j.score : null, rangSuivant: devant ? devant.rang : null };
    }
    if (this.estPlateau) {
      const monPion = this.avecEquipes ? j.equipe : j.id;
      const pions = this.pions();
      const pa = pions.find((p) => p.id === this.actif);
      v.plateau = {
        position: monPion ? this.positions.get(monPion) || 0 : 0,
        nbCases: this.quiz.plateau!.cases.length,
        actif: !!monPion && monPion === this.actif, nomActif: pa?.nom,
        gagnant: this.gagnant ? pions.find((p) => p.id === this.gagnant)?.nom : null,
        difficulte: ['annonce', 'video', 'reponses', 'resultats'].includes(this.phase) ? this.difficulteEnCours : null,
        colonnes: this.quiz.plateau!.colonnes, circuit: this.circuit, cases: this.casesVue(), pions, monPion: monPion || null, actifId: this.actif,
        boucle: this.boucle, forme: j.forme, melange: this.melange?.id, dernierTour: this.dernierTour,
        de: { actif: this.quiz.plateau!.de.actif, faces: this.quiz.plateau!.de.faces, valeur: this.de.valeur, lancement: this.de.lancement, manuel: this.de.manuel },
        peutLancer: this.peutLancer(monPion),
        choix: this.choixPlateau ? { ...this.choixPlateau, moi: !!monPion && monPion === this.choixPlateau.pion, nomPion: pions.find((x) => x.id === this.choixPlateau!.pion)?.nom || '' } : null,
        duel: this.enQuestion && this.modeQuestion === 'vs' && this.actif && this.adversaire ? { a: this.actif, b: this.adversaire } : null
      };
    }
    return v;
  }

  /* ---------------- rapport ---------------- */

  creerRapport(): Rapport {
    const cl = this.classementPodium();
    const rangDe = new Map(cl.map((l) => [l.id, l.rang]));
    const nomEquipe = (id: string | null) => (id ? this.equipes.find((e) => e.id === id)?.nom : undefined);
    return {
      format: 'kapout/rapport/1',
      quizId: this.quiz.id, quizTitre: this.quiz.titre, mode: this.quiz.mode,
      debut: this.debut, fin: this.fin || Date.now(), pin: this.pin,
      joueurs: [...this.joueurs.values()].map((j) => ({
        pseudo: j.pseudo, equipe: nomEquipe(j.equipe), score: j.score, rang: rangDe.get(j.id) || 0, bonnes: j.bonnes, repondues: j.repondues
      })).sort((a, b) => a.rang - b.rang),
      questions: this.historique.map((h, k) => {
        const reps = h.eligibles.map((id) => ({ j: this.joueurs.get(id), r: this.joueurs.get(id)?.reponses.get(h.numero) })).filter((x) => x.j);
        const avecBonne = estCorrecte(h.question, null) !== null;
        const nbRep = reps.filter((x) => x.r).length;
        const nbOk = reps.filter((x) => x.r?.correcte).length;
        return {
          index: k + 1, type: h.question.type, texte: h.question.texte, pointsMode: h.question.points,
          nbReponses: nbRep, nbCorrectes: nbOk,
          tauxReussite: avecBonne && reps.length ? Math.round((nbOk / reps.length) * 100) : null,
          reponses: reps.map((x) => ({
            joueur: x.j!.pseudo, reponse: x.r ? this.texteReponse(h.question, x.r.reponse) : null,
            correcte: x.r ? x.r.correcte : avecBonne ? false : null, points: x.r ? x.r.points + x.r.bonus : 0, tempsMs: x.r ? x.r.tempsMs : null
          }))
        };
      }),
      equipes: this.avecEquipes ? this.pions().map((p) => ({ nom: p.nom, score: p.score, position: p.position })) : undefined
    };
  }

  private texteReponse(q: Question, r: ReponseJoueur): string {
    if (q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage') return (r as number[]).map((i) => q.reponses?.[i]?.texte ?? '?').join(' + ');
    if (q.type === 'puzzle') return (r as number[]).map((i) => q.elements?.[i] ?? '?').join(' > ');
    if (q.type === 'curseur') return String(r) + (q.curseur?.unite ? ' ' + q.curseur.unite : '');
    if (q.type === 'blindtest') {
      if (Array.isArray(r)) return r.map((i) => q.reponses?.[i]?.texte ?? '?').join(' + ');
      if (r && typeof r === 'object') return [(r as ReponseBlindTest).titre, (r as ReponseBlindTest).artiste].filter(Boolean).join(' — ');
      return 'Buzz';
    }
    return String(r);
  }
}
