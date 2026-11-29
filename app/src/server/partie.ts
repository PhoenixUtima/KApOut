// KApOut — une partie en cours (machine à états), sans rien savoir du réseau.
// lobby → annonce → (video) → reponses → resultats → classement → … → podium → fin
// Mode plateau : lobby → plateau → annonce → … → resultats → plateau → … → podium
// Le serveur fait autorité : temps de réponse mesuré ici (horloge serveur), une seule réponse par joueur et par question.
import { randomBytes, randomInt } from 'crypto';
import {
  type Quiz, type Question, type Phase, type VueHote, type VueJoueur, type OptionsPartie, type LigneClassement,
  type Statistiques, type Correction, type QuestionPublique, type ReponseJoueur, type Rapport, type EtatPlateau,
  type Equipe, type PionPlateau, type Difficulte,
  pointsReponse, bonusSerie, comptePoints, estCorrecte, nettoyerReponse, questionJouable, problemesQuestion,
  normaliserTexte, nettoyerPseudo, pseudoInjurieux, COULEURS_PIONS, MOTS_INTERDITS_DEFAUT, PLAYLISTS, DUREES_AUTO,
  deplacement, cheminVers, estFormePion, DUREE_UN_PAS, type FormePion, type ReponseBlindTest, type EtatBlindTestHote, type LigneBuzz,
  aDesChoix, aDeviner, evaluerLibre, pointsBuzzer } from '@kapout/shared';
import { FileBuzz, type Buzz } from './buzzer';

export const DUREE_ANNONCE = 5000;
export const MAX_JOUEURS = 500;

