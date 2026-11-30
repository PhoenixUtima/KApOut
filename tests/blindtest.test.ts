import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Partie, DUREE_ANNONCE, OPTIONS_DEFAUT } from '../app/src/server/partie';
import { FileBuzz } from '../app/src/server/buzzer';
import {
  nouveauQuiz, nouvelleQuestion, adapterType, normaliserQuiz, problemesQuestion, normaliserTitre, correspond, levenshtein, evaluerLibre,
  pointsBuzzer, blindTestParDefaut, lireMinutes, ecrireMinutes, devinerDepuisTitreVideo, nettoyerReponse,
  type Quiz, type Question, type ReglageBlindTest, type ReglageBuzzer
} from '@kapout/shared';

OPTIONS_DEFAUT.reponsesAleatoires = false;

function bt(p: Partial<ReglageBlindTest> = {}, buzzer: Partial<ReglageBuzzer> = {}): ReglageBlindTest {
  const d = blindTestParDefaut();
  return { ...d, source: { type: 'youtube', id: 'dQw4w9WgXcQ' }, titre: 'Never Gonna Give You Up', artiste: 'Rick Astley', ...p, buzzer: { ...d.buzzer, ...buzzer } };
}
function carte(b: ReglageBlindTest, temps = 20): Question {
  const q = adapterType(nouvelleQuestion('quiz'), 'blindtest');
  return { ...q, texte: 'Quel est ce morceau ?', temps, blindtest: b,
    reponses: ['Never Gonna Give You Up', 'Take On Me', 'Africa', 'Hello'].map((t, i) => ({ texte: t, correcte: i === 0 })) };
}
const quiz = (questions: Question[]): Quiz => ({ ...nouveauQuiz('Blind', 'classique'), questions });
const deps = () => ({ notifier: () => {}, enregistrerRapport: () => 'r.json' });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/* ---------------- comparaison tolérante ---------------- */

describe('réponse libre : comparaison tolérante', () => {
  it('normalise casse, accents, ponctuation et articles', () => {
    expect(normaliserTitre('Les Démons de Minuit !')).toBe(normaliserTitre('demons de minuit'));
    expect(normaliserTitre('The Beatles')).toBe(normaliserTitre('beatles'));
    expect(normaliserTitre("L'Aventurier")).toBe(normaliserTitre('aventurier'));
    expect(normaliserTitre('Simon & Garfunkel')).toBe(normaliserTitre('Simon and Garfunkel'));
  });
  it('tolère les petites fautes selon la longueur', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(correspond('Bohemian Rapsody', ['Bohemian Rhapsody'])).toBe(true);
    expect(correspond('abba', ['ABBA'])).toBe(true);
    expect(correspond('abbo', ['ABBA'])).toBe(false);          // mot court : aucune faute
    expect(correspond('Take On Me', ['Bohemian Rhapsody'])).toBe(false);
    expect(correspond('', ['Bohemian Rhapsody'])).toBe(false);
  });
  it('accepte le titre sans parenthèses, sans « feat. » et les variantes', () => {
    expect(correspond('Shape of You', ['Shape of You (Official Video)'])).toBe(true);
    expect(correspond('Despacito', ['Despacito feat. Justin Bieber'])).toBe(true);
    expect(correspond('NGGYU', ['Never Gonna Give You Up', 'NGGYU'])).toBe(true);
  });
  it('titre et artiste : chacun la moitié des points', () => {
    const b = bt({ mode: 'libre', deviner: 'les2' });
    expect(evaluerLibre(b, { titre: 'never gonna give you up', artiste: 'rick astley' }).fraction).toBe(1);
    const moitie = evaluerLibre(b, { titre: 'never gona give you up', artiste: 'Queen' });
    expect(moitie).toEqual({ titre: true, artiste: false, fraction: 0.5 });
    expect(evaluerLibre(bt({ mode: 'libre', deviner: 'artiste' }), { artiste: 'Rik Astley' })).toEqual({ titre: null, artiste: true, fraction: 1 });
    expect(evaluerLibre(b, null).fraction).toBe(0);
  });
  it('nettoie la réponse du téléphone selon le mode', () => {
    expect(nettoyerReponse(carte(bt({ mode: 'libre' })), { titre: 'x'.repeat(300), artiste: 42 } as any)).toEqual({ titre: 'x'.repeat(100) });
    expect(nettoyerReponse(carte(bt({ mode: 'buzzer' })), [0])).toBeNull();
    expect(nettoyerReponse(carte(bt({ mode: 'qcm' })), [1])).toEqual([1]);
  });
});

