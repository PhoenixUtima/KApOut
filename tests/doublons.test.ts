import { describe, it, expect } from 'vitest';
import { sontDoublons, trouverDoublons, type Question } from '@kapout/shared';

const quiz = (texte: string, bonne: string, autres = ['A', 'B', 'C']): Partial<Question> =>
  ({ type: 'quiz', texte, reponses: [{ texte: bonne, correcte: true }, ...autres.map((t) => ({ texte: t, correcte: false }))] });

describe('doublons', () => {
  it('même question (casse, accents, ponctuation) ou presque les mêmes mots', () => {
    expect(sontDoublons({ texte: 'Quelle est la capitale de la France ?' }, { texte: 'quelle est la CAPITALE de la france' })).toBe(true);
    expect(sontDoublons({ texte: 'Quelle planète est la plus proche du Soleil ?' }, { texte: 'Quelle est la planète la plus proche du Soleil ?' })).toBe(true);
  });
  it('même fait reformulé avec la même bonne réponse', () => {
    expect(sontDoublons(quiz('Quelle est la capitale de la France ?', 'Paris'), quiz('Quelle ville est la capitale française ?', 'Paris'))).toBe(true);
  });
  it('questions différentes : pas de doublon, même avec la même réponse', () => {
    expect(sontDoublons(quiz('Quelle est la capitale de la France ?', 'Paris'), quiz('Dans quelle ville se trouve la tour Eiffel ?', 'Paris'))).toBe(false);
    expect(sontDoublons(quiz('Quelle est la capitale de la France ?', 'Paris'), quiz('Quelle est la capitale de l’Italie ?', 'Rome'))).toBe(false);
    // vrai/faux : la réponse ne compte pas
    expect(sontDoublons({ type: 'vraifaux', texte: 'Le Soleil est une étoile', reponses: [{ texte: 'Vrai', correcte: true }] },
      { type: 'vraifaux', texte: 'La Lune est une planète', reponses: [{ texte: 'Vrai', correcte: true }] })).toBe(false);
  });
  it('liste : le premier est gardé, les suivants signalés ; comparaison avec le quiz', () => {
    const l = [quiz('Capitale de la France ?', 'Paris'), quiz('Capitale du Japon ?', 'Tokyo'), quiz('Quelle est la capitale de la France ?', 'Paris'), quiz('Plus grand océan ?', 'Pacifique')];
    const d = trouverDoublons(l, [{ texte: 'Quel est le plus grand océan ?' }]);
    expect([...d.entries()]).toEqual([[2, 0], [3, 'existante']]);
  });
});
