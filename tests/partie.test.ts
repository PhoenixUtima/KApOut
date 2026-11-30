import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Partie, DUREE_ANNONCE, DUREE_DE, OPTIONS_DEFAUT } from '../app/src/server/partie';
// la plupart des tests répondent « réponse n°0 = la bonne » : ordre fixe ici, le mélange a ses propres tests
OPTIONS_DEFAUT.reponsesAleatoires = false;
const DUREE_AUTO = 10000;
import { nouveauQuiz, nouvelleQuestion, adapterType, plateauParDefaut, DUREE_UN_PAS, changerObjectif, voisinsCircuit, casesAtteignables, type Quiz, type Question, type Rapport, type TypeCase, type CasePlateau } from '@kapout/shared';

function q(texte: string, bonnes: number[] = [0], temps = 20, extra: Partial<Question> = {}): Question {
  return {
    ...nouvelleQuestion('quiz'), texte, temps,
    reponses: ['A', 'B', 'C', 'D'].map((t, i) => ({ texte: t, correcte: bonnes.includes(i) })), ...extra
  };
}
function quiz(questions: Question[], mode: Quiz['mode'] = 'classique'): Quiz {
  return { ...nouveauQuiz('Test', mode), questions };
}

let notifs = 0;
let rapports: Rapport[] = [];
const deps = () => ({ notifier: () => { notifs++; }, enregistrerRapport: (r: Rapport) => { rapports.push(r); return 'r.json'; } });

beforeEach(() => { vi.useFakeTimers(); notifs = 0; rapports = []; });
afterEach(() => { vi.useRealTimers(); });