describe('outils', () => {
  it('minutes : m:ss', () => {
    expect(lireMinutes('1:30')).toBe(90);
    expect(lireMinutes('45')).toBe(45);
    expect(lireMinutes('abc')).toBeNull();
    expect(ecrireMinutes(75)).toBe('1:15');
  });
  it('devine artiste et titre depuis le titre de la vidéo', () => {
    expect(devinerDepuisTitreVideo('Rick Astley - Never Gonna Give You Up (Official Music Video)')).toEqual({ artiste: 'Rick Astley', titre: 'Never Gonna Give You Up' });
    expect(devinerDepuisTitreVideo('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)')).toEqual({ artiste: 'Rick Astley', titre: 'Never Gonna Give You Up' });
    expect(devinerDepuisTitreVideo('Bohemian Rhapsody', 'Queen - Topic')).toEqual({ artiste: 'Queen', titre: 'Bohemian Rhapsody' });
  });
  it('barème du buzzer : fixe, dégressif, double points', () => {
    const fixe = bt({ mode: 'buzzer' }, { points: 1000 });
    expect(pointsBuzzer(fixe, 3, 1, 'normal')).toBe(1000);
    expect(pointsBuzzer(fixe, 1, 0.5, 'normal')).toBe(500);
    expect(pointsBuzzer(fixe, 1, 1, 'double')).toBe(2000);
    expect(pointsBuzzer(fixe, 1, 1, 'aucun')).toBe(0);
    const deg = bt({ mode: 'buzzer' }, { bareme: 'degressif', points: 1000 });
    expect([1, 2, 3, 4, 8].map((r) => pointsBuzzer(deg, r, 1, 'normal'))).toEqual([1000, 750, 500, 250, 250]);
  });
  it('quiz : une carte blind test est conservée, une carte incomplète est signalée', () => {
    const z = normaliserQuiz(quiz([carte(bt({ mode: 'libre' }))]));
    expect(z.questions[0].type).toBe('blindtest');
    expect(z.questions[0].blindtest?.titre).toBe('Never Gonna Give You Up');
    expect(problemesQuestion(carte(bt({ source: null })))).not.toHaveLength(0);
    // type inconnu d'une version future : redevient un quiz, sans planter
    expect(normaliserQuiz({ questions: [{ ...carte(bt()), type: 'karaoke' }] } as any).questions[0].type).toBe('quiz');
  });
});

/* ---------------- file du buzzer ---------------- */

