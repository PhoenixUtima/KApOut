// Plateau en circuit (objectif « premier à N points ») : tracé, embranchements, recul, cases bonus / malus, case blind test.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Partie, DUREE_ANNONCE, DUREE_CHOIX, DUREE_DE, OPTIONS_DEFAUT } from '../app/src/server/partie';
import {
  genererCircuit, circuitValide, voisinsCircuit, casesAtteignables, casesADistance, versDepart, cheminCircuit,
  genererPlateauCircuit, casesAuHasardPlateau, melangerSansConflit, conflitsEffets, corrigerConflits, changerObjectif, estCircuit,
  plateauParDefaut, normaliserQuiz, nouveauQuiz, nouvelleQuestion, adapterType, DUREE_UN_PAS, CIRCUIT_MIN,
  type CircuitPlateau, type ReglagePlateau, type Question, type CasePlateau
} from '@kapout/shared';

OPTIONS_DEFAUT.reponsesAleatoires = false;

/** hasard reproductible */
function graine(n: number) {
  let s = n >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
}

/**
 * anneau 4 × 3 (cases 0 à 9) + une traverse 1 – 10 – 7 ; pas de sens : on va dans toutes les directions
 *   0  1  2  3
 *   9 10     4
 *   8  7  6  5
 */
function petitCircuit(): CircuitPlateau {
  const positions = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [2, 2], [1, 2], [0, 2], [0, 1], [1, 1]].map(([x, y]) => ({ x, y }));
  const suivantes = Array.from({ length: 10 }, (_, i) => [(i + 1) % 10]);
  suivantes[1] = [2, 10];
  suivantes.push([7]);
  return { largeur: 4, hauteur: 3, positions, suivantes };
}
function plateauCircuit(cases: Partial<Record<number, CasePlateau>> = {}): ReglagePlateau {
  const pl = plateauParDefaut(11);
  pl.objectif = { type: 'points', points: 100000, tours: 10, arriveeExacte: false };
  pl.circuit = petitCircuit();
  pl.cases = Array.from({ length: 11 }, (_, i) => cases[i] || (i === 0 ? { type: 'depart' } : { type: 'vide' }));
  return pl;
}