describe('machine à états (mode classique)', () => {
  it('déroulé complet : lobby → annonce → réponses → résultats → classement → … → podium → fin', () => {
    const p = new Partie('123456', quiz([q('Q1'), q('Q2')]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(p.phase).toBe('lobby');
    p.demarrer();
    expect(p.phase).toBe('annonce');
    expect(p.repondre(a.joueur.id, 0, [0])).toBe('tropTard'); // pas encore le droit de répondre
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.phase).toBe('reponses');
    vi.advanceTimersByTime(2000);
    expect(p.repondre(a.joueur.id, 0, [0])).toBeNull();
    expect(p.repondre(a.joueur.id, 0, [1])).toBe('dejaRepondu'); // une seule réponse
    expect(p.phase).toBe('reponses');
    vi.advanceTimersByTime(8000);
    expect(p.repondre(b.joueur.id, 0, [1])).toBeNull();
    // tout le monde a répondu : fin automatique
    expect(p.phase).toBe('resultats');
    expect(a.joueur.score).toBe(Math.round(1000 * (1 - (2000 / 20000) / 2)));
    expect(b.joueur.score).toBe(0);
    expect(p.vueHote().stats?.repartition).toEqual([1, 1, 0, 0]);
    expect(p.vueHote().correction?.bonnes).toEqual([0]);
    p.suivant();
    expect(p.phase).toBe('classement');
    expect(p.vueHote().classement?.[0].nom).toBe('Alice');
    p.suivant();
    expect(p.phase).toBe('annonce');
    expect(p.numero).toBe(1);
    vi.advanceTimersByTime(DUREE_ANNONCE + 20000); // personne ne répond : fin du temps
    expect(p.phase).toBe('resultats');
    expect(p.estDerniere()).toBe(true);
    p.suivant();
    expect(p.phase).toBe('podium');
    expect(rapports).toHaveLength(1);
    expect(rapports[0].questions).toHaveLength(2);
    expect(rapports[0].joueurs[0].pseudo).toBe('Alice');
    p.suivant();
    expect(p.phase).toBe('fin');
  });

  it('le temps est mesuré par le serveur et la série donne un bonus', () => {
    const p = new Partie('1', quiz([q('Q1'), q('Q2'), q('Q3')]), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(DUREE_ANNONCE);
      vi.advanceTimersByTime(0);
      expect(p.repondre(a.joueur.id, i, [0])).toBeNull(); // réponse immédiate = 1000 pts
      expect(p.phase).toBe('resultats');
      if (i < 2) { p.suivant(); p.suivant(); }
    }
    // 1000 + (1000+100) + (1000+200)
    expect(a.joueur.score).toBe(3300);
    expect(a.joueur.serie).toBe(3);
  });

  it('une mauvaise réponse ou une absence remet la série à zéro ; double points', () => {
    const p = new Partie('1', quiz([q('Q1'), q('Q2', [0], 20, { points: 'double' }), q('Q3')]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, 0, [0]); p.repondre(b.joueur.id, 0, [0]);
    p.suivant(); p.suivant(); vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, 1, [2]); p.repondre(b.joueur.id, 1, [0]);
    expect(a.joueur.serie).toBe(0);
    expect(b.joueur.serie).toBe(2);
    expect(b.joueur.score).toBe(1000 + 2000 + 100);
  });

  it('réponses multiples : points seulement si la sélection est exacte', () => {
    const p = new Partie('1', quiz([q('Q1', [0, 2], 20, { multiple: true })]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, 0, [2, 0]);
    p.repondre(b.joueur.id, 0, [0]);
    expect(a.joueur.score).toBe(1000);
    expect(b.joueur.score).toBe(0);
  });

  it('pause : le chrono s’arrête et la pause ne compte pas dans le temps de réponse', () => {
    const p = new Partie('1', quiz([q('Q1')]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    vi.advanceTimersByTime(4000);
    p.mettreEnPause(true);
    expect(p.repondre(a.joueur.id, 0, [0])).toBe('tropTard');
    vi.advanceTimersByTime(60000);
    expect(p.phase).toBe('reponses');
    p.mettreEnPause(false);
    p.repondre(a.joueur.id, 0, [0]);
    expect(a.joueur.reponses.get(0)?.tempsMs).toBe(4000);
    vi.advanceTimersByTime(16000);
    expect(p.phase).toBe('resultats');
  });

  it('« Passer » termine la question ; « Terminer » va au podium', () => {
    const p = new Partie('1', quiz([q('Q1'), q('Q2'), q('Q3')]), deps());
    p.rejoindre('Alice');
    p.demarrer();
    p.passer();
    expect(p.phase).toBe('reponses');
    p.passer();
    expect(p.phase).toBe('resultats');
    p.terminer();
    expect(p.phase).toBe('podium');
  });

  it('pseudos : doublons, trop courts et injurieux refusés', () => {
    const p = new Partie('1', quiz([q('Q1')]), deps());
    expect(p.rejoindre('Alice').ok).toBe(true);
    expect(p.rejoindre(' alicé ')).toEqual({ ok: false, erreur: 'pseudoPris' });
    expect(p.rejoindre('A')).toEqual({ ok: false, erreur: 'pseudoCourt' });
    expect(p.rejoindre('connard')).toEqual({ ok: false, erreur: 'pseudoRefuse' });
  });

  it('exclusion et reconnexion par jeton', () => {
    const p = new Partie('1', quiz([q('Q1')]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.deconnecte(a.joueur.id);
    expect(p.joueurs.get(a.joueur.id)?.connecte).toBe(false);
    expect(p.reprendre(a.joueur.token)?.id).toBe(a.joueur.id);
    expect(p.exclure(b.joueur.id)).toBe(true);
    expect(p.reprendre(b.joueur.token)).toBeNull();
    expect(p.joueurs.size).toBe(1);
  });

  it('un joueur déconnecté ne bloque pas la fin anticipée', () => {
    const p = new Partie('1', quiz([q('Q1')]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, 0, [0]);
    expect(p.phase).toBe('reponses');
    p.deconnecte(b.joueur.id);
    expect(p.phase).toBe('resultats');
  });

  it('vidéo « chrono après la vidéo » : attend la fin de la vidéo', () => {
    const p = new Partie('1', quiz([q('Q1', [0], 20, { media: { type: 'youtube', id: 'dQw4w9WgXcQ', debut: 0, fin: 30 }, chronoApresVideo: true })]), deps());
    p.rejoindre('Alice');
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.phase).toBe('video');
    p.videoFinie(5); // mauvais numéro : ignoré
    expect(p.phase).toBe('video');
    p.videoFinie(0);
    expect(p.phase).toBe('reponses');
  });

  it('diapositive : pas de chrono, « Suivant » passe à la question suivante', () => {
    const d = { ...adapterType(nouvelleQuestion(), 'diapo'), texte: 'Partie 1' };
    const p = new Partie('1', quiz([d, q('Q1')]), deps());
    p.rejoindre('Alice');
    p.demarrer();
    expect(p.phase).toBe('annonce');
    vi.advanceTimersByTime(60000);
    expect(p.phase).toBe('annonce');
    p.suivant();
    expect(p.phase).toBe('annonce');
    expect(p.question?.texte).toBe('Q1');
  });

  it('sondage : aucun point, la série ne bouge pas', () => {
    const s = { ...adapterType(nouvelleQuestion(), 'sondage'), texte: 'Préféré ?', reponses: [{ texte: 'x', correcte: false }, { texte: 'y', correcte: false }] };
    const p = new Partie('1', quiz([q('Q1'), s]), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE); p.repondre(a.joueur.id, 0, [0]);
    p.suivant(); p.suivant(); vi.advanceTimersByTime(DUREE_ANNONCE); p.repondre(a.joueur.id, 1, [1]);
    expect(a.joueur.score).toBe(1000);
    expect(a.joueur.serie).toBe(1);
    expect(p.vueHote().stats?.repartition).toEqual([0, 1]);
  });

  it('enchaînement automatique', () => {
    const p = new Partie('1', quiz([q('Q1'), q('Q2')]), deps(), { enchainementAuto: true });
    p.rejoindre('Alice');
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 20000);
    expect(p.phase).toBe('resultats');
    vi.advanceTimersByTime(DUREE_AUTO);
    expect(p.phase).toBe('classement');
    vi.advanceTimersByTime(DUREE_AUTO);
    expect(p.phase).toBe('annonce');
  });

  it('enchaînement automatique : durée réglable, compte à rebours visible, coupé en cours de route', () => {
    const p = new Partie('1', quiz([q('Q1'), q('Q2')]), deps(), { enchainementAuto: true, dureeAuto: 5 });
    p.rejoindre('Alice');
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 20000);
    expect(p.phase).toBe('resultats');
    expect(p.vueHote().dureePhase).toBe(5000);
    p.changerOptions({ enchainementAuto: false });
    expect(p.vueHote().finPhase).toBeNull();
    vi.advanceTimersByTime(60000);
    expect(p.phase).toBe('resultats');
    p.changerOptions({ enchainementAuto: true, dureeAuto: 8 });
    vi.advanceTimersByTime(7900);
    expect(p.phase).toBe('resultats');
    vi.advanceTimersByTime(200);
    expect(p.phase).toBe('classement');
  });

  it('les questions incomplètes sont ignorées', () => {
    const p = new Partie('1', quiz([q(''), q('Q2')]), deps());
    expect(p.nbQuestions).toBe(1);
  });

  it('la vue joueur ne contient jamais la bonne réponse ni le texte de la question', () => {
    const p = new Partie('1', quiz([q('Capitale ?')]), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    const v = JSON.stringify(p.vueJoueur(a.joueur.id));
    expect(v).not.toContain('Capitale');
    expect(v).not.toContain('correcte":true');
    expect(JSON.stringify(p.vueHote())).not.toContain('"bonnes"');
  });
});

describe('mode jeu de plateau', () => {
  function quizPlateau(equipes: boolean, tous = false) {
    const pl = plateauParDefaut(12);
    pl.equipes.actif = equipes;
    pl.cases = pl.cases.map((c) => (c.type === 'question' || c.type === 'vs' || c.type === 'tousRapide' ? { ...c, type: tous ? 'tousBonnes' : 'question' } : c));
    pl.auto = false; // ces tests pilotent le plateau à la main
    const qs = [q('Q1'), q('Q2'), q('Q3')];
    pl.cases[3].questionId = qs[2].id;
    return { ...quiz(qs, 'plateau'), plateau: pl };
  }

  it('individuel : seul le pion actif répond, le modérateur déplace', () => {
    const p = new Partie('1', quizPlateau(false), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    expect(p.phase).toBe('plateau');
    expect(p.vueHote().plateau?.actif).toBe(a.joueur.id);
    const de = p.plateauDe()!;
    expect(de).toBeGreaterThanOrEqual(1); expect(de).toBeLessThanOrEqual(6);
    p.plateauDeplacer(a.joueur.id, 3);
    p.poserQuestionPlateau({});
    expect(p.question?.texte).toBe('Q3'); // question attachée à la case 3
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.repondre(b.joueur.id, p.numero, [0])).toBe('pasTonTour');
    expect(p.repondre(a.joueur.id, p.numero, [0])).toBeNull();
    expect(p.phase).toBe('resultats'); // le seul joueur attendu a répondu
    expect(p.vueHote().plateau?.dernierResultat).toEqual({ pion: a.joueur.id, correcte: true, difficulte: 'difficile', cases: 0, mode: 'actif', mouvements: [] }); // case 3 = difficile, pas d'avance par défaut
    expect(p.vueHote().plateau?.gagnant).toBeNull();
    p.suivant();
    expect(p.phase).toBe('plateau');
    p.plateauTourSuivant();
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id);
    p.plateauDeplacer(b.joueur.id, 99);
    expect(p.pions().find((x) => x.id === b.joueur.id)?.position).toBe(11); // borné à l'arrivée
    p.terminer();
    expect(p.phase).toBe('podium');
    expect(p.vueHote().classement?.[0].nom).toBe('Bob'); // le plus avancé gagne
  });

  it('équipes : pion par équipe, réponse de l’équipe à la majorité', () => {
    const p = new Partie('1', quizPlateau(true), deps());
    const a = p.rejoindre('Alice', 'e1'); const b = p.rejoindre('Bob', 'e1'); const c = p.rejoindre('Chloé', 'e2');
    if (!a.ok || !b.ok || !c.ok) throw new Error();
    expect(p.pions()).toHaveLength(4);
    p.demarrer();
    expect(p.vueHote().plateau?.actif).toBe('e1');
    p.poserQuestionPlateau({ questionId: p.quiz.questions[0].id });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.repondre(c.joueur.id, p.numero, [0])).toBe('pasTonTour');
    p.repondre(a.joueur.id, p.numero, [0]);
    p.repondre(b.joueur.id, p.numero, [1]);
    expect(p.phase).toBe('resultats');
    expect(p.vueHote().plateau?.dernierResultat?.correcte).toBe(true); // 1 sur 2 = la moitié
    expect(p.vueJoueur(c.joueur.id)?.question?.pourQui).toBe('Équipe Rouge');
  });

  it('« tout le monde répond »', () => {
    const p = new Partie('1', quizPlateau(false, true), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); p.plateauDeplacer(a.joueur.id, 3); p.poserQuestionPlateau({});
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.repondre(b.joueur.id, p.numero, [0])).toBeNull();
  });

  it('difficulté de la case : les points sont multipliés', () => {
    const jouer = (d: 'facile' | 'difficile') => {
      const qz = quizPlateau(false);
      qz.plateau.cases[3].difficulte = d;
      const p = new Partie('1', qz, deps());
      const a = p.rejoindre('Alice'); if (!a.ok) throw new Error();
      p.demarrer(); p.plateauDeplacer(a.joueur.id, 3); p.poserQuestionPlateau({});
      vi.advanceTimersByTime(DUREE_ANNONCE);
      p.repondre(a.joueur.id, p.numero, [0]);
      return p.pions()[0].score;
    };
    const facile = jouer('facile'), difficile = jouer('difficile');
    expect(facile).toBeGreaterThan(0);
    expect(difficile).toBeCloseTo(facile * 4, -1); // ×0,5 contre ×2
  });

  it('objectif « arrivée » : le premier sur la dernière case gagne et passe en tête du podium', () => {
    const p = new Partie('1', quizPlateau(false), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    p.plateauDeplacer(a.joueur.id, 10);
    expect(p.vueHote().plateau?.gagnant).toBeNull();
    p.plateauDeplacer(b.joueur.id, 11);
    expect(p.vueHote().plateau?.gagnant?.nom).toBe('Bob');
    p.plateauDeplacer(a.joueur.id, 11); // trop tard : le gagnant ne change plus
    expect(p.vueHote().plateau?.gagnant?.nom).toBe('Bob');
    expect(p.vueJoueur(a.joueur.id)?.plateau?.gagnant).toBe('Bob');
    p.terminer();
    expect(p.vueHote().classement?.[0].nom).toBe('Bob');
  });

  it('objectif « points » : la case d’arrivée ne suffit pas', () => {
    const qz = quizPlateau(false);
    qz.plateau.objectif = { type: 'points', points: 300, tours: 10, arriveeExacte: false };
    const p = new Partie('1', qz, deps());
    const a = p.rejoindre('Alice'); if (!a.ok) throw new Error();
    p.demarrer();
    p.plateauDeplacer(a.joueur.id, 11);
    expect(p.vueHote().plateau?.gagnant).toBeNull();
    p.poserQuestionPlateau({ questionId: p.quiz.questions[0].id });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, p.numero, [0]);
    expect(p.vueHote().plateau?.gagnant?.nom).toBe('Alice');
  });

  it('objectif « tours » : le pion repart du départ, meilleur score quand un pion a fait N tours', () => {
    const qz = quizPlateau(false);
    qz.plateau.objectif = { type: 'tours', points: 0, tours: 1, arriveeExacte: false };
    const p = new Partie('1', qz, deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    p.plateauTourSuivant(); // Bob joue et marque des points
    p.poserQuestionPlateau({ questionId: p.quiz.questions[0].id });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(b.joueur.id, p.numero, [0]);
    p.suivant();
    p.plateauActif(a.joueur.id);
    p.plateauAller(a.joueur.id, 10);
    expect(p.vueHote().plateau?.gagnant).toBeNull();
    p.plateauAller(a.joueur.id, 2); // en boucle on avance toujours : 11 puis 0, 1, 2
    const alice = p.pions().find((x) => x.id === a.joueur.id)!;
    expect(alice.position).toBe(2);
    expect(alice.tours).toBe(1);
    expect(alice.trajet?.cases).toEqual([11, 0, 1, 2]);
    expect(p.vueHote().plateau?.gagnant?.nom).toBe('Bob'); // Alice a fini le tour, mais Bob a le meilleur score
  });
});

describe('plateau : cases spéciales', () => {
  /** plateau manuel : la case 3 porte le type voulu, les autres sont vides */
  function quizSpecial(type: TypeCase, extra: Partial<CasePlateau> = {}, objectif: 'arrivee' | 'points' | 'tours' = 'arrivee') {
    const pl = plateauParDefaut(12);
    pl.auto = false;
    for (let i = 1; i <= 10; i++) pl.cases[i] = { type: 'vide' };
    pl.cases[3] = { type, difficulte: 'moyen', ...extra };
    pl.recompenses.moyen.cases = 2;
    pl.objectif = { ...pl.objectif, type: objectif, points: 99999, tours: 5 };
    return { ...quiz([q('Q1'), q('Q2'), q('Q3')], 'plateau'), plateau: pl };
  }
  function partie(qz: Quiz, n = 3) {
    const p = new Partie('1', qz, deps());
    const js = ['Alice', 'Bob', 'Chloé'].slice(0, n).map((nom) => { const r = p.rejoindre(nom); if (!r.ok) throw new Error(); return r.joueur; });
    p.demarrer();
    return { p, js };
  }
  const score = (p: Partie, id: string) => p.pions().find((x) => x.id === id)!.score;

  it('tout le monde, bonnes réponses : chacun marque, personne n’avance', () => {
    const { p, js: [a, b, c] } = partie(quizSpecial('tousBonnes'));
    p.plateauDeplacer(a.id, 3); p.poserQuestionPlateau({});
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.vueHote().plateau?.modeQuestion).toBe('tousBonnes');
    p.repondre(b.id, p.numero, [0]); vi.advanceTimersByTime(1000);
    p.repondre(c.id, p.numero, [1]); vi.advanceTimersByTime(1000);
    p.repondre(a.id, p.numero, [0]);
    expect(p.phase).toBe('resultats');
    expect(score(p, a.id)).toBeGreaterThan(0);
    expect(score(p, b.id)).toBeGreaterThan(0);
    expect(score(p, c.id)).toBe(0);
    expect(p.vueHote().plateau?.dernierResultat).toMatchObject({ mode: 'tousBonnes', mouvements: [] });
  });

  it('tout le monde, le plus rapide : lui seul marque et avance', () => {
    const { p, js: [a, b, c] } = partie(quizSpecial('tousRapide'));
    p.plateauDeplacer(a.id, 3); p.poserQuestionPlateau({});
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(c.id, p.numero, [1]); vi.advanceTimersByTime(500);   // le plus rapide, mais faux
    p.repondre(b.id, p.numero, [0]); vi.advanceTimersByTime(1000);
    p.repondre(a.id, p.numero, [0]);
    expect(p.phase).toBe('resultats');
    expect(score(p, b.id)).toBeGreaterThan(0);
    expect(score(p, a.id)).toBe(0);
    expect(p.vueJoueur(a.id)?.resultat?.points).toBe(0);
    expect(p.vueHote().plateau?.dernierResultat).toMatchObject({ mode: 'tousRapide', gagnant: b.id, correcte: false, mouvements: [{ pion: b.id, cases: 2 }] });
  });

  it('duel au hasard : seuls les deux pions répondent, le perdant recule', () => {
    const qz = quizSpecial('vs');
    qz.plateau.vsAdversaire = 'hasard';
    const { p, js: [a] } = partie(qz);
    p.plateauDeplacer(a.id, 3); p.poserQuestionPlateau({});
    const adv = p.vueHote().plateau!.adversaire!;
    expect(adv && adv !== a.id).toBe(true);
    const autre = p.pions().find((x) => x.id !== a.id && x.id !== adv)!.id;
    expect(p.vueJoueur(adv)?.plateau?.duel).toEqual({ a: a.id, b: adv });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.repondre(autre, p.numero, [0])).toBe('pasTonTour');
    p.repondre(adv, p.numero, [0]); vi.advanceTimersByTime(1000);
    p.repondre(a.id, p.numero, [0]);   // juste aussi, mais plus lent
    expect(p.phase).toBe('resultats');
    expect(score(p, a.id)).toBe(0);
    expect(score(p, adv)).toBeGreaterThan(0);
    expect(p.vueHote().plateau?.dernierResultat).toMatchObject({
      mode: 'vs', gagnant: adv, perdant: a.id, recul: 2, perte: 0,
      mouvements: [{ pion: adv, cases: 2 }, { pion: a.id, cases: -2 }]
    });
  });

  it('duel, objectif points : le perdant perd 1/4 des points du gagnant (jamais sous 0)', () => {
    const qz = quizSpecial('vs', {}, 'points');
    qz.plateau.vsAdversaire = 'hasard';
    const { p, js: [a, b] } = partie(qz, 2);
    // Alice marque d'abord une question normale
    p.poserQuestionPlateau({ questionId: p.quiz.questions[0].id });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.id, p.numero, [0]);
    p.suivant();
    const avant = score(p, a.id);
    p.plateauDeplacer(a.id, 3); p.poserQuestionPlateau({});
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(b.id, p.numero, [0]);
    p.repondre(a.id, p.numero, [1]);
    const gain = score(p, b.id);
    const r = p.vueHote().plateau!.dernierResultat!;
    expect(r).toMatchObject({ gagnant: b.id, perdant: a.id, recul: 0, perte: Math.round(gain / 4) });
    expect(score(p, a.id)).toBe(Math.max(0, avant - Math.round(gain / 4)));
    expect(r.mouvements).toEqual([{ pion: b.id, cases: 2 }]);
  });

  it('duel au choix : seul le joueur dont c’est le tour choisit, puis la question part', () => {
    const { p, js: [a, b, c] } = partie(quizSpecial('vs'));
    p.plateauDeplacer(a.id, 3); p.poserQuestionPlateau({});
    expect(p.phase).toBe('plateau');
    expect(p.vueHote().plateau?.choix).toMatchObject({ type: 'vs', pion: a.id, cibles: [b.id, c.id] });
    expect(p.vueJoueur(a.id)?.plateau?.choix?.moi).toBe(true);
    expect(p.vueJoueur(b.id)?.plateau?.choix?.moi).toBe(false);
    p.plateauCible(c.id, b.id);   // pas son tour : ignoré
    p.plateauCible(a.id, a.id);   // soi-même : ignoré
    expect(p.phase).toBe('plateau');
    p.plateauCible(c.id, a.id);
    expect(p.phase).toBe('annonce');
    expect(p.vueHote().plateau?.adversaire).toBe(c.id);
    expect(p.vueHote().plateau?.choix).toBeNull();
  });

  it('cible (malus) : l’animateur peut choisir directement', () => {
    const { p, js: [a, b] } = partie(quizSpecial('cible', { effet: -2 }));
    p.plateauDeplacer(b.id, 6);
    p.plateauActif(a.id);
    p.plateauDeplacer(a.id, 3);
    p.plateauCible(a.id);   // un malus ne vise pas soi-même
    expect(p.pions().find((x) => x.id === a.id)!.position).toBe(3);
    p.plateauCible(b.id);
    expect(p.pions().find((x) => x.id === b.id)!.position).toBe(4);
    expect(p.vueHote().plateau?.evenement?.type).toBe('malus');
  });

  it('cible (bonus), règles auto : tirage au sort si le joueur ne choisit pas', () => {
    const qz = quizSpecial('cible', { effet: 3 });
    qz.plateau.auto = true;
    for (let i = 1; i <= 6; i++) qz.plateau.cases[i] = { type: 'cible', effet: 3 };
    const { p, js: [a] } = partie(qz, 2);
    const de = p.plateauDe()!;
    vi.advanceTimersByTime(DUREE_DE + 1300 + de * DUREE_UN_PAS);
    const ch = p.vueHote().plateau!.choix!;
    expect(ch).toMatchObject({ type: 'cible', pion: a.id, effet: 3 });
    expect(ch.cibles).toHaveLength(2);   // un bonus peut être pour soi
    const avant = p.pions().map((x) => x.position).reduce((s, x) => s + x, 0);
    vi.advanceTimersByTime(25000);
    expect(p.vueHote().plateau?.choix).toBeNull();
    expect(p.pions().map((x) => x.position).reduce((s, x) => s + x, 0)).toBe(avant + 3);
  });
});