describe('file du buzzer', () => {
  it('ordre d’arrivée, un seul buzz par joueur, refus puis main au suivant', () => {
    const f = new FileBuzz();
    expect(f.buzzer('a', 100)).toBe(1);
    expect(f.buzzer('b', 150)).toBe(2);
    expect(f.buzzer('a', 200)).toBeNull();
    expect(f.main?.id).toBe('a');
    expect(f.refuser()?.id).toBe('a');
    expect(f.main?.id).toBe('b');
    expect(f.estRefuse('a')).toBe(true);
    expect(f.buzzer('a', 300)).toBeNull();          // refusé : ne peut plus buzzer
    expect(f.position('b')).toBe(1);
    expect(f.retirer('b')).toBe(true);              // déconnecté alors qu'il avait la main
    expect(f.main).toBeNull();
    expect(f.buzzer('c', 400)).toBe(1);             // place dans la file (vide)
    expect(f.main?.rang).toBe(3);                   // rang d'arrivée, pour le barème dégressif
  });
  it('bourrin : un refusé peut rebuzzer tout de suite, il repasse en fin de file', () => {
    const f = new FileBuzz(); f.vider('bourrin', 5);
    f.buzzer('a', 10); f.buzzer('b', 20);
    expect(f.buzzer('a', 30)).toBeNull();           // déjà dans la file
    f.refuser();
    expect(f.estElimine('a')).toBe(false);
    expect(f.buzzer('a', 40)).toBe(2);              // derrière b
    expect(f.main?.id).toBe('b');
    f.refuser(); f.refuser();
    expect(f.nbRefus('a')).toBe(2);
    expect(f.refuses.map((b) => b.id)).toEqual(['a', 'b', 'a']);
  });
  it('cooldown : un refusé attend le délai avant de rebuzzer', () => {
    const f = new FileBuzz(); f.vider('cooldown', 3);
    f.buzzer('a', 10, 1000);
    f.refuser(2000);
    expect(f.attente('a', 2500)).toBe(2500);
    expect(f.buzzer('a', 20, 4999)).toBeNull();
    expect(f.peutBuzzer('a', 5000)).toBe(true);
    expect(f.buzzer('a', 30, 5000)).toBe(1);
  });
  it('chance unique (défaut et nouvelle carte) : un refusé est éliminé', () => {
    const f = new FileBuzz(); f.vider('bourrin', 5); f.vider();
    f.buzzer('a', 10); f.refuser();
    expect(f.estElimine('a')).toBe(true);
    expect(f.buzzer('a', 20)).toBeNull();
  });
  it('validation partielle titre / artiste', () => {
    const f = new FileBuzz();
    f.buzzer('a', 10);
    expect(f.valider(true, false)?.fraction).toBe(0.5);
    const g = new FileBuzz();
    g.buzzer('a', 10);
    expect(g.valider(false, false)).toBeNull();
  });
});

/* ---------------- parties ---------------- */

