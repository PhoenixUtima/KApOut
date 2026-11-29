import { describe, it, expect } from 'vitest';
import {
  pointsReponse, bonusSerie, estCorrecte, nettoyerReponse, normaliserTexte, idYoutube, normaliserQuiz,
  nouvelleQuestion, adapterType, positionCase, redimensionnerPlateau, plateauParDefaut, pseudoInjurieux, problemesQuestion, caseApresDeplacement, deplacement, cheminVers, angleEntreCases, OBJECTIF_DEFAUT, RECOMPENSES_DEFAUT, penaliteVS, nouveauQuiz,
  type Question
} from '@kapout/shared';

describe('points', () => {
  it('suit la formule de Kahoot', () => {
    expect(pointsReponse(0, 20000, 'standard')).toBe(1000);
    expect(pointsReponse(20000, 20000, 'standard')).toBe(500);
    expect(pointsReponse(10000, 20000, 'standard')).toBe(750);
    expect(pointsReponse(1234, 20000, 'standard')).toBe(Math.round(1000 * (1 - (1234 / 20000) / 2)));
  });
  it('double et aucun', () => {
    expect(pointsReponse(10000, 20000, 'double')).toBe(1500);
    expect(pointsReponse(0, 20000, 'aucun')).toBe(0);
  });
  it('borne le temps (jamais moins de 500, jamais plus de 1000)', () => {
    expect(pointsReponse(-50, 20000, 'standard')).toBe(1000);
    expect(pointsReponse(99999, 20000, 'standard')).toBe(500);
  });
  it('bonus de série : +100 par bonne réponse consécutive, plafonné à 500', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(bonusSerie)).toEqual([0, 100, 200, 300, 400, 500, 500, 500]);
  });
});

const quiz = (rep: [string, boolean][], multiple = false): Question => ({
  ...nouvelleQuestion('quiz'), reponses: rep.map(([texte, correcte]) => ({ texte, correcte })), multiple
});

describe('vérification des réponses', () => {
  it('choix unique : une des bonnes réponses suffit', () => {
    const q = quiz([['a', true], ['b', false], ['c', true], ['d', false]]);
    expect(estCorrecte(q, [0])).toBe(true);
    expect(estCorrecte(q, [2])).toBe(true);
    expect(estCorrecte(q, [1])).toBe(false);
    expect(nettoyerReponse(q, [0, 2])).toBeNull(); // deux choix refusés en choix unique
  });
  it('réponses multiples : la sélection doit être exactement juste', () => {
    const q = quiz([['a', true], ['b', false], ['c', true], ['d', false]], true);
    expect(estCorrecte(q, nettoyerReponse(q, [2, 0]))).toBe(true);
    expect(estCorrecte(q, nettoyerReponse(q, [0]))).toBe(false);
    expect(estCorrecte(q, nettoyerReponse(q, [0, 1, 2]))).toBe(false);
  });
  it('refuse les réponses mal formées', () => {
    const q = quiz([['a', true], ['b', false]]);
    expect(nettoyerReponse(q, [7])).toBeNull();
    expect(nettoyerReponse(q, 'a')).toBeNull();
    expect(nettoyerReponse(q, null)).toBeNull();
  });
  it('vrai / faux', () => {
    const q = adapterType(nouvelleQuestion(), 'vraifaux');
    q.reponses = [{ texte: 'Vrai', correcte: false }, { texte: 'Faux', correcte: true }];
    expect(estCorrecte(q, [1])).toBe(true);
    expect(estCorrecte(q, [0])).toBe(false);
  });
  it('réponse à taper : sans casse, accents ni espaces', () => {
    const q = { ...adapterType(nouvelleQuestion(), 'texte'), acceptees: ['Élysée', 'Palais de l’Élysée'] };
    expect(estCorrecte(q, 'elysee')).toBe(true);
    expect(estCorrecte(q, '  E L Y S É E ')).toBe(true);
    expect(estCorrecte(q, "palais de l'elysee")).toBe(true);
    expect(estCorrecte(q, 'matignon')).toBe(false);
    expect(normaliserTexte('Ça  Va-Bien ?')).toBe('cavabien');
  });
  it('curseur : dans la tolérance = juste', () => {
    const q = { ...adapterType(nouvelleQuestion(), 'curseur'), curseur: { min: 0, max: 100, pas: 1, unite: '', bonne: 42, tolerance: 3 } };
    expect(estCorrecte(q, 45)).toBe(true);
    expect(estCorrecte(q, 39)).toBe(true);
    expect(estCorrecte(q, 46)).toBe(false);
    expect(nettoyerReponse(q, 500)).toBe(100); // ramené dans l'échelle
  });
  it('puzzle : ordre entièrement correct seulement', () => {
    const q = { ...adapterType(nouvelleQuestion(), 'puzzle'), elements: ['a', 'b', 'c', 'd'] };
    expect(estCorrecte(q, [0, 1, 2, 3])).toBe(true);
    expect(estCorrecte(q, [0, 1, 3, 2])).toBe(false);
    expect(nettoyerReponse(q, [0, 0, 1, 2])).toBeNull();
  });
  it('sondage / nuage / diapo : pas de bonne réponse', () => {
    expect(estCorrecte(adapterType(nouvelleQuestion(), 'sondage'), [0])).toBeNull();
    expect(estCorrecte(adapterType(nouvelleQuestion(), 'nuage'), 'x')).toBeNull();
    expect(adapterType(nouvelleQuestion(), 'sondage').points).toBe('aucun');
  });
});