describe('plateau : case aléatoire et qui répond au blind test', () => {
  function quizAlea(auto = false) {
    const pl = plateauParDefaut(14);
    pl.auto = auto;
    for (let i = 1; i <= 12; i++) pl.cases[i] = { type: 'vide' };
    pl.cases[3] = { type: 'aleatoire' };
    pl.recompenses.moyen.cases = 0;
    pl.objectif = { ...pl.objectif, type: 'arrivee', points: 99999, tours: 5 };
    return { ...quiz([q('Q1'), q('Q2'), q('Q3')], 'plateau'), plateau: pl };
  }
  function partie(qz: Quiz, n = 2) {
    const p = new Partie('1', qz, deps());
    const js = ['Alice', 'Bob', 'Chloé'].slice(0, n).map((nom) => { const r = p.rejoindre(nom); if (!r.ok) throw new Error(); return r.joueur; });
    p.demarrer();
    return { p, js };
  }
  const pion = (p: Partie, id: string) => p.pions().find((x) => x.id === id)!;

  const marquesSur = (p: Partie, id: string, cases: number[]) => cases.filter((i) => {
    p.plateauDeplacer(id, 0);
    p.plateauAller(id, i);   // retire la marque, puis la case d'arrivée peut la remettre
    return pion(p, id).aleatoire === true;
  });

  it('la case aléatoire est cachée : en partie elle a l’air d’une case question (même pour les téléphones)', () => {
    const qz = quizAlea();
    qz.plateau.cases[3] = { type: 'aleatoire', difficulte: 'difficile' };
    const { p, js: [a] } = partie(qz);
    expect(p.vueHote().plateau!.cases[3]).toMatchObject({ type: 'question', difficulte: 'difficile' });
    expect(p.vueJoueur(a.id).plateau!.cases[3].type).toBe('question');
    expect(JSON.stringify(p.vueHote())).not.toContain('aleatoire');
  });

  it('déclenchée, elle change de place en secret (vers une autre case question)', () => {
    const qz = quizAlea();
    for (let i = 1; i <= 12; i++) if (i !== 3) qz.plateau.cases[i] = { type: 'question', difficulte: 'moyen' };
    qz.plateau.cases[3] = { type: 'aleatoire' };
    const { p, js: [a, b] } = partie(qz);
    p.plateauDeplacer(a.id, 3);
    expect(pion(p, a.id).aleatoire).toBe(true);
    expect(p.vueHote().plateau?.evenement?.type).toBe('aleatoire');
    // elle n'est plus en 3 ; on la retrouve ailleurs (et chaque fois qu'on la trouve, elle repart)
    expect(marquesSur(p, b.id, [3])).toEqual([]);
    const ou = marquesSur(p, b.id, Array.from({ length: 12 }, (_, i) => i + 1));
    expect(ou.length).toBeGreaterThan(0);
    expect(ou[0]).not.toBe(3);
    expect(p.vueHote().plateau!.cases.every((c) => c.type !== 'aleatoire')).toBe(true);
  });

  it('le prochain jet mène sur une case question à portée du dé, puis la marque disparaît', () => {
    const qz = quizAlea();
    for (const i of [4, 5, 6, 7, 9, 10]) qz.plateau.cases[i] = { type: 'question', difficulte: 'moyen' };
    const { p, js: [a] } = partie(qz);
    p.plateauDeplacer(a.id, 3);
    expect(pion(p, a.id).aleatoire).toBe(true);
    p.plateauAvancer(a.id, 4, true);   // jet de 4 : cases 4 à 7 (la case aléatoire, partie ailleurs, n'est jamais choisie)
    const pos = pion(p, a.id).position;
    expect(pos).toBeGreaterThanOrEqual(4);
    expect(pos).toBeLessThanOrEqual(7);
    expect(pion(p, a.id).aleatoire).toBeUndefined();
  });

  it('tirage au hasard parmi les cases question à portée (jamais au-delà du dé)', () => {
    const qz = quizAlea();
    for (const i of [4, 5, 7, 11]) qz.plateau.cases[i] = { type: 'question', difficulte: 'moyen' };
    const vues = new Set<number>();
    for (let k = 0; k < 80; k++) {
      const { p, js: [a] } = partie(structuredClone(qz));
      p.plateauDeplacer(a.id, 3);
      p.plateauAvancer(a.id, 5, true);   // cases 4 à 8
      vues.add(pion(p, a.id).position);
    }
    for (const v of vues) expect([4, 5, 7]).toContain(v);
    expect(vues.size).toBeGreaterThan(1);
  });

  it('aucune case question à portée : déplacement normal', () => {
    const { p, js: [a] } = partie(quizAlea());
    p.plateauDeplacer(a.id, 3);
    p.plateauAvancer(a.id, 3, true);
    expect(pion(p, a.id).position).toBe(6);
    expect(pion(p, a.id).aleatoire).toBeUndefined();
  });

  it('règles auto : tomber sur la case aléatoire affiche l’effet puis pose sa question (difficulté de la case)', () => {
    const qz = quizAlea(true);
    for (let i = 1; i <= 12; i++) qz.plateau.cases[i] = { type: 'aleatoire', difficulte: 'difficile' };
    const { p, js: [a] } = partie(qz);
    const de = p.plateauDe()!;
    vi.advanceTimersByTime(DUREE_DE + 1300 + de * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.evenement?.type).toBe('aleatoire');
    expect(pion(p, a.id).aleatoire).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(p.phase).toBe('annonce');
    expect(p.vueHote().plateau?.modeQuestion).toBe('actif');
    expect(p.vueHote().plateau?.dernierResultat ?? null).toBeNull();
    expect((p as any).difficulteEnCours).toBe('difficile');
  });

  it('circuit : case question au hasard parmi celles à portée, sans choix', () => {
    const qz = quizAlea();
    qz.plateau = changerObjectif(qz.plateau, 'points');
    qz.plateau.objectif.points = 99999;
    const pl = qz.plateau;
    const voisins = voisinsCircuit(pl.circuit!);
    pl.cases = pl.cases.map((c, i) => (i === 0 ? c : { type: 'vide' as TypeCase }));
    const ici = 2;
    pl.cases[ici] = { type: 'aleatoire' };
    const portee = casesAtteignables(pl.circuit!, ici, 3, voisins).map((t) => t.arrivee).filter((i) => i !== 0 && i !== ici);
    for (const i of portee) pl.cases[i] = { type: 'question', difficulte: 'moyen' };
    const { p, js: [a] } = partie(qz);
    p.plateauDeplacer(a.id, ici);
    p.plateauAvancer(a.id, 3, true);
    expect(p.vueHote().plateau?.choix).toBeNull();   // pas de choix de case : c'est le hasard
    expect(portee).toContain(pion(p, a.id).position);
  });

  it('case blind test : perso par défaut, ou tout le monde', () => {
    for (const [qui, attendu] of [[undefined, 'actif'], ['tousRapide', 'tousRapide'], ['tousBonnes', 'tousBonnes']] as const) {
      const qz = quizAlea();
      qz.plateau.cases[3] = { type: 'blindtest', difficulte: 'moyen', ...(qui ? { qui } : {}) };
      const { p, js: [a] } = partie(qz, 3);
      p.plateauDeplacer(a.id, 3);
      p.poserQuestionPlateau({});
      vi.advanceTimersByTime(DUREE_ANNONCE);
      expect(p.vueHote().plateau?.modeQuestion).toBe(attendu);
    }
  });
});