describe('partie blind test', () => {
  it('QCM : points selon la rapidité, comme une question classique', () => {
    const p = new Partie('111111', quiz([carte(bt({ mode: 'qcm' }))]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    const vh = p.vueHote();
    expect(vh.question?.media).toBeNull();
    expect(vh.question?.blindtest?.source).toEqual({ type: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(vh.question?.reponses).toHaveLength(4);
    // le téléphone ne reçoit ni le titre ni la source
    const vj = JSON.stringify(p.vueJoueur(a.joueur.id));
    expect(vj).not.toContain('Never Gonna');
    expect(vj).not.toContain('dQw4w9WgXcQ');
    vi.advanceTimersByTime(4000);
    expect(p.repondre(a.joueur.id, 0, [0])).toBeNull();
    expect(p.repondre(b.joueur.id, 0, [2])).toBeNull();
    expect(p.phase).toBe('resultats');
    expect(a.joueur.score).toBe(Math.round(1000 * (1 - (4000 / 20000) / 2)));
    expect(b.joueur.score).toBe(0);
    const c = p.vueHote().correction;
    expect(c?.blindtest?.titre).toBe('Never Gonna Give You Up');
    expect(c?.bonnes).toEqual([0]);
  });

  it('réponse libre : moitié des points pour le titre seul, détail envoyé au joueur', () => {
    const p = new Partie('222222', quiz([carte(bt({ mode: 'libre', deviner: 'les2' }))]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.vueHote().question?.reponses).toBeUndefined();
    expect(p.repondre(a.joueur.id, 0, { titre: 'never gonna give you up', artiste: 'rick astley' })).toBeNull();
    expect(p.repondre(b.joueur.id, 0, { titre: 'Never gona give you up', artiste: 'Queen' })).toBeNull();
    expect(p.phase).toBe('resultats');
    expect(a.joueur.score).toBe(1000);
    expect(b.joueur.score).toBe(500);
    expect(p.vueJoueur(b.joueur.id)?.resultat?.detail).toEqual({ titre: true, artiste: false });
    expect(p.vueHote().stats?.textes?.length).toBe(2);
  });

  it('buzzer : file côté serveur, refus, main au suivant, validation puis révélation', () => {
    const p = new Partie('333333', quiz([carte(bt({ mode: 'buzzer', deviner: 'les2' }, { penalite: 200 }))]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob'); const c = p.rejoindre('Chloé');
    if (!a.ok || !b.ok || !c.ok) throw new Error();
    p.demarrer();
    expect(p.buzzer(a.joueur.id, 0)).toEqual({ erreur: 'tropTard' });   // pendant l'annonce
    vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.vueJoueur(a.joueur.id)?.buzz?.peutBuzzer).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(p.buzzer(b.joueur.id, 0)).toEqual({ rang: 1 });
    vi.advanceTimersByTime(500);
    expect(p.buzzer(a.joueur.id, 0)).toEqual({ rang: 2 });
    expect(p.buzzer(b.joueur.id, 0)).toEqual({ erreur: 'dejaBuzze' });
    // quelqu'un a la main : chrono arrêté
    let vh = p.vueHote();
    expect(vh.finPhase).toBeNull();
    expect(vh.blindtest?.main).toBe(true);
    expect(vh.blindtest?.file.map((l) => l.pseudo)).toEqual(['Bob', 'Alice']);
    expect(vh.blindtest?.file[0].delaiMs).toBe(3000);
    expect(vh.blindtest?.attendu?.titre).toBe('Never Gonna Give You Up');
    expect(p.vueJoueur(a.joueur.id)?.buzz).toMatchObject({ rang: 2, main: 'Bob', peutBuzzer: false });
    vi.advanceTimersByTime(60000);                   // le temps ne s'écoule pas pendant que Bob répond
    expect(p.phase).toBe('reponses');
    p.buzzRefuser();
    expect(p.vueJoueur(b.joueur.id)?.buzz?.refuse).toBe(true);
    expect(p.vueJoueur(a.joueur.id)?.buzz?.rang).toBe(1);
    p.buzzValider(true, false);                      // Alice trouve le titre seulement
    expect(p.phase).toBe('resultats');
    expect(a.joueur.score).toBe(500);
    expect(b.joueur.score).toBe(0);                  // pénalité, mais jamais sous 0
    expect(c.joueur.score).toBe(0);
    vh = p.vueHote();
    expect(vh.blindtest?.gagnant).toMatchObject({ pseudo: 'Alice', titre: true, artiste: false, points: 500 });
    expect(p.vueJoueur(a.joueur.id)?.resultat?.detail).toEqual({ titre: true, artiste: false });
    expect(p.vueJoueur(b.joueur.id)?.resultat?.correcte).toBe(false);
  });

  it('buzzer : file vidée → les autres peuvent buzzer, le chrono repart ; tous refusés → fin', () => {
    const p = new Partie('444444', quiz([carte(bt({ mode: 'buzzer' }), 20)]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 5000);
    p.buzzer(a.joueur.id, 0);
    vi.advanceTimersByTime(30000);
    p.buzzRefuser();
    const vh = p.vueHote();
    expect(vh.blindtest?.main).toBe(false);
    expect(vh.finPhase).not.toBeNull();
    expect(vh.finPhase! - Date.now()).toBe(15000);   // le temps restant au moment du buzz
    expect(p.vueJoueur(b.joueur.id)?.buzz?.peutBuzzer).toBe(true);
    p.buzzer(b.joueur.id, 0);
    p.buzzRefuser();
    expect(p.phase).toBe('resultats');               // plus personne ne peut buzzer
  });

  it('buzzer bourrin : rebuzz après refus, la carte ne finit pas quand tout le monde a été refusé, pénalité à chaque refus', () => {
    const p = new Partie('454545', quiz([carte(bt({ mode: 'buzzer' }, { relance: 'bourrin', penalite: 100, points: 1000 }), 20)]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 5000);
    p.buzzer(a.joueur.id, 0); p.buzzRefuser();
    p.buzzer(b.joueur.id, 0); p.buzzRefuser();
    expect(p.phase).toBe('reponses');                // tout le monde refusé mais peut rebuzzer
    expect(p.vueJoueur(a.joueur.id)?.buzz).toMatchObject({ refuse: false, rate: 1, peutBuzzer: true });
    p.buzzer(a.joueur.id, 0); p.buzzRefuser();
    p.buzzer(a.joueur.id, 0); p.buzzValider(true, true);
    expect(p.phase).toBe('resultats');
    expect(p.vueJoueur(a.joueur.id)?.resultat).toMatchObject({ correcte: true, points: 800 });   // 1000 − 2 refus × 100
    expect(p.vueJoueur(b.joueur.id)?.resultat?.points).toBe(0);                                   // jamais sous 0
  });

  it('buzzer cooldown : le téléphone voit l’attente, puis peut rebuzzer', () => {
    const p = new Partie('464646', quiz([carte(bt({ mode: 'buzzer' }, { relance: 'cooldown', delaiRelance: 4 }), 60)]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 5000);
    p.buzzer(a.joueur.id, 0); p.buzzRefuser();
    expect(p.vueJoueur(a.joueur.id)?.buzz).toMatchObject({ refuse: false, rate: 1, attente: 4000, peutBuzzer: false });
    expect(p.buzzer(a.joueur.id, 0)).toEqual({ erreur: 'patiente' });
    vi.advanceTimersByTime(4000);
    expect(p.vueJoueur(a.joueur.id)?.buzz).toMatchObject({ attente: 0, peutBuzzer: true });
    expect(p.buzzer(a.joueur.id, 0)).toEqual({ rang: 1 });
  });

  it('buzzer : un joueur déconnecté est retiré de la file, la main passe au suivant', () => {
    const p = new Partie('555555', quiz([carte(bt({ mode: 'buzzer' }))]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    p.buzzer(a.joueur.id, 0); p.buzzer(b.joueur.id, 0);
    p.deconnecte(a.joueur.id);
    expect(p.vueHote().blindtest?.file.map((l) => l.pseudo)).toEqual(['Bob']);
    expect(p.vueJoueur(b.joueur.id)?.buzz?.rang).toBe(1);
    p.buzzValider(true, true);
    expect(b.joueur.score).toBe(1000);
  });

  it('buzzer : fin du temps sans bonne réponse, puis « rejouer l’extrait »', () => {
    const p = new Partie('666666', quiz([carte(bt({ mode: 'buzzer' }), 10)]), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 10000);
    expect(p.phase).toBe('resultats');
    expect(p.vueHote().blindtest?.gagnant).toBeNull();
    const avant = p.vueHote().blindtest!.lecture;
    p.rejouerExtrait();
    expect(p.vueHote().blindtest!.lecture).toBe(avant + 1);
  });

  it('pause générale pendant que quelqu’un a la main : le temps n’est pas compté deux fois', () => {
    const p = new Partie('777777', quiz([carte(bt({ mode: 'buzzer' }), 20)]), deps());
    const a = p.rejoindre('Alice'); const b = p.rejoindre('Bob');
    if (!a.ok || !b.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE + 2000);
    p.buzzer(a.joueur.id, 0);
    vi.advanceTimersByTime(1000);
    p.mettreEnPause(true);
    vi.advanceTimersByTime(5000);
    p.mettreEnPause(false);
    vi.advanceTimersByTime(1000);
    p.buzzRefuser();
    expect(p.vueHote().finPhase! - Date.now()).toBe(18000);
    vi.advanceTimersByTime(1000);
    expect(p.buzzer(b.joueur.id, 0)).toEqual({ rang: 1 });
    expect(p.vueHote().blindtest?.file[0].delaiMs).toBe(3000);   // 2 s avant le buzz d'Alice + 1 s après
  });

  it('les autres types de cartes ne sont pas touchés (pas de blind test dans leurs vues)', () => {
    const q = { ...nouvelleQuestion('quiz'), texte: 'Q', reponses: ['A', 'B'].map((t, i) => ({ texte: t, correcte: i === 0 })) };
    const p = new Partie('888888', quiz([q]), deps());
    const a = p.rejoindre('Alice');
    if (!a.ok) throw new Error();
    p.demarrer(); vi.advanceTimersByTime(DUREE_ANNONCE);
    expect(p.vueHote().blindtest).toBeNull();
    expect(p.vueJoueur(a.joueur.id)?.buzz).toBeUndefined();
    expect(p.buzzer(a.joueur.id, 0)).toEqual({ erreur: 'tropTard' });
  });
});