describe('YouTube', () => {
  it('reconnaît tous les formats de lien', () => {
    expect(idYoutube('https://youtu.be/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(idYoutube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42')).toEqual({ id: 'dQw4w9WgXcQ', debut: 42 });
    expect(idYoutube('youtube.com/shorts/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(idYoutube('https://m.youtube.com/watch?v=dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(idYoutube('https://www.youtube.com/embed/dQw4w9WgXcQ?start=10')).toEqual({ id: 'dQw4w9WgXcQ', debut: 10 });
    expect(idYoutube('https://youtu.be/dQw4w9WgXcQ?t=1m30s')).toEqual({ id: 'dQw4w9WgXcQ', debut: 90 });
    expect(idYoutube('dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(idYoutube('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(idYoutube('pas un lien')).toBeNull();
  });
});

describe('données', () => {
  it('normaliserQuiz répare un fichier abîmé sans erreur', () => {
    const q = normaliserQuiz({ titre: 42, questions: [{ type: 'inconnu', temps: 7, reponses: 'x' }, null] });
    expect(q.titre).toBe('Sans titre');
    expect(q.questions).toHaveLength(2);
    expect(q.questions[0].type).toBe('quiz');
    expect(q.questions[0].temps).toBe(20);
    expect(normaliserQuiz(null).questions.length).toBe(1);
  });
  it('signale les questions incomplètes', () => {
    expect(problemesQuestion(nouvelleQuestion('quiz'))).toContain('Question manquante');
    const ok = quiz([['a', true], ['b', false]]);
    ok.texte = 'Q ?';
    expect(problemesQuestion(ok)).toEqual([]);
  });
  it('plateau : chemin en serpentin et redimensionnement', () => {
    expect(positionCase(0, 5)).toEqual({ x: 0, y: 0 });
    expect(positionCase(5, 5)).toEqual({ x: 4, y: 1 });
    expect(positionCase(9, 5)).toEqual({ x: 0, y: 1 });
    const p = redimensionnerPlateau(plateauParDefaut(20), 10);
    expect(p.cases).toHaveLength(10);
    expect(p.cases[0].type).toBe('depart');
    expect(p.cases[9].type).toBe('arrivee');
    expect(p.cases.filter((c) => c.type === 'arrivee')).toHaveLength(1);
  });
});

describe('pseudos', () => {
  it('refuse les injures, même déguisées, sans refuser les prénoms', () => {
    expect(pseudoInjurieux('Connard')).toBe(true);
    expect(pseudoInjurieux('c0nn4rd')).toBe(true);
    expect(pseudoInjurieux('gros con')).toBe(true);
    expect(pseudoInjurieux('Constance')).toBe(false);
    expect(pseudoInjurieux('Pascal')).toBe(false);
    expect(pseudoInjurieux('Léa')).toBe(false);
    for (const n of ['Monique', 'Dominique', 'Député', 'Violette', 'Nazim', 'Hitchcock', 'Habite']) expect(pseudoInjurieux(n)).toBe(false);
    expect(pseudoInjurieux('banane', ['banane'])).toBe(true);
  });
});

describe('jeu de plateau : objectif, difficulté, récompenses', () => {
  it('déplacement borné ou avec rebond (arrivée exacte)', () => {
    expect(caseApresDeplacement(5, 3, 12, false)).toBe(8);
    expect(caseApresDeplacement(9, 5, 12, false)).toBe(11);
    expect(caseApresDeplacement(9, 2, 12, true)).toBe(11);
    expect(caseApresDeplacement(9, 5, 12, true)).toBe(8); // 11 puis recule de 3
    expect(caseApresDeplacement(1, -4, 12, false)).toBe(0);
    expect(caseApresDeplacement(10, 4, 12, false, true)).toBe(2); // en boucle : 11, 0, 1, 2
  });
  it('déplacement case par case (boucle, arrivée exacte, recul) et chemin vers une case', () => {
    expect(deplacement(9, 5, 12, { exacte: true })).toEqual({ arrivee: 8, cases: [10, 11, 10, 9, 8], tours: 0 });
    expect(deplacement(10, 4, 12, { boucle: true })).toEqual({ arrivee: 2, cases: [11, 0, 1, 2], tours: 1 });
    expect(deplacement(2, -3, 12)).toEqual({ arrivee: 0, cases: [1, 0], tours: 0 });
    expect(deplacement(10, 5, 12)).toEqual({ arrivee: 11, cases: [11], tours: 0 });
    expect(cheminVers(5, 2, 12).cases).toEqual([4, 3, 2]);
    expect(cheminVers(10, 1, 12, true)).toEqual({ arrivee: 1, cases: [11, 0, 1], tours: 1 });
    expect(angleEntreCases(0, 1, 4)).toBe(0);
    expect(angleEntreCases(3, 4, 4)).toBe(90);   // fin de ligne : on descend
    expect(angleEntreCases(4, 5, 4)).toBe(180);  // ligne suivante : vers la gauche
  });
  it('plateau par défaut : cases question avec difficulté, objectif et récompenses', () => {
    const p = plateauParDefaut(24);
    expect(p.cases.filter((c) => c.type === 'question').every((c) => c.difficulte)).toBe(true);
    expect(p.objectif).toEqual(OBJECTIF_DEFAUT);
    expect(p.recompenses).toEqual(RECOMPENSES_DEFAUT);
  });
  it('normalisation : valeurs invalides ou absentes remplacées', () => {
    const q = normaliserQuiz({ titre: 'x', mode: 'plateau', questions: [], plateau: { colonnes: 6,
      cases: [{ type: 'depart' }, { type: 'question', difficulte: 'impossible' }, { type: 'question', difficulte: 'difficile' }, { type: 'question' }, { type: 'bonus', effet: 2 }, { type: 'arrivee' }],
      objectif: { type: 'nimporte', points: -5 }, recompenses: { facile: { points: 'a', cases: 99 } } } });
    expect(q.plateau!.cases[1].difficulte ?? 'moyen').toBe('moyen'); // invalide : niveau moyen par défaut
    expect(q.plateau!.cases[2].difficulte).toBe('difficile');
    expect(['arrivee', 'points', 'tours']).toContain(q.plateau!.objectif.type);
    expect(q.plateau!.objectif.points).toBeGreaterThan(0);
    expect(q.plateau!.recompenses.facile.cases).toBeLessThanOrEqual(20);
    expect(Number.isFinite(q.plateau!.recompenses.facile.points)).toBe(true);
    expect(q.plateau!.recompenses.difficile).toEqual(RECOMPENSES_DEFAUT.difficile);
  });
});


describe('plateau : cases spéciales', () => {
  it('pénalité du duel selon l’objectif', () => {
    expect(penaliteVS('arrivee', 'difficile', 1000)).toEqual({ recul: 3, perte: 0 });
    expect(penaliteVS('points', 'facile', 1000)).toEqual({ recul: 0, perte: 250 });
    expect(penaliteVS('tours', 'moyen', 999)).toEqual({ recul: 2, perte: 250 });
    expect(penaliteVS('points', 'moyen', 0)).toEqual({ recul: 0, perte: 0 });
  });

  it('ancien plateau « tout le monde répond » : les cases question deviennent « bonnes réponses »', () => {
    const pl: any = plateauParDefaut(12);
    pl.cases = pl.cases.map((c: any) => (c.type === 'depart' || c.type === 'arrivee' ? c : { type: 'question' }));
    pl.cases[5] = { type: 'cible' };
    delete pl.vsAdversaire;
    pl.quiRepond = 'tous';
    const z = normaliserQuiz({ ...nouveauQuiz('X', 'plateau'), plateau: pl } as any);
    expect(z.plateau!.cases[1].type).toBe('tousBonnes');
    expect(z.plateau!.cases[5]).toMatchObject({ type: 'cible', effet: -2 });
    expect(z.plateau!.vsAdversaire).toBe('choix');
    expect((z.plateau as any).quiRepond).toBeUndefined();
    pl.quiRepond = 'actif';
    expect(normaliserQuiz({ ...nouveauQuiz('X', 'plateau'), plateau: pl } as any).plateau!.cases[1].type).toBe('question');
  });
});