describe('circuit : tracé au hasard', () => {
  it('toujours valide (tout est relié dans les deux sens), proche du nombre de cases voulu, avec des embranchements', () => {
    for (let k = 1; k <= 60; k++) {
      const alea = graine(k);
      const cible = 12 + Math.floor(alea() * 80), traverses = Math.floor(alea() * 5);
      const c = genererCircuit(cible, traverses, alea);
      const n = c.positions.length;
      expect(circuitValide(c, n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(CIRCUIT_MIN);
      expect(Math.abs(n - cible)).toBeLessThanOrEqual(Math.max(4, cible * 0.15));
      if (traverses > 0 && cible >= 30) expect(c.suivantes.some((s) => s.length > 1)).toBe(true);
      expect(c.positions[0]).toEqual({ x: 0, y: 0 });   // le départ, dans le coin
    }
  });
  it('un tracé abîmé est refusé', () => {
    const c = petitCircuit();
    expect(circuitValide(c, 11)).toBe(true);
    expect(circuitValide(c, 10)).toBe(false);
    expect(circuitValide({ ...c, suivantes: c.suivantes.map((s, i) => (i === 10 ? [] : s)) }, 11)).toBe(false);
    expect(circuitValide({ ...c, positions: c.positions.map((p, i) => (i === 10 ? { x: 0, y: 0 } : p)) }, 11)).toBe(false);
  });
});

describe('circuit : déplacements (pas de sens)', () => {
  const c = petitCircuit();
  it('cases voisines dans les deux sens', () => {
    expect(voisinsCircuit(c)[1]).toEqual([0, 2, 10]);
    expect(voisinsCircuit(c)[7]).toEqual([6, 8, 10]);
  });
  it('dé : toutes les cases à n cases ou moins, dans tous les sens, par le chemin le plus court', () => {
    expect(casesAtteignables(c, 0, 2).map((t) => t.arrivee)).toEqual([2, 8, 10, 1, 9]);   // les plus lointaines d'abord
    expect(casesAtteignables(c, 0, 3).find((t) => t.arrivee === 7)!.cases).toEqual([1, 10, 7]);
    expect(casesAtteignables(c, 0, 5).length).toBe(10);
  });
  it('bonus : les cases à exactement n cases (à défaut les plus lointaines)', () => {
    expect(casesADistance(c, 0, 2).map((t) => t.arrivee)).toEqual([2, 8, 10]);
    expect(casesADistance(c, 0, 50).map((t) => t.arrivee)).toEqual([5]);
  });
  it('malus : vers le départ par le chemin le plus court, jamais au-delà', () => {
    expect(versDepart(c, 7, 2).cases).toEqual([8, 9]);
    expect(versDepart(c, 2, 5)).toEqual({ arrivee: 0, cases: [1, 0], tours: 0 });
  });
  it('chemin le plus court dans tous les sens ; passer par le départ compte un tour', () => {
    expect(cheminCircuit(c, 2, 1).cases).toEqual([1]);
    expect(cheminCircuit(c, 2, 9)).toEqual({ arrivee: 9, cases: [1, 0, 9], tours: 1 });
  });
});

describe('cases bonus / malus : jamais sur une autre case bonus / malus', () => {
  it('le conflit est détecté (serpentin et circuit, tous les embranchements)', () => {
    const pl = plateauParDefaut(12);
    pl.cases = pl.cases.map((x, i) => (i === 0 || i === 11 ? x : { type: 'question' }));
    pl.cases[2] = { type: 'bonus', effet: 2 };
    pl.cases[4] = { type: 'malus', effet: -1 };
    expect(conflitsEffets(pl)).toEqual([2]);
    const ci = plateauCircuit({ 0: { type: 'depart' }, 9: { type: 'bonus', effet: 3 }, 10: { type: 'malus', effet: -1 } });
    expect(conflitsEffets(ci)).toEqual([9]);   // la case 10 est à 3 cases de la 9 : le joueur pourrait la choisir
    expect(conflitsEffets(ci, corrigerConflits(ci))).toEqual([]);
  });
  it('plateau par défaut, plateaux tirés au hasard et mélanges : aucun conflit', () => {
    expect(conflitsEffets(plateauParDefaut(24))).toEqual([]);
    for (let k = 1; k <= 25; k++) {
      const alea = graine(100 + k);
      const base = changerObjectif(plateauParDefaut(24), 'points', {}, alea);
      const pl = genererPlateauCircuit(base, { cases: 20 + k * 3, traverses: k % 5, garder: k % 2 === 0, blindTest: true }, alea);
      expect(estCircuit(pl)).toBe(true);
      expect(pl.cases[0].type).toBe('depart');
      expect(pl.cases.some((x) => x.type === 'arrivee')).toBe(false);
      expect(conflitsEffets(pl)).toEqual([]);
      const hasard = casesAuHasardPlateau(pl, {}, alea);
      expect(conflitsEffets(hasard)).toEqual([]);
      expect(hasard.cases.some((x) => x.type === 'blindtest')).toBe(false);   // pas de blind test dans le quiz
      const m = { ...pl, cases: melangerSansConflit(pl, alea) };
      expect(conflitsEffets(m)).toEqual([]);
      expect(m.cases[0].type).toBe('depart');
      expect(m.cases.map((x) => x.type).sort()).toEqual(pl.cases.map((x) => x.type).sort());   // les mêmes cases, ailleurs
      const serpentin = casesAuHasardPlateau(plateauParDefaut(30), {}, alea);
      expect(conflitsEffets(serpentin)).toEqual([]);
      expect(serpentin.cases[29].type).toBe('arrivee');
    }
  });
});

describe('objectif « points » = circuit', () => {
  it('changer d’objectif : circuit sans arrivée, puis retour au serpentin avec l’arrivée', () => {
    const pl = plateauParDefaut(24);
    const c = changerObjectif(pl, 'points', {}, graine(7));
    expect(estCircuit(c)).toBe(true);
    expect(c.cases.filter((x) => x.type === 'arrivee')).toEqual([]);
    const a = changerObjectif(c, 'arrivee');
    expect(estCircuit(a)).toBe(false);
    expect(a.cases[a.cases.length - 1].type).toBe('arrivee');
    const r = changerObjectif(a, 'points');           // le tracé est gardé
    expect(r.circuit).toEqual(c.circuit);
    expect(r.cases[r.cases.length - 1].type).not.toBe('arrivee');
  });
  it('le tracé est enregistré avec le quiz (relu tel quel)', () => {
    const qz = { ...nouveauQuiz('C', 'plateau'), plateau: plateauCircuit({ 3: { type: 'blindtest', difficulte: 'difficile' } }) };
    const relu = normaliserQuiz(JSON.parse(JSON.stringify(qz)));
    expect(relu.plateau!.circuit).toEqual(petitCircuit());
    expect(relu.plateau!.cases[10].type).toBe('vide');    // pas d'arrivée imposée
    expect(relu.plateau!.cases[3]).toMatchObject({ type: 'blindtest', difficulte: 'difficile' });
    const abime = normaliserQuiz({ ...JSON.parse(JSON.stringify(qz)), plateau: { ...qz.plateau, circuit: { largeur: 2 } } });
    expect(abime.plateau!.circuit).toBeNull();
    expect(abime.plateau!.cases[10].type).toBe('arrivee');
  });
});

/* ---------------- en partie ---------------- */

const deps = () => ({ notifier: () => {}, enregistrerRapport: () => 'r.json' });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function q(texte: string, extra: Partial<Question> = {}): Question {
  return { ...nouvelleQuestion('quiz'), texte, reponses: ['A', 'B', 'C', 'D'].map((t, i) => ({ texte: t, correcte: i === 0 })), ...extra };
}
function blindTest(texte: string, difficulte: Question['difficulte']): Question {
  const b = adapterType(nouvelleQuestion('quiz'), 'blindtest');
  return {
    ...b, texte, difficulte, reponses: ['A', 'B', 'C', 'D'].map((t, i) => ({ texte: t, correcte: i === 0 })),
    blindtest: { ...b.blindtest!, source: { type: 'youtube', id: 'abcdefghijk' }, mode: 'qcm' }
  };
}
function partie(pl: ReglagePlateau, questions: Question[] = [q('Q1'), q('Q2')]) {
  const p = new Partie('1', { ...nouveauQuiz('Circuit', 'plateau'), questions, plateau: pl }, deps());
  const a = p.rejoindre('Alice'), b = p.rejoindre('Bob');
  if (!a.ok || !b.ok) throw new Error();
  p.demarrer();
  return { p, a: a.joueur.id, b: b.joueur.id };
}
const position = (p: Partie, id: string) => p.pions().find((x) => x.id === id)!.position;

describe('partie en circuit', () => {
  it('dé : le joueur touche sa case parmi toutes celles qu’il peut atteindre, puis un malus le fait reculer vers le départ', () => {
    const { p, a, b } = partie(plateauCircuit({ 7: { type: 'malus', effet: -2 } }));
    expect(p.vueHote().plateau?.circuit).toEqual(petitCircuit());
    expect(p.vueJoueur(a)?.plateau?.circuit).toEqual(petitCircuit());
    p.plateauDe(3);
    vi.advanceTimersByTime(500);
    const ch = p.vueHote().plateau!.choix!;
    expect(ch).toMatchObject({ type: 'chemin', pion: a, effet: 3, jusqua: true });
    expect(ch.destinations!.sort((x, y) => x - y)).toEqual([1, 2, 3, 7, 8, 9, 10]);   // à 3 cases ou moins, dans tous les sens
    expect(p.vueJoueur(a)?.plateau?.choix?.moi).toBe(true);
    expect(p.vueJoueur(b)?.plateau?.choix?.moi).toBe(false);
    p.plateauChemin(7, b);              // pas son pion : refusé
    p.plateauChemin(5, a);              // trop loin : refusé
    expect(position(p, a)).toBe(0);
    p.plateauChemin(7, a);
    expect(position(p, a)).toBe(7);
    expect(p.pions().find((x) => x.id === a)!.trajet?.cases).toEqual([1, 10, 7]);   // le plus court
    expect(p.vueHote().plateau!.choix).toBeNull();
    vi.advanceTimersByTime(1300 + 3 * DUREE_UN_PAS);   // la case malus s'applique
    expect(position(p, a)).toBe(9);
    expect(p.pions().find((x) => x.id === a)!.trajet?.cases).toEqual([8, 9]);
    vi.advanceTimersByTime(2400 + 2 * DUREE_UN_PAS);
    expect(p.vueHote().plateau?.actif).toBe(b);
  });

  it('le joueur lance le dé depuis son téléphone (seulement à son tour, une seule fois)', () => {
    const { p, a, b } = partie(plateauCircuit());
    expect(p.vueJoueur(a)?.plateau?.peutLancer).toBe(true);
    expect(p.vueJoueur(b)?.plateau?.peutLancer).toBe(false);
    p.joueurDe(b);
    expect(p.vueHote().plateau!.de.valeur).toBeNull();
    p.joueurDe(a);
    const v = p.vueHote().plateau!.de.valeur!;
    expect(v).toBeGreaterThanOrEqual(1);
    expect(p.vueJoueur(a)?.plateau?.peutLancer).toBe(false);
    expect(p.vueJoueur(a)?.plateau?.de.valeur).toBe(v);
    const lancement = p.vueHote().plateau!.de.lancement;
    p.joueurDe(a);
    expect(p.vueHote().plateau!.de.lancement).toBe(lancement);
    vi.advanceTimersByTime(DUREE_DE);
    expect(p.vueHote().plateau!.choix?.type).toBe('chemin');
  });

  it('règles auto : s’il ne choisit pas, tirage parmi les cases les plus lointaines', () => {
    const { p, a } = partie(plateauCircuit());
    p.plateauDe(2);
    vi.advanceTimersByTime(500);
    expect(p.vueHote().plateau!.choix?.type).toBe('chemin');
    vi.advanceTimersByTime(DUREE_CHOIX);
    expect([2, 8, 10]).toContain(position(p, a));
    expect(p.vueHote().plateau!.choix).toBeNull();
  });

  it('sans règles auto : l’animateur déplace un pion (cases au choix, recul vers le départ) et choisit à sa place', () => {
    const pl = plateauCircuit();
    pl.auto = false;
    const { p, a } = partie(pl);
    p.plateauAvancer(a, 3);
    expect(p.vueHote().plateau!.choix?.destinations?.sort((x, y) => x - y)).toEqual([3, 7]);   // exactement 3 cases
    expect(p.vueHote().plateau!.choix?.fin).toBeNull();     // pas de tirage au sort
    p.plateauChemin(3);
    expect(position(p, a)).toBe(3);
    p.plateauAvancer(a, -2);
    expect(position(p, a)).toBe(1);
    p.plateauAvancer(a, 2, true);                             // valeur du dé : 2 cases ou moins
    expect(p.vueHote().plateau!.choix?.destinations?.sort((x, y) => x - y)).toEqual([0, 2, 3, 7, 9, 10]);
  });

  it('pas d’arrivée : il faut atteindre les points ; repasser par le départ compte un tour (et peut mélanger les cases)', () => {
    const pl = plateauCircuit({ 2: { type: 'bonus', effet: 1 }, 5: { type: 'malus', effet: -1 } });
    pl.objectif.points = 300;
    pl.melangerCases = true;
    const { p, a } = partie(pl);
    p.plateauDeplacer(a, 9);
    expect(p.vueHote().plateau?.gagnant).toBeNull();
    p.plateauAller(a, 0);
    expect(p.pions().find((x) => x.id === a)!.tours).toBe(1);
    const v = p.vueHote().plateau!;
    expect(v.melange?.id).toBe(1);
    expect(v.cases[0].type).toBe('depart');
    expect(conflitsEffets({ ...pl, cases: p.quiz.plateau!.cases })).toEqual([]);
    p.poserQuestionPlateau({ questionId: p.quiz.questions[0].id });
    vi.advanceTimersByTime(DUREE_ANNONCE);
    p.repondre(a, p.numero, [0]);
    expect(p.vueHote().plateau?.gagnant?.nom).toBe('Alice');
  });

  it('un ancien quiz « points » sans tracé reçoit un circuit pour la partie', () => {
    const pl = plateauParDefaut(16);
    pl.objectif = { type: 'points', points: 1000, tours: 10, arriveeExacte: false };
    const { p } = partie(pl);
    expect(p.circuit).not.toBeNull();
    expect(p.vueHote().plateau!.cases.some((x) => x.type === 'arrivee')).toBe(false);
  });
});

describe('case blind test', () => {
  it('la case blind test tire un blind test de son niveau ; les cases question n’en tirent jamais', () => {
    const qs = [q('Q facile', { difficulte: 'facile' }), q('Q difficile', { difficulte: 'difficile' }), blindTest('BT facile', 'facile'), blindTest('BT difficile', 'difficile')];
    const pl = plateauParDefaut(12);
    pl.auto = false;
    pl.cases = pl.cases.map((x, i) => (i === 0 || i === 11 ? x : { type: 'vide' }));
    pl.cases[2] = { type: 'blindtest', difficulte: 'difficile' };
    pl.cases[3] = { type: 'question', difficulte: 'difficile' };
    for (let k = 0; k < 8; k++) {
      const { p, a } = partie(pl, qs);
      p.plateauDeplacer(a, 2);
      p.poserQuestionPlateau({});
      expect(p.vueHote().question?.type).toBe('blindtest');
      expect(p.vueHote().plateau?.difficulteEnCours).toBe('difficile');
      const { p: p2, a: a2 } = partie(pl, qs);
      p2.plateauDeplacer(a2, 3);
      p2.poserQuestionPlateau({});
      expect(p2.vueHote().question?.type).toBe('quiz');
    }
  });
});