type Detail = { titre: boolean | null; artiste: boolean | null };
interface ReponseEnregistree {
  reponse: ReponseJoueur; tempsMs: number; correcte: boolean | null; points: number; bonus: number;
  /** blind test : titre / artiste trouvés */
  detail?: Detail | null;
  /** blind test en mode buzzer : rang d'arrivée du buzz et part des points accordée par l'animateur (0 = refusé) */
  buzz?: { rang: number; fraction: number };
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

const DUREE_DE = 1600, DUREE_DE_MANUEL = 500, DUREE_PAS = 1300, DUREE_EFFET = 2400;  // règles automatiques du plateau (ms)
export const OPTIONS_DEFAUT: OptionsPartie = { questionsAleatoires: false, reponsesAleatoires: true, enchainementAuto: true, dureeAuto: 10, musique: true, playlist: 'melange' };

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
  }

  get estPlateau() { return this.quiz.mode === 'plateau' && !!this.quiz.plateau; }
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
    this.buzz.vider(); this.lectureExtrait = 0; this.restantMain = null;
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
    if (!this.estPlateau || this.quiz.plateau!.quiRepond === 'tous' || !this.actif) return null;
    if (this.avecEquipes) return new Set([...this.joueurs.values()].filter((j) => j.equipe === this.actif).map((j) => j.id));
    return new Set([this.actif]);
  }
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
      // buzzer : la carte se termine quand tout le monde a été refusé (ou par validation / fin du temps)
      if (att.length > 0 && !this.buzz.main && att.every((j) => this.buzz.estRefuse(j.id))) this.terminerQuestion();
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
    if (rang == null) return { erreur: 'dejaBuzze' };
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
    if (!this.estBuzzer || this.phase !== 'reponses' || !this.buzz.refuser()) return;
    if (!this.buzz.main) this.rendreMain();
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
        const b = rep.buzz!;
        if (b.fraction <= 0) return { correcte: false, points: -q.blindtest.buzzer.penalite, detail: rep.detail };
        return { correcte: true, points: pointsBuzzer(q.blindtest, b.rang, b.fraction, q.points), detail: rep.detail };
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
      if (j) j.reponses.set(this.numero, { reponse: 'buzz', tempsMs: b.t, correcte: null, points: 0, bonus: 0, buzz: { rang: b.rang, fraction }, detail });
    };
    const v = this.buzz.valide;
    if (v) ajouter(v, v.fraction, { titre: v.titre, artiste: v.artiste });
    for (const b of this.buzz.refuses) ajouter(b, 0, null);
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
            rep.points = Math.max(n.points, -j.score);   // pénalité du buzzer : le score ne descend pas sous 0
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
    if (this.estPlateau && this.actif) {
      const correcte = this.resultatDuPion(this.actif);
      const d = this.difficulteEnCours;
      this.dernierResultatPlateau = { pion: this.actif, correcte, difficulte: d, cases: correcte ? this.quiz.plateau!.recompenses[d].cases : 0 };
    }
    if (this.estPlateau) this.verifierVictoire();
    this.phase = 'resultats';
    this.finPhase = null; this.dureePhase = null;
    this.programmerAuto();
    this.changement();
  }

  /** plateau : le pion a-t-il bien répondu ? (équipe : au moins la moitié des membres) */
  private resultatDuPion(pion: string): boolean | null {
    if (estCorrecte(this.question!, null) === null) return null;
    const membres = this.avecEquipes ? [...this.joueurs.values()].filter((j) => j.equipe === pion) : [this.joueurs.get(pion)].filter(Boolean) as Joueur[];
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
  private infosPion(id: string) { return { tours: this.toursFaits.get(id) || 0, trajet: this.trajets.get(id) || null }; }

  /** le joueur choisit la forme de son pion (en équipe : la forme de l'équipe = le dernier choix d'un membre) */
  choisirPion(id: string, forme: unknown) {
    const j = this.joueurs.get(id);
    if (!j || !estFormePion(forme) || this.phase === 'fin') return;
    j.forme = forme;
    if (j.equipe) this.formesEquipes.set(j.equipe, forme);
    this.changement();
  }

  get boucle() { return this.quiz.plateau?.objectif.type === 'tours'; }

  /** déplace un pion le long du chemin (case par case) ; renvoie le nombre de cases parcourues */
  private bouger(pion: string, d: { cases: number[]; arrivee: number; tours: number }): number {
    this.positions.set(pion, d.arrivee);
    if (d.tours) this.toursFaits.set(pion, (this.toursFaits.get(pion) || 0) + d.tours);
    if (d.cases.length) this.trajets.set(pion, { id: ++this.numTrajet, cases: d.cases });
    return d.cases.length;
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
    this.de.valeur = null;
    this.de.manuel = false;
    this.changement();
  }

  plateauTourSuivant() {
    if (this.phase !== 'plateau') return;
    this.arreterMinuteur();
    const ps = this.pions();
    if (!ps.length) return;
    const i = ps.findIndex((p) => p.id === this.actif);
    if (i >= 0 && i + 1 >= ps.length) this.tour++;
    this.actif = ps[(i + 1) % ps.length].id;
    this.verifierVictoire();
    this.de.valeur = null;
    this.de.manuel = false;
    this.dernierResultatPlateau = null;
    this.changement();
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
        const pas = this.deplacerAuto(pion, v, 'de');
        if (!this.gagnant) this.minuter(DUREE_PAS + pas * DUREE_UN_PAS, () => this.resoudreCase());
      });
    }
    this.changement();
    return this.de.valeur;
  }

  /** règles automatiques : déplace le pion (case par case) et affiche l'effet ; renvoie le nombre de cases parcourues */
  private deplacerAuto(pion: string, n: number, type: 'bonus' | 'malus' | 'recompense' | 'de'): number {
    const pl = this.quiz.plateau!;
    const pas = this.bouger(pion, deplacement(this.positions.get(pion) || 0, n, pl.cases.length, { exacte: pl.objectif.arriveeExacte, boucle: this.boucle }));
    this.evenement = { id: (this.evenement?.id || 0) + 1, pion, type, cases: n };
    this.verifierVictoire();
    this.changement();
    return pas;
  }

  /** règles automatiques : la case d'arrivée décide de la suite */
  private resoudreCase() {
    if (this.phase !== 'plateau' || !this.actif || this.gagnant) return;
    const c = this.quiz.plateau!.cases[this.positions.get(this.actif) || 0];
    if (c?.type === 'question' && this.questions.length) return this.poserQuestionPlateau({});
    if ((c?.type === 'bonus' || c?.type === 'malus') && c.effet) {
      const pion = this.actif;
      const pas = this.deplacerAuto(pion, c.type === 'bonus' ? Math.abs(c.effet) : -Math.abs(c.effet), c.type);
      if (!this.gagnant) this.minuter(DUREE_EFFET + pas * DUREE_UN_PAS, () => this.plateauTourSuivant());
      return;
    }
    this.minuter(DUREE_PAS, () => this.plateauTourSuivant());
  }

  plateauDeplacer(pion: string, position: number) {
    if (!this.estPlateau || !['plateau', 'resultats', 'lobby'].includes(this.phase)) return;
    if (!this.pions().some((p) => p.id === pion)) return;
    const n = this.quiz.plateau!.cases.length;
    if (this.phase === 'plateau') this.arreterMinuteur();  // l'animateur reprend la main
    if (!Number.isFinite(position)) return;
    this.bouger(pion, cheminVers(this.positions.get(pion) || 0, position, n));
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
    if (this.phase === 'plateau') this.actif = pion;
    const pas = this.bouger(pion, cheminVers(this.positions.get(pion) || 0, position, this.quiz.plateau!.cases.length, this.boucle));
    this.verifierVictoire();
    if (this.phase === 'plateau' && this.quiz.plateau!.auto && pas && !this.gagnant) {
      this.de.valeur = this.de.valeur ?? pas;   // compte comme le déplacement du tour
      this.minuter(DUREE_PAS + pas * DUREE_UN_PAS, () => this.resoudreCase());
    }
    this.changement();
  }

  poserQuestionPlateau(p: { questionId?: string | null }) {
    if (this.phase !== 'plateau' || !this.questions.length) return;
    let q: Question | undefined;
    const c = this.actif ? this.quiz.plateau!.cases[this.positions.get(this.actif) || 0] : undefined;
    const niveauCase: Difficulte | undefined = c?.type === 'question' ? c.difficulte || 'moyen' : undefined;
    if (p.questionId) q = this.questions.find((x) => x.id === p.questionId);
    if (!q && c?.questionId) q = this.questions.find((x) => x.id === c.questionId);
    if (!q) {
      // au hasard, en respectant la difficulté de la case : d'abord une question pas encore posée de ce niveau,
      // sinon une de ce niveau déjà posée ; s'il n'y en a aucune de ce niveau, le niveau le plus proche
      const jouables = this.questions.filter((x) => x.type !== 'diapo');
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
    this.de.valeur = null;
    this.de.manuel = false;
    this.changement();
    if (this.quiz.plateau!.auto && this.actif && !this.gagnant) {
      const r = this.dernierResultatPlateau;
      if (r && r.pion === this.actif && r.correcte && r.cases > 0) {
        const pion = this.actif;
        this.minuter(DUREE_PAS, () => {
          const pas = this.deplacerAuto(pion, r.cases, 'recompense');
          this.dernierResultatPlateau = null;
          if (!this.gagnant) this.minuter(DUREE_EFFET + pas * DUREE_UN_PAS, () => this.plateauTourSuivant());
        });
      } else this.minuter(DUREE_PAS, () => this.plateauTourSuivant());
    }
  }

  private casesVueCache: EtatPlateau['cases'] | null = null;
  private casesVue(): EtatPlateau['cases'] {
    return this.casesVueCache ||= this.quiz.plateau!.cases.map((c) => ({ type: c.type, effet: c.effet, libelle: c.libelle, aQuestion: !!c.questionId, difficulte: c.type === 'question' ? c.difficulte || 'moyen' : undefined }));
  }

  private etatPlateau(): EtatPlateau | null {
    if (!this.estPlateau) return null;
    const pl = this.quiz.plateau!;
    const g = this.gagnant ? this.pions().find((p) => p.id === this.gagnant) : undefined;
    return {
      colonnes: pl.colonnes,
      cases: this.casesVue(),
      pions: this.pions(), actif: this.actif,
      de: { actif: pl.de.actif, faces: pl.de.faces, valeur: this.de.valeur, lancement: this.de.lancement, manuel: this.de.manuel },
      quiRepond: pl.quiRepond, equipes: this.avecEquipes,
      dernierResultat: this.dernierResultatPlateau,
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
      v.question = {
        index: q.index, total: q.total, type: q.type,
        nbChoix: q.reponses?.length, multiple: q.multiple, nbAttendu: q.nbAttendu,
        curseur: q.curseur, elements: q.elements,
        peutRepondre: eligible && this.phase === 'reponses',
        pourQui: !eligible ? pionActif?.nom : undefined,
        blindtest: q.blindtest ? { mode: q.blindtest.mode, deviner: q.blindtest.deviner, tempsMs: q.temps * 1000 } : undefined
      };
      if (this.estBuzzer && this.phase === 'reponses') {
        const main = this.buzz.main;
        v.buzz = {
          rang: this.buzz.position(id), refuse: this.buzz.estRefuse(id),
          peutBuzzer: eligible && !this.pause && !this.buzz.aBuzze(id),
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
        colonnes: this.quiz.plateau!.colonnes, cases: this.casesVue(), pions, monPion: monPion || null, actifId: this.actif,
        boucle: this.boucle, forme: j.forme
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
