import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { normaliserQuiz, problemesQuestion } from '../shared/src';

const dossier = path.join(__dirname, '..', 'exemples');
describe('quiz d’exemple', () => {
  for (const f of fs.readdirSync(dossier).filter((f) => f.endsWith('.quiz.json'))) {
    it(f + ' est complet et valide', () => {
      const brut = JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8'));
      const q = normaliserQuiz(brut);
      expect(q.questions.length).toBe(brut.questions.length);
      for (const x of q.questions) expect(problemesQuestion(x), x.texte).toEqual([]);
      if (brut.mode === 'plateau') {
        expect(q.plateau?.cases.length).toBe(brut.plateau.cases.length);
        expect(q.plateau?.equipes.actif).toBe(true);
      }
    });
  }
});