describe('plateau : mélange des cases (objectif tours)', () => {
  function quizTours(melanger: boolean) {
    const pl = plateauParDefaut(12);
    pl.auto = false;
    pl.objectif = { type: 'tours', points: 0, tours: 3, arriveeExacte: false };
    pl.melangerCases = melanger;
    pl.cases = pl.cases.map((c, i) => (i === 0 || i === 11 ? c : i % 2 ? { type: 'bonus', effet: i } : { type: 'vide' }));
    return { ...quiz([q('Q1')], 'plateau'), plateau: pl };
  }
  const signature = (p: Partie) => p.vueHote().plateau!.cases.map((c) => c.type + (c.effet ?? '')).join(',');

  it('le premier pion qui boucle un tour mélange les cases (départ / fin restent), pas les suivants', () => {
    const p = new Partie('1', quizTours(true), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    const avant = signature(p);
    const types = (s: string) => s.split(',').sort().join(',');
    p.plateauAller(a.joueur.id, 10);
    expect(p.vueHote().plateau?.melange).toBeNull();
    p.plateauAller(a.joueur.id, 1);   // 11 → 0 → 1 : premier tour bouclé
    const apres = signature(p);
    expect(p.vueHote().plateau?.melange).toEqual({ id: 1, tour: 1 });
    expect(apres).not.toBe(avant);
    expect(types(apres)).toBe(types(avant));   // les mêmes cases, ailleurs
    expect(p.vueHote().plateau!.cases[0].type).toBe('depart');
    expect(p.vueHote().plateau!.cases[11].type).toBe('arrivee');
    expect(p.vueJoueur(b.joueur.id)?.plateau?.melange).toBe(1);
    p.plateauAller(b.joueur.id, 1);   // Bob boucle aussi son premier tour : pas de nouveau mélange
    expect(p.vueHote().plateau?.melange?.id).toBe(1);
    expect(p.vueHote().plateau?.dernierTour).toBe(false);
    p.plateauAller(a.joueur.id, 0);   // Alice : 2e tour → mélange, et c'est le dernier tour
    expect(p.vueHote().plateau?.melange).toEqual({ id: 2, tour: 2 });
    expect(p.vueHote().plateau?.dernierTour).toBe(true);
  });

  it('option désactivée : rien ne bouge', () => {
    const p = new Partie('1', quizTours(false), deps());
    const a = p.rejoindre('Alice'); if (!a.ok) throw new Error();
    p.demarrer();
    const avant = signature(p);
    p.plateauAller(a.joueur.id, 10); p.plateauAller(a.joueur.id, 1);
    expect(signature(p)).toBe(avant);
    expect(p.vueHote().plateau?.melange).toBeNull();
  });
});

describe('bande originale', () => {
  it('playlist au choix, valeur inconnue ignorée', () => {
    const p = new Partie('1', quiz([q('Q1')]), deps());
    expect(p.options.playlist).toBe('melange');
    p.changerOptions({ playlist: 'jazz' });
    expect(p.vueHote().options.playlist).toBe('jazz');
    p.changerOptions({ playlist: 'disco' as any });
    expect(p.options.playlist).toBe('jazz');
  });
});

describe('plateau : règles de base automatiques', () => {
  function quizAuto(type: 'question' | 'malus') {
    const pl = plateauParDefaut(12);
    pl.auto = true;
    for (let i = 1; i <= 6; i++) pl.cases[i] = type === 'malus' ? { type: 'malus', effet: -1 } : { type: 'question', difficulte: 'moyen' };
    pl.recompenses.moyen.cases = 2; // par défaut 0 : ici on teste l'avance après une bonne réponse
    return { ...quiz([q('Q1'), q('Q2')], 'plateau'), plateau: pl };
  }

  it('dé → question → récompense → joueur suivant', () => {
    const p = new Partie('1', quizAuto('question'), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    p.suivant(); // Espace = lancer le dé
    const de = p.vueHote().plateau!.de.valeur!;
    expect(de).toBeGreaterThanOrEqual(1);
    expect(p.plateauDe()).toBeNull(); // un seul jet par tour
    vi.advanceTimersByTime(DUREE_DE);
    expect(p.pions().find((x) => x.id === a.joueur.id)?.position).toBe(de);
    expect(p.pions().find((x) => x.id === a.joueur.id)?.trajet?.cases).toEqual(Array.from({ length: de }, (_, k) => k + 1)); // case par case
    vi.advanceTimersByTime(1300 + de * DUREE_UN_PAS);
    expect(p.phase).toBe('annonce'); // case question : la question part toute seule
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a.joueur.id, p.numero, [0]);
    expect(p.phase).toBe('resultats');
    p.suivant();
    expect(p.phase).toBe('plateau');
    vi.advanceTimersByTime(1300);
    const gain = p.quiz.plateau!.recompenses.moyen.cases;
    expect(p.pions().find((x) => x.id === a.joueur.id)?.position).toBe(Math.min(11, de + gain));
    expect(p.vueHote().plateau?.evenement?.type).toBe('recompense');
    vi.advanceTimersByTime(2400 + gain * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id);
    expect(p.vueHote().plateau?.de.valeur).toBeNull();
  });

  it('dé → malus → joueur suivant ; l’animateur peut reprendre la main', () => {
    const p = new Partie('1', quizAuto('malus'), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    const de = p.plateauDe()!;
    vi.advanceTimersByTime(DUREE_DE + 1300 + de * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.evenement?.type).toBe('malus');
    expect(p.pions().find((x) => x.id === a.joueur.id)?.position).toBe(de - 1);
    vi.advanceTimersByTime(2400 + DUREE_UN_PAS);
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id);
    p.plateauDe();
    p.plateauDeplacer(b.joueur.id, 9); // déplacement manuel : la suite automatique est annulée
    vi.advanceTimersByTime(10000);
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id);
    expect(p.pions().find((x) => x.id === b.joueur.id)?.position).toBe(9);
  });
});

