import { describe, it, expect } from 'vitest';
import { instancesPour, usageInstance, type InstanceIA } from '@kapout/shared';
import { repartitionDemande } from '../app/src/server/ia';
import { instances } from '../app/src/parametres';

const J = '2026-11-28';
const inst = (id: string, p: Partial<InstanceIA> = {}): InstanceIA => ({
  id, nom: id, cle: 'k' + id.padEnd(30, 'x'), modele: '', limite: 100, roles: ['redaction', 'verification', 'images', 'sons', 'musiques'],
  actif: true, jour: J, appels: 0, sature: false, erreur: '', ...p
});

describe('instances IA', () => {
  it('prend la moins utilisée en pourcentage', () => {
    const l = [inst('a', { appels: 50 }), inst('b', { appels: 30, limite: 40 }), inst('c', { appels: 10 })];
    expect(instancesPour(l, 'redaction', J).map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });
  it('un compteur d’un autre jour compte pour zéro ; une clé saturée passe en dernier', () => {
    expect(usageInstance(inst('a', { appels: 99, jour: '2026-11-27' }), J)).toBe(0);
    const l = [inst('a', { sature: true }), inst('b', { appels: 90 })];
    expect(instancesPour(l, 'redaction', J)[0].id).toBe('b');
  });
  it('respecte les rôles, sinon toutes les instances', () => {
    const l = [inst('a', { roles: ['redaction'] }), inst('b', { roles: ['verification'], appels: 80 })];
    expect(instancesPour(l, 'verification', J).map((i) => i.id)).toEqual(['b']);
    expect(instancesPour(l, 'images', J).map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('la vérification évite l’IA qui a rédigé ; ignore les clés inactives ou refusées', () => {
    const l = [inst('a'), inst('b', { appels: 90 }), inst('c', { actif: false }), inst('d', { erreur: 'cleInvalide' })];
    expect(instancesPour(l, 'verification', J, 'a').map((i) => i.id)).toEqual(['b', 'a']);
  });
  it('l’ancienne clé unique devient « Clé 1 » avec tous les rôles', () => {
    const l = instances([], 'ancienneCleGemini1234567890');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ nom: 'Clé 1', actif: true, limite: 250 });
    expect(l[0].roles).toHaveLength(5);
    expect(instances(l, 'ancienneCleGemini1234567890')).toHaveLength(1);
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
