import { describe, it, expect } from 'vitest';
import { instancesPour, usageInstance, limiteGoogle, limiteModele, modeleSature, type InstanceIA } from '@kapout/shared';
import { repartitionDemande, reparerCurseur, reparerReponses, reparerQuestion } from '../app/src/server/ia';
import { instances } from '../app/src/parametres';

const J = '2026-11-28';
const M = 'gemini-flash-latest';
/** instance avec n appels du jour sur le modèle principal */
const inst = (id: string, p: Partial<InstanceIA> & { n?: number; sature?: boolean } = {}): InstanceIA => {
  const { n = 0, sature = false, ...reste } = p;
  return {
    id, nom: id, cle: 'k' + id.padEnd(30, 'x'), modele: '', limite: 100, roles: ['redaction', 'verification', 'images', 'sons', 'musiques'],
    actif: true, jour: J, appels: n, modeles: { [M]: { appels: n, sature } }, erreur: '', ...reste
  };
};

describe('instances IA', () => {
  it('prend la moins utilisée en pourcentage', () => {
    const l = [inst('a', { n: 50 }), inst('b', { n: 30, limite: 40 }), inst('c', { n: 10 })];
    expect(instancesPour(l, 'redaction', J).map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });
  it('un compteur d’un autre jour compte pour zéro ; une clé saturée passe en dernier', () => {
    expect(usageInstance(inst('a', { n: 99, jour: '2026-11-27' }), J)).toBe(0);
    const l = [inst('a', { sature: true }), inst('b', { n: 90 })];
    expect(instancesPour(l, 'redaction', J)[0].id).toBe('b');
  });
  it('respecte les rôles, sinon toutes les instances', () => {
    const l = [inst('a', { roles: ['redaction'] }), inst('b', { roles: ['verification'], n: 80 })];
    expect(instancesPour(l, 'verification', J).map((i) => i.id)).toEqual(['b']);
    expect(instancesPour(l, 'images', J).map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('la vérification évite l’IA qui a rédigé ; ignore les clés inactives ou refusées', () => {
    const l = [inst('a'), inst('b', { n: 90 }), inst('c', { actif: false }), inst('d', { erreur: 'cleInvalide' })];
    expect(instancesPour(l, 'verification', J, 'a').map((i) => i.id)).toEqual(['b', 'a']);
  });
  it('l’ancienne clé unique devient « Clé 1 » avec tous les rôles', () => {
    const l = instances([], 'ancienneCleGemini1234567890');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ nom: 'Clé 1', actif: true, limite: 0 });
    expect(l[0].roles).toHaveLength(5);
    expect(instances(l, 'ancienneCleGemini1234567890')).toHaveLength(1);
  });
});

describe('limites réelles de Google', () => {
  it('limite par modèle ; la limite choisie ne vaut que pour le modèle principal', () => {
    expect(limiteGoogle('gemini-flash-latest')).toBe(20);
    expect(limiteGoogle('gemini-3.1-flash-lite')).toBe(500);
    const i = inst('a', { limite: 0 });
    expect(limiteModele(i, M)).toBe(20);
    expect(limiteModele({ ...i, limite: 1000 }, M)).toBe(1000);
    expect(limiteModele({ ...i, limite: 1000 }, 'gemini-flash-lite-latest')).toBe(500);
    expect(usageInstance(inst('b', { limite: 0, n: 10 }), J)).toBe(0.5);
  });
  it('un modèle épuisé est retenu pour la journée ; l’ancien format passe en limite réelle', () => {
    expect(modeleSature(inst('a', { sature: true }), M, J)).toBe(true);
    expect(modeleSature(inst('a', { sature: true }), M, '2026-11-29')).toBe(false);
    expect(instances([{ nom: 'x', cle: 'cleGemini123456789012345', limite: 250 }])[0].limite).toBe(0);
    expect(instances([{ nom: 'x', cle: 'cleGemini123456789012345', limite: 250, modeles: {} }])[0].limite).toBe(250);
  });
});

describe('répartition par niveau', () => {
  it('nombre de questions de chaque niveau, 30 au plus', () => {
    expect(repartitionDemande({ theme: 'x', types: [], repartition: { facile: 2, moyen: 3, difficile: 1 } })).toEqual({ facile: 2, moyen: 3, difficile: 1 });
    const r = repartitionDemande({ theme: 'x', types: [], repartition: { facile: 20, moyen: 10, difficile: 10 } });
    expect(r.facile + r.moyen + r.difficile).toBe(30);
    expect(repartitionDemande({ theme: 'x', types: [], nombre: 4, difficulte: 'difficile' })).toEqual({ facile: 0, moyen: 0, difficile: 4 });
  });
});

describe('questions curseur de l’IA', () => {
  const h = () => 0.5;
  it('curseur complet : gardé tel quel', () => {
    const c = { min: 100, max: 600, pas: 1, unite: 'm', bonne: 330, tolerance: 15 };
    expect(reparerCurseur({ type: 'curseur', texte: 'Hauteur ?', curseur: c }, h).curseur).toEqual(c);
  });
  it('curseur oublié : la réponse est retrouvée ailleurs et les bornes recalculées', () => {
    const r = reparerCurseur({ type: 'curseur', texte: 'Combien de pattes a une araignée ?', acceptees: ['8'] }, h);
    expect(r.curseur.bonne).toBe(8);
    expect(r.curseur.min).toBe(0);
    expect(r.curseur.max).toBeGreaterThan(8);
    expect(reparerCurseur({ type: 'curseur', texte: 'Altitude ?', reponses: [{ texte: '8 849 m', correcte: true }] }, h).curseur.bonne).toBe(8849);
  });
  it('année : bornes autour de la réponse ; réponse au milieu exact : bornes recalculées ; sans réponse : écartée', () => {
    const a = reparerCurseur({ type: 'curseur', texte: 'En quelle année a eu lieu la prise de la Bastille ?', curseur: { bonne: 1789 } }, h).curseur;
    expect(a.min).toBeLessThan(1789); expect(a.max).toBeGreaterThan(1789); expect(a.max - a.min).toBeLessThanOrEqual(200);
    const m = reparerCurseur({ type: 'curseur', texte: 'x', curseur: { min: 0, max: 100, bonne: 50, pas: 1 } }, h).curseur;
    expect(m.max).not.toBe(100);
    expect(reparerCurseur({ type: 'curseur', texte: 'x' })).toBeNull();
    expect(reparerCurseur({ type: 'quiz', texte: 'x' })).toEqual({ type: 'quiz', texte: 'x' });
  });
});

describe('reparerReponses (propositions oubliées par l\'IA)', () => {
  const q = (x: any) => ({ texte: 'Capitale de la France ?', difficulte: 'facile', ...x });
  it('quiz complet : inchangé, une seule bonne réponse gardée dans les 4', () => {
    const r = reparerReponses(q({ type: 'quiz', reponses: [{ texte: 'Lyon', correcte: false }, { texte: 'Nice', correcte: false }, { texte: 'Lille', correcte: false }, { texte: 'Brest', correcte: false }, { texte: 'Paris', correcte: true }] }));
    expect(r.reponses).toHaveLength(4);
    expect(r.reponses.filter((x: any) => x.correcte).map((x: any) => x.texte)).toEqual(['Paris']);
  });
  it('quiz sans propositions ni réponse : à refaire', () => {
    expect(reparerReponses(q({ type: 'quiz' }))).toBeNull();
    expect(reparerReponses(q({ type: 'quiz', reponses: [] }))).toBeNull();
    expect(reparerReponses(q({ type: 'quiz', reponses: [{ texte: '', correcte: true }, { texte: ' ', correcte: false }] }))).toBeNull();
    expect(reparerReponses(q({ type: 'quiz', reponses: [{ texte: 'Lyon', correcte: false }, { texte: 'Nice', correcte: false }] }))).toBeNull();
  });
  it('quiz avec seulement une réponse à taper : devient une question texte', () => {
    const r = reparerReponses(q({ type: 'quiz', reponses: [], acceptees: ['Paris'] }));
    expect(r.type).toBe('texte');
    expect(r.acceptees).toEqual(['Paris']);
  });
  it('vrai/faux, texte, sondage, puzzle', () => {
    expect(reparerReponses(q({ type: 'vraifaux', reponses: [{ texte: 'Faux', correcte: true }] })).reponses).toEqual([{ texte: 'Vrai', correcte: false }, { texte: 'Faux', correcte: true }]);
    expect(reparerReponses(q({ type: 'vraifaux', reponses: [] }))).toBeNull();
    expect(reparerReponses(q({ type: 'texte', reponses: [{ texte: 'Paris', correcte: true }] })).acceptees).toEqual(['Paris']);
    expect(reparerReponses(q({ type: 'texte', reponses: [] }))).toBeNull();
    expect(reparerReponses(q({ type: 'sondage', reponses: [{ texte: 'Oui', correcte: true }, { texte: 'Non', correcte: false }] })).reponses.every((x: any) => !x.correcte)).toBe(true);
    expect(reparerReponses(q({ type: 'puzzle', elements: ['a', ''] }))).toBeNull();
  });
  it('curseur : réparé par reparerCurseur puis gardé', () => {
    expect(reparerQuestion(q({ type: 'curseur', reponses: [], curseur: { min: 0, max: 600, pas: 1, unite: 'm', bonne: 330, tolerance: 10 } })).curseur.bonne).toBe(330);
  });
});

describe('verifierQuiz (quiz existant)', () => {
  it('propose les corrections sans toucher aux réglages, signale les douteuses, ignore les diapos', async () => {
    const { verifierQuiz } = await import('../app/src/server/ia');
    const { normaliserQuiz } = await import('@kapout/shared');
    const quiz = normaliserQuiz({ titre: 'Kaamelott', questions: [
      { id: 'a', type: 'quiz', texte: 'Qui est le roi ?', temps: 30, points: 'double', reponses: [{ texte: 'Arthur', correcte: true }, { texte: 'Perceval', correcte: false }] },
      { id: 'b', type: 'quiz', texte: 'Qui dit « C’est pas faux » ?', reponses: [{ texte: 'Karadoc', correcte: true }, { texte: 'Perceval', correcte: false }] },
      { id: 'c', type: 'diapo', texte: 'Pause' },
      { id: 'd', type: 'vraifaux', texte: 'Merlin est un enchanteur', reponses: [{ texte: 'Vrai', correcte: true }, { texte: 'Faux', correcte: false }] }
    ] });
    const reponse = { questions: [
      { type: 'quiz', texte: 'Qui est le roi ?', difficulte: 'moyen', reponses: [{ texte: 'Arthur', correcte: true }, { texte: 'Perceval', correcte: false }], statut: 'ok' },
      { type: 'quiz', texte: 'Qui dit « C’est pas faux » ?', difficulte: 'moyen', reponses: [{ texte: 'Perceval', correcte: true }, { texte: 'Karadoc', correcte: false }], statut: 'corrigee', remarque: 'C’est Perceval.' },
      { type: 'vraifaux', texte: 'Merlin est un enchanteur', difficulte: 'facile', reponses: [], statut: 'douteuse', remarque: 'Pas sûr.' }
    ] };
    let envoye = '';
    const ancien = globalThis.fetch;
    globalThis.fetch = (async (_u: any, o: any) => { envoye = o.body; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reponse) }] } }] }), { status: 200 }); }) as any;
    try {
      const g = { liste: () => [{ id: 'i1', nom: 'IA 1', cle: 'k', modele: 'gemini-flash-latest', limite: 0, roles: ['verification'], actif: true } as any], modeleDefaut: () => '', noter: () => {} };
      const r = await verifierQuiz(g, quiz);
      expect(envoye).not.toContain('Pause');
      expect(r.resultats.map((x) => [x.id, x.statut])).toEqual([['a', 'ok'], ['b', 'corrigee'], ['d', 'douteuse']]);
      const b = r.resultats[1].correction!;
      expect(b.id).toBe('b');
      expect(b.reponses?.find((x) => x.correcte)?.texte).toBe('Perceval');
      expect(r.resultats[0].correction).toBeNull();
      expect(r.resultats[2].correction).toBeNull(); // vrai/faux sans réponse : réparation impossible → version d'origine gardée
    } finally { globalThis.fetch = ancien; }
  });
});