describe('plateau : dé physique, double-clic, choix du pion', () => {
  function quizAuto() {
    const pl = plateauParDefaut(12);
    pl.auto = true;
    for (let i = 1; i <= 10; i++) pl.cases[i] = { type: 'vide' };
    pl.cases[4] = { type: 'bonus', effet: 2 };
    return { ...quiz([q('Q1')], 'plateau'), plateau: pl };
  }

  it('dé physique : la valeur tapée remplace le jet', () => {
    const p = new Partie('1', quizAuto(), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    expect(p.plateauDe(0)).toBeNull();
    expect(p.plateauDe(2.5)).toBeNull();
    expect(p.plateauDe(3)).toBe(3);
    expect(p.vueHote().plateau?.de.manuel).toBe(true);
    vi.advanceTimersByTime(600);
    expect(p.pions().find((x) => x.id === a.joueur.id)?.position).toBe(3);
    vi.advanceTimersByTime(1300 + 3 * DUREE_UN_PAS + 1300);
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id); // case vide : joueur suivant
  });

  it('double-clic : le pion va case par case et la case s’applique (bonus)', () => {
    const p = new Partie('1', quizAuto(), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer();
    p.plateauAller(a.joueur.id, 4);
    expect(p.pions().find((x) => x.id === a.joueur.id)?.trajet?.cases).toEqual([1, 2, 3, 4]);
    expect(p.plateauDe()).toBeNull(); // le déplacement compte pour le tour
    vi.advanceTimersByTime(1300 + 4 * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.evenement?.type).toBe('bonus');
    expect(p.pions().find((x) => x.id === a.joueur.id)?.position).toBe(6);
    vi.advanceTimersByTime(2400 + 2 * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.actif).toBe(b.joueur.id);
    p.plateauAller(b.joueur.id, 0); // déjà au départ : rien
    expect(p.pions().find((x) => x.id === b.joueur.id)?.trajet).toBeNull();
  });

  it('chaque joueur choisit son pion ; en équipe, le dernier choix d’un membre', () => {
    const p = new Partie('1', quizAuto(), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    expect(p.pions()[0].forme).toBe('classique');
    p.choisirPion(a.joueur.id, 'dragon');
    p.choisirPion(a.joueur.id, 'nimporte');
    expect(p.pions()[0].forme).toBe('dragon');
    expect(p.vueJoueur(a.joueur.id)?.plateau?.forme).toBe('dragon');
    expect(p.vueJoueur(a.joueur.id)?.plateau?.cases).toHaveLength(12);
    const qz = quizAuto(); qz.plateau.equipes.actif = true;
    const pe = new Partie('2', qz, deps());
    const x = pe.rejoindre('Xavier', 'e1');
    if (!x.ok) throw new Error();
    pe.choisirPion(x.joueur.id, 'voiture');
    expect(pe.pions().find((e) => e.id === 'e1')?.forme).toBe('voiture');
  });
});

describe('réponses mélangées et difficulté des cases', () => {
  it('l’ordre (donc la couleur) des réponses change, la correction suit', () => {
    const vues = new Set<number>();
    for (let essai = 0; essai < 40; essai++) {
      const p = new Partie('1', quiz([q('Q1', [0])]), deps(), { reponsesAleatoires: true });
      const a = p.rejoindre('Alice');
      if (!a.ok) throw new Error();
      p.demarrer();
      vi.advanceTimersByTime(DUREE_ANNONCE);
      const bonne = p.question!.reponses!.findIndex((r) => r.correcte);
      vues.add(bonne);
      p.repondre(a.joueur.id, p.numero, [bonne]);
      expect(p.vueJoueur(a.joueur.id)?.resultat?.correcte).toBe(true);
      p.detruire();
    }
    expect(vues.size).toBeGreaterThan(1); // la bonne n'est pas toujours la première (rouge)
  });

  it('plateau : la question tirée a la difficulté de la case (niveau le plus proche s’il n’y en a pas)', () => {
    const pl = plateauParDefaut(12);
    pl.auto = false;
    pl.cases[2] = { type: 'question', difficulte: 'difficile' };
    pl.cases[3] = { type: 'question', difficulte: 'facile' };
    const qs = [q('F1', [0], 20, { difficulte: 'facile' }), q('M1', [0], 20, { difficulte: 'moyen' }), q('D1', [0], 20, { difficulte: 'difficile' }), q('D2', [0], 20, { difficulte: 'difficile' })];
    const qz = { ...quiz(qs, 'plateau'), plateau: pl };
    const p = new Partie('1', qz, deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer();
    const poser = (pos: number) => {
      p.plateauDeplacer(a.joueur.id, pos);
      p.poserQuestionPlateau({});
      const t = p.question!.texte;
      vi.advanceTimersByTime(DUREE_ANNONCE);
      p.repondre(a.joueur.id, p.numero, [0]);
      p.suivant();
      return t;
    };
    // 3 fois sur une case difficile : D1 et D2 d'abord, puis encore une difficile (déjà posée) plutôt qu'une facile
    const tirees = [poser(2), poser(2), poser(2)];
    expect(tirees.slice(0, 2).sort()).toEqual(['D1', 'D2']);
    expect(['D1', 'D2']).toContain(tirees[2]);
    expect(poser(3)).toBe('F1');
    // plus de question facile libre : encore F1 (même niveau) plutôt que M1
    expect(poser(3)).toBe('F1');
  });
});
