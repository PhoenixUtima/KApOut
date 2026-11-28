import { describe, it, expect } from 'vitest';
import { instancesPour, usageInstance, limiteGoogle, limiteModele, modeleSature, type InstanceIA } from '@kapout/shared';
import { repartitionDemande } from '../app/src/server/ia';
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
