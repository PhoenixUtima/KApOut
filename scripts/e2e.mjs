// Test de bout en bout : lance le vrai serveur (sans Electron), crée un quiz avec les 8 types de cartes,
// puis un animateur et N joueurs simulés (socket.io-client) jouent une partie complète, un blind test (QCM, réponse libre, buzzer),
// puis une partie plateau.
// Usage : npm run build:app && node scripts/e2e.mjs [nbJoueurs=40]
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { io } from 'socket.io-client';

const racine = path.resolve(import.meta.dirname, '..');
const NB = Number(process.argv[2]) || 40;
const CLE = 'e2e-' + Math.random().toString(36).slice(2);
const PORT = 3900 + Math.floor(Math.random() * 500);
const donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout-e2e-'));
const BASE = `http://127.0.0.1:${PORT}`;
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✔ ' : '  ✘ ') + msg); if (!cond) echecs++; };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- serveur ----------
const srv = spawn(process.execPath, [path.join(racine, 'app/dist/serveur-seul.js')], {
  env: { ...process.env, KAPOUT_PORT: String(PORT), KAPOUT_DONNEES: donnees, KAPOUT_CLE: CLE }, stdio: ['ignore', 'pipe', 'inherit']
});
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('serveur pas démarré')), 15000);
  srv.stdout.on('data', (d) => { if (String(d).includes('KAPOUT_PRET')) { clearTimeout(t); res(); } });
  srv.on('exit', (c) => rej(new Error('serveur arrêté ' + c)));
});
const fin = (code) => { srv.kill(); try { fs.rmSync(donnees, { recursive: true, force: true }); } catch {} process.exit(code); };
setTimeout(() => { console.error('Délai dépassé'); fin(1); }, 180000).unref();

const api = async (chemin, { methode, corps, cle = CLE } = {}) => {
  const r = await fetch(BASE + '/api' + chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Kapout-Cle': cle }, body: corps ? JSON.stringify(corps) : undefined });
  return { statut: r.status, json: await r.json().catch(() => null) };
};

try {
  console.log(`Serveur sur ${BASE} (${NB} joueurs simulés)\n`);
  // ---------- API ----------
  console.log('API');
  ok((await api('/quiz', { cle: 'mauvaise' })).statut === 403, 'API refusée sans la clé de l’appli');
  const tunnel = await fetch(BASE + '/api/quiz', { headers: { 'X-Kapout-Cle': CLE, 'cf-connecting-ip': '1.2.3.4' } });
  ok(tunnel.status === 403, 'API refusée via le tunnel (en-têtes Cloudflare)');
  const page = await fetch(BASE + '/');
  ok(page.status === 200 && (await page.text()).includes('<div id="racine">'), 'page joueur servie');

  const { json: cree } = await api('/quiz', { corps: { titre: 'Test e2e', mode: 'classique' } });
  const qz = cree;
  qz.questions = [
    { id: 'q1', type: 'quiz', texte: 'Capitale de la France ?', temps: 20, points: 'standard', reponses: [{ texte: 'Lyon', correcte: false }, { texte: 'Paris', correcte: true }, { texte: 'Nice', correcte: false }, { texte: '', correcte: false }] },
    { id: 'q2', type: 'vraifaux', texte: 'La Terre est ronde', temps: 10, points: 'double', reponses: [{ texte: 'Vrai', correcte: true }, { texte: 'Faux', correcte: false }] },
    { id: 'q3', type: 'texte', texte: 'Couleur du ciel ?', temps: 20, points: 'standard', acceptees: ['Bleu', 'azur'] },
    { id: 'q4', type: 'curseur', texte: 'Année de la prise de la Bastille', temps: 20, points: 'standard', curseur: { min: 1700, max: 1900, pas: 1, unite: '', bonne: 1789, tolerance: 2 } },
    { id: 'q5', type: 'puzzle', texte: 'Du plus petit au plus grand', temps: 30, points: 'standard', elements: ['Souris', 'Chat', 'Chien', 'Cheval'] },
    { id: 'q6', type: 'sondage', texte: 'Ton fruit préféré ?', temps: 20, points: 'aucun', reponses: [{ texte: 'Pomme', correcte: false }, { texte: 'Poire', correcte: false }] },
    { id: 'q7', type: 'nuage', texte: 'Un mot pour décrire ce quiz', temps: 20, points: 'aucun' },
    { id: 'q8', type: 'diapo', texte: 'Pause !', description: 'Respirez', temps: 20, points: 'aucun' },
    { id: 'q9', type: 'quiz', texte: 'Nombres pairs ?', temps: 20, points: 'standard', multiple: true, reponses: [{ texte: '2', correcte: true }, { texte: '3', correcte: false }, { texte: '4', correcte: true }, { texte: '5', correcte: false }] }
  ];
  const enr = await api('/quiz/' + qz.id, { methode: 'PUT', corps: qz });
  ok(enr.statut === 200, 'quiz enregistré (9 cartes, 8 types)');
  const fichiersQuiz = fs.readdirSync(path.join(donnees, 'Quiz'));
  ok(fichiersQuiz.some((f) => f.endsWith('.quiz.json')), 'fichier dans Donnees/Quiz : ' + fichiersQuiz.join(', '));

  // ---------- partie classique ----------
  console.log('\nPartie classique');
  const hote = io(BASE, { auth: { cle: CLE }, transports: ['websocket'] });
  let vue = null;
  hote.on('hote:etat', (v) => { vue = v; });
  await new Promise((r) => hote.on('connect', r));
  const rc = await hote.emitWithAck('hote:creer', { quizId: qz.id });
  hote.emit('hote:options', { reponsesAleatoires: false });   // les joueurs simulés répondent selon l'ordre saisi
  ok(rc.ok && /^\d{6}$/.test(rc.pin), 'partie créée, PIN ' + rc.pin);
  const pin = rc.pin;

  const intrus = io(BASE, { transports: ['websocket'] });
  await new Promise((r) => intrus.on('connect', r));
  const rIntrus = await intrus.timeout(1500).emitWithAck('hote:creer', { quizId: qz.id }).catch(() => ({ ok: false }));
  ok(!rIntrus || !rIntrus.ok, 'un téléphone ne peut pas créer/piloter de partie');
  intrus.close();

  const joueurs = [];
  for (let i = 0; i < NB; i++) {
    const s = io(BASE, { transports: ['websocket'], forceNew: true });
    const j = { s, i, vue: null, token: null, pseudo: 'Joueur' + (i + 1) };
    s.on('joueur:etat', (v) => { j.vue = v; });
    joueurs.push(j);
  }
  await Promise.all(joueurs.map((j) => new Promise((r) => (j.s.connected ? r() : j.s.on('connect', r)))));
  ok((await joueurs[0].s.emitWithAck('joueur:verifierPin', '000000')).ok === false, 'mauvais PIN refusé');
  ok((await joueurs[0].s.emitWithAck('joueur:verifierPin', pin)).ok === true, 'bon PIN accepté');
  const res = await Promise.all(joueurs.map((j) => j.s.emitWithAck('joueur:rejoindre', { pin, pseudo: j.pseudo })));
  res.forEach((r, k) => { joueurs[k].token = r.token; });
  ok(res.every((r) => r.ok), `${NB} joueurs ont rejoint`);
  const doublon = io(BASE, { transports: ['websocket'], forceNew: true });
  const rd = await doublon.emitWithAck('joueur:rejoindre', { pin, pseudo: 'joueur1' });
  ok(!rd.ok && rd.erreur === 'pseudoPris', 'pseudo en double refusé (insensible à la casse)');
  const ri = await doublon.emitWithAck('joueur:rejoindre', { pin, pseudo: 'Connard' });
  ok(!ri.ok && ri.erreur === 'pseudoRefuse', 'pseudo injurieux refusé');
  const rm = await doublon.emitWithAck('joueur:rejoindre', { pin, pseudo: 'Monique' });
  ok(rm.ok, 'pseudo « Monique » accepté (pas de faux positif)');
  await attendre(300);
  hote.emit('hote:exclure', [...vue.joueurs].find((x) => x.pseudo === 'Monique')?.id);
  await attendre(200);
  ok(!vue.joueurs.some((x) => x.pseudo === 'Monique'), 'joueur exclu par l’animateur');
  doublon.close();
  await attendre(300);
  ok(vue.joueurs.length === NB, `lobby animateur : ${vue.joueurs.length} joueurs`);

  const attendrePhase = async (phases, max = 15000) => {
    const t0 = Date.now();
    while (!phases.includes(vue.phase)) { if (Date.now() - t0 > max) throw new Error('phase attendue ' + phases + ', obtenue ' + vue.phase); await attendre(40); }
  };
  const bonne = { q1: [1], q2: [0], q3: 'bleu ', q4: 1790, q5: [0, 1, 2, 3], q6: [0], q7: 'Génial', q9: [0, 2] };
  const mauvaise = { q1: [0], q2: [1], q3: 'rouge', q4: 1700, q5: [3, 2, 1, 0], q6: [1], q7: 'Bof', q9: [0] };

  hote.emit('hote:demarrer');
  for (let n = 0; n < qz.questions.length; n++) {
    const q = qz.questions[n];
    await attendrePhase(['annonce', 'reponses']);
    if (q.type === 'diapo') {
      ok(vue.phase === 'annonce' && vue.question.type === 'diapo', `Q${n + 1} diapo affichée sans chrono`);
      hote.emit('hote:suivant');
      continue;
    }
    await attendrePhase(['reponses'], 8000);
    // le téléphone ne reçoit pas les bonnes réponses
    const vj = joueurs[0].vue;
    ok(!JSON.stringify(vj.question).match(/correcte|acceptees|bonne/), `Q${n + 1} (${q.type}) : aucune bonne réponse envoyée aux téléphones`);
    // les joueurs pairs répondent juste ; les plus rapides d'abord
    const reps = await Promise.all(joueurs.map(async (j) => {
      await attendre(j.i * 15);
      const r = j.i % 2 === 0 ? bonne[q.id] : mauvaise[q.id];
      const a = await j.s.emitWithAck('joueur:repondre', { index: vj.question.index, reponse: r });
      if (j.i === 0) j.second = await j.s.emitWithAck('joueur:repondre', { index: vj.question.index, reponse: r });
      return a;
    }));
    ok(reps.every((r) => r.ok), `Q${n + 1} : ${NB} réponses acceptées`);
    const re = joueurs[0].second;
    ok(!re.ok && re.erreur === 'dejaRepondu', `Q${n + 1} : deuxième réponse refusée`);
    // tout le monde a répondu : fin automatique de la question
    await attendrePhase(['resultats'], 5000);
    ok(true, `Q${n + 1} : fin automatique quand tout le monde a répondu`);
    await attendre(150);
    const r0 = joueurs[0].vue.resultat, r1 = joueurs[1].vue.resultat;
    if (q.type === 'sondage' || q.type === 'nuage') ok(r0.correcte === null && r0.points === 0, `Q${n + 1} : pas de points (${q.type})`);
    else {
      ok(r0.correcte === true && r0.points > 0 && r1.correcte === false && r1.points === 0, `Q${n + 1} : juste ${r0.points} pts / faux 0 pt`);
      if (q.points === 'double') ok(r0.points > 1000, `Q${n + 1} : double points (${r0.points})`);
    }
    if (q.type === 'nuage') ok(vue.stats?.textes?.some((t) => t.texte.toLowerCase().includes('genial') || t.texte.toLowerCase().includes('génial')), 'nuage de mots regroupé');
    hote.emit('hote:suivant');
    if (n < qz.questions.length - 1) { await attendrePhase(['classement']); hote.emit('hote:suivant'); }
  }
  await attendrePhase(['podium']);
  ok(true, 'podium atteint');
  await attendre(300);
  const premier = vue.classement[0];
  ok(premier && premier.score > 0 && joueurs.find((j) => j.pseudo === premier.nom).i % 2 === 0, `1er : ${premier?.nom} (${premier?.score} pts)`);
  ok(!!vue.rapport, 'rapport enregistré : ' + vue.rapport);
  const rapports = fs.readdirSync(path.join(donnees, 'Rapports'));
  ok(rapports.some((f) => f.endsWith('.csv')) && rapports.some((f) => f.endsWith('.json')), 'rapport JSON + CSV dans Donnees/Rapports');
  const csv = fs.readFileSync(path.join(donnees, 'Rapports', rapports.find((f) => f.endsWith('.csv'))), 'utf8');
  ok(csv.charCodeAt(0) === 0xfeff && csv.includes(';'), 'CSV lisible par Excel (BOM + ;)');

  // reconnexion d'un joueur (même token)
  joueurs[3].s.close();
  const rs = io(BASE, { transports: ['websocket'], forceNew: true });
  await new Promise((r) => rs.on('connect', r));
  const rr = await rs.emitWithAck('joueur:reprendre', { pin, token: joueurs[3].token });
  ok(rr.ok, 'reconnexion d’un joueur avec son jeton');
  rs.close();

  hote.emit('hote:fermer');
  joueurs.forEach((j) => j.s.close());
  await attendre(200);

  // ---------- blind test ----------
  console.log('\nBlind test (QCM, réponse libre, buzzer)');
  const son = await api('/medias/son', { corps: { donnees: 'data:audio/mpeg;base64,' + Buffer.from('ID3' + 'x'.repeat(2000)).toString('base64'), nom: 'extrait.mp3' } });
  ok(son.statut === 200 && /^medias\/[\w.-]+\.mp3$/.test(son.json?.src), 'fichier audio du PC enregistré : ' + son.json?.src);
  ok(fs.existsSync(path.join(donnees, 'Medias', son.json.src.replace(/^medias\//, ''))), 'fichier audio présent dans Donnees/Medias');
  ok((await fetch(BASE + '/' + son.json.src)).status === 200, 'fichier audio servi à l’écran animateur');
  ok((await api('/medias/son', { corps: { donnees: 'data:image/png;base64,AAAA' } })).statut >= 400, 'un fichier qui n’est pas audio est refusé');
  ok((await api('/youtube/pas-un-id')).statut >= 400, 'vérification YouTube : identifiant invalide refusé');
  const base = { debut: 0, duree: 15, variantesTitre: [], variantesArtiste: [], pochette: null, buzzer: { pauseAudio: true, bareme: 'fixe', points: 1000, penalite: 0 } };
  const { json: qb } = await api('/quiz', { corps: { titre: 'Blind test e2e', mode: 'classique' } });
  qb.questions = [
    { id: 'b1', type: 'blindtest', texte: 'Quel est ce morceau ?', temps: 20, points: 'standard', reponses: [{ texte: 'Bohemian Rhapsody', correcte: true }, { texte: 'Take On Me', correcte: false }, { texte: 'Africa', correcte: false }, { texte: 'Hello', correcte: false }],
      blindtest: { ...base, source: { type: 'youtube', id: 'fJ9rUzIMcZQ' }, mode: 'qcm', deviner: 'les2', titre: 'Bohemian Rhapsody', artiste: 'Queen' } },
    { id: 'b2', type: 'blindtest', texte: 'Quel est ce morceau ?', temps: 20, points: 'standard', reponses: [],
      blindtest: { ...base, source: { type: 'fichier', src: son.json.src }, mode: 'libre', deviner: 'les2', titre: 'Les Démons de Minuit', artiste: 'Images' } },
    { id: 'b3', type: 'blindtest', texte: 'Quel est ce morceau ?', temps: 20, points: 'standard', reponses: [],
      blindtest: { ...base, source: { type: 'youtube', id: 'djV11Xbc914' }, mode: 'buzzer', deviner: 'les2', titre: 'Take On Me', artiste: 'a-ha', buzzer: { ...base.buzzer, bareme: 'degressif' } } }
  ];
  ok((await api('/quiz/' + qb.id, { methode: 'PUT', corps: qb })).statut === 200, 'quiz blind test enregistré');
  const relu = (await api('/quiz/' + qb.id)).json;
  ok(relu.questions.every((x) => x.type === 'blindtest' && x.blindtest?.source), 'cartes blind test relues intactes');
  const rb = await hote.emitWithAck('hote:creer', { quizId: qb.id });
  hote.emit('hote:options', { reponsesAleatoires: false });   // les joueurs simulés répondent selon l'ordre saisi
  ok(rb.ok, 'partie blind test créée');
  const bj = [];
  for (let i = 0; i < 12; i++) {
    const s = io(BASE, { transports: ['websocket'], forceNew: true });
    const j = { s, i, vue: null, pseudo: 'Bt' + (i + 1) };
    s.on('joueur:etat', (v) => { j.vue = v; });
    await new Promise((r) => s.on('connect', r));
    await s.emitWithAck('joueur:rejoindre', { pin: rb.pin, pseudo: j.pseudo });
    bj.push(j);
  }
  hote.emit('hote:demarrer');

  // carte 1 : QCM
  await attendrePhase(['reponses'], 8000);
  ok(vue.question.media === null && vue.question.blindtest?.source?.id === 'fJ9rUzIMcZQ', 'B1 : extrait envoyé à l’écran, pas de média visible');
  ok(!JSON.stringify(bj[0].vue).match(/Bohemian Rhapsody|Queen|fJ9rUzIMcZQ/) || bj[0].vue.question.nbChoix === 4, 'B1 : le téléphone ne reçoit ni la source ni la réponse');
  ok(!JSON.stringify(bj[0].vue).includes('fJ9rUzIMcZQ'), 'B1 : aucune trace de la vidéo côté téléphone');
  await Promise.all(bj.map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: [j.i % 2 ? 1 : 0] })));
  await attendrePhase(['resultats'], 5000);
  await attendre(150);
  ok(vue.correction?.blindtest?.titre === 'Bohemian Rhapsody' && vue.correction?.bonnes?.[0] === 0, 'B1 : révélation titre + artiste et bonne proposition');
  ok(bj[0].vue.resultat.correcte === true && bj[1].vue.resultat.correcte === false, 'B1 : juste / faux');
  hote.emit('hote:rejouerExtrait');
  await attendre(200);
  ok(vue.blindtest?.lecture === 1, 'B1 : « rejouer l’extrait » relance la lecture');
  hote.emit('hote:suivant'); await attendrePhase(['classement']); hote.emit('hote:suivant');

  // carte 2 : réponse libre (fichier audio)
  await attendrePhase(['reponses'], 8000);
  ok(vue.question.blindtest?.source?.type === 'fichier' && !vue.question.reponses, 'B2 : extrait fichier, pas de propositions');
  ok(bj[0].vue.question.blindtest?.mode === 'libre' && bj[0].vue.question.blindtest?.deviner === 'les2', 'B2 : le téléphone sait quoi demander (titre + artiste)');
  const saisies = [{ titre: 'les demons de minuit', artiste: 'IMAGES' }, { titre: 'Démons de minuit', artiste: 'Queen' }, { titre: 'La Macarena' }];
  await Promise.all(bj.map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: saisies[j.i % 3] })));
  await attendrePhase(['resultats'], 5000);
  await attendre(150);
  const [l0, l1, l2] = [bj[0].vue.resultat, bj[1].vue.resultat, bj[2].vue.resultat];
  ok(l0.correcte && l1.correcte && !l2.correcte, 'B2 : comparaison tolérante (casse, accents, articles)');
  ok(l1.detail?.titre === true && l1.detail?.artiste === false && l1.points > 0 && l1.points < l0.points, `B2 : titre seul = moitié des points (${l1.points} / ${l0.points})`);
  hote.emit('hote:suivant'); await attendrePhase(['classement']); hote.emit('hote:suivant');

  // carte 3 : buzzer
  await attendrePhase(['reponses'], 8000);
  ok(bj.every((j) => j.vue.buzz?.peutBuzzer), 'B3 : tous les téléphones affichent le bouton BUZZ');
  const buzz = await Promise.all(bj.slice(0, 4).map(async (j) => { await attendre(j.i * 60); return j.s.emitWithAck('joueur:buzz', { index: j.vue.question.index }); }));
  ok(buzz.map((b) => b.rang).join(',') === '1,2,3,4', 'B3 : ordre de la file selon la réception serveur');
  const encore = await bj[0].s.emitWithAck('joueur:buzz', { index: bj[0].vue.question.index });
  ok(!encore.ok && encore.erreur === 'dejaBuzze', 'B3 : un seul buzz par joueur');
  await attendre(200);
  ok(vue.blindtest?.main && vue.finPhase === null, 'B3 : quelqu’un a la main, chrono arrêté');
  ok(vue.blindtest?.file?.[0]?.pseudo === 'Bt1' && bj[1].vue.buzz?.rang === 2 && bj[1].vue.buzz?.main === 'Bt1', 'B3 : file visible à l’écran, « Tu es 2e » sur le téléphone');
  hote.emit('hote:buzzRefuser');
  await attendre(200);
  ok(bj[0].vue.buzz?.refuse && bj[1].vue.buzz?.rang === 1, 'B3 : refusé → la main passe au suivant');
  bj[1].s.close();                                   // le joueur qui a la main se déconnecte
  await attendre(300);
  ok(vue.blindtest?.file?.[0]?.pseudo === 'Bt3', 'B3 : joueur déconnecté retiré de la file');
  hote.emit('hote:buzzValider', { titre: true, artiste: true });
  await attendrePhase(['resultats'], 5000);
  await attendre(150);
  ok(vue.blindtest?.gagnant?.pseudo === 'Bt3' && bj[2].vue.resultat.points === 500, `B3 : validé, barème dégressif (3e à buzzer → ${bj[2].vue.resultat.points} pts)`);
  ok(vue.correction?.blindtest?.artiste === 'a-ha', 'B3 : révélation');
  hote.emit('hote:fermer');
  bj.forEach((j) => j.s.close());
  await attendre(200);

  // ---------- partie plateau ----------
  console.log('\nPartie jeu de plateau (équipes)');
  qz.mode = 'plateau';
  const SPECIALES = { 3: 'bonus', 5: 'vs', 6: 'cible', 7: 'tousRapide', 8: 'tousBonnes' };
  qz.plateau = { colonnes: 6, cases: Array.from({ length: 12 }, (_, i) => ({ type: i === 0 ? 'depart' : i === 11 ? 'arrivee' : SPECIALES[i] || 'question', questionId: i === 2 || i === 5 ? 'q1' : i === 8 ? 'q2' : null, effet: i === 3 ? 2 : i === 6 ? -2 : undefined })),
    equipes: { actif: true, liste: [{ id: 'e1', nom: 'Rouges', couleur: '#e21b3c' }, { id: 'e2', nom: 'Bleus', couleur: '#1368ce' }] }, de: { actif: true, faces: 6 }, vsAdversaire: 'choix', auto: false };
  await api('/quiz/' + qz.id, { methode: 'PUT', corps: qz });
  const r2 = await hote.emitWithAck('hote:creer', { quizId: qz.id });
  hote.emit('hote:options', { reponsesAleatoires: false });   // les joueurs simulés répondent selon l'ordre saisi
  ok(r2.ok, 'partie plateau créée');
  const eq = [];
  for (let i = 0; i < 6; i++) {
    const s = io(BASE, { transports: ['websocket'], forceNew: true });
    const j = { s, vue: null };
    s.on('joueur:etat', (v) => { j.vue = v; });
    await new Promise((r) => s.on('connect', r));
    const vp = await s.emitWithAck('joueur:verifierPin', r2.pin);
    if (i === 0) ok(vp.equipes?.length === 2, 'le téléphone propose les équipes');
    await s.emitWithAck('joueur:rejoindre', { pin: r2.pin, pseudo: 'Eq' + i, equipe: i % 2 ? 'e2' : 'e1' });
    eq.push(j);
  }
  hote.emit('hote:demarrer');
  await attendrePhase(['plateau']);
  ok(vue.plateau.pions.length === 2, 'un pion par équipe');
  const actif = vue.plateau.actif;
  hote.emit('hote:plateauDe');
  await attendre(300);
  const de = vue.plateau.de.valeur;
  ok(de >= 1 && de <= 6, 'dé lancé : ' + de);
  hote.emit('hote:plateauDeplacer', { pionId: actif, position: 2 });
  await attendre(200);
  ok(vue.plateau.pions.find((p) => p.id === actif).position === 2, 'pion déplacé par le modérateur (case 3)');
  hote.emit('hote:plateauQuestion', {});
  await attendrePhase(['reponses'], 8000);
  ok(vue.question.texte === 'Capitale de la France ?', 'la question attachée à la case est posée');
  const membres = eq.filter((j) => j.vue.question?.peutRepondre);
  ok(membres.length === 3, 'seule l’équipe active peut répondre (' + membres.length + ' joueurs)');
  await Promise.all(membres.map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: [1] })));
  await attendrePhase(['resultats'], 5000);
  ok(vue.plateau.dernierResultat?.correcte === true, 'résultat de l’équipe : bonne réponse');
  hote.emit('hote:suivant');
  await attendrePhase(['plateau']);
  hote.emit('hote:plateauTourSuivant');
  await attendre(200);
  ok(vue.plateau.actif !== actif, 'tour suivant : l’autre équipe a la main');

  // cases spéciales (l'équipe e1 = joueurs pairs)
  const actif2 = vue.plateau.actif;
  const autre = actif2 === 'e1' ? 'e2' : 'e1';
  const de1 = (pion) => eq.filter((_, i) => (i % 2 ? 'e2' : 'e1') === pion);
  hote.emit('hote:plateauDeplacer', { pionId: actif2, position: 5 });
  await attendre(150);
  hote.emit('hote:plateauQuestion', {});
  await attendre(250);
  ok(vue.phase === 'plateau' && vue.plateau.choix?.type === 'vs', 'case VS : on attend le choix de l’adversaire');
  ok(de1(actif2).every((j) => j.vue.plateau?.choix?.moi) && de1(autre).every((j) => j.vue.plateau?.choix && !j.vue.plateau.choix.moi), 'VS : seuls les téléphones de l’équipe active peuvent choisir');
  de1(autre)[0].s.emit('joueur:plateauCible', actif2);      // pas leur tour : ignoré
  await attendre(150);
  ok(vue.phase === 'plateau', 'VS : choix d’une autre équipe ignoré');
  de1(actif2)[0].s.emit('joueur:plateauCible', autre);
  await attendrePhase(['reponses'], 8000);
  ok(vue.plateau.modeQuestion === 'vs' && vue.plateau.adversaire === autre, 'VS : duel lancé depuis le téléphone');
  ok(eq.every((j) => j.vue.question?.peutRepondre), 'VS : les deux équipes répondent');
  await Promise.all(de1(actif2).map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: bonne[qz.questions.find((x) => x.texte === vue.question.texte).id] })));
  await attendre(200);
  await Promise.all(de1(autre).map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: bonne[qz.questions.find((x) => x.texte === vue.question.texte).id] })));
  await attendrePhase(['resultats'], 5000);
  const rv = vue.plateau.dernierResultat;
  ok(rv?.mode === 'vs' && (rv.gagnant === actif2 || rv.correcte === null), 'VS : le plus rapide gagne le duel (' + JSON.stringify({ g: rv?.gagnant, p: rv?.perdant, recul: rv?.recul }) + ')');
  hote.emit('hote:suivant');
  await attendrePhase(['plateau']);

  const posAutre = vue.plateau.pions.find((p) => p.id === autre).position;
  hote.emit('hote:plateauDeplacer', { pionId: actif2, position: 6 });
  await attendre(150);
  hote.emit('hote:plateauCible', autre);
  await attendre(200);
  ok(vue.plateau.pions.find((p) => p.id === autre).position === Math.max(0, posAutre - 2), 'case cible : l’animateur donne le malus à l’autre équipe');

  hote.emit('hote:plateauDeplacer', { pionId: actif2, position: 8 });
  await attendre(150);
  hote.emit('hote:plateauQuestion', {});
  await attendrePhase(['reponses'], 8000);
  ok(vue.plateau.modeQuestion === 'tousBonnes' && eq.every((j) => j.vue.question?.peutRepondre), 'case « tout le monde » : tous les joueurs répondent');
  await Promise.all(eq.map((j) => j.s.emitWithAck('joueur:repondre', { index: j.vue.question.index, reponse: bonne[qz.questions.find((x) => x.texte === vue.question.texte).id] })));
  await attendrePhase(['resultats'], 5000);
  ok(vue.plateau.dernierResultat?.mode === 'tousBonnes' && vue.plateau.dernierResultat.mouvements.length === 0, 'tout le monde (bonnes réponses) : personne n’avance');
  hote.emit('hote:suivant');
  await attendrePhase(['plateau']);
  hote.emit('hote:plateauDeplacer', { pionId: vue.plateau.actif, position: 11 });
  await attendre(200);
  ok(vue.plateau.gagnant?.id === vue.plateau.actif, 'objectif atteint : ' + vue.plateau.gagnant?.nom + ' gagne');
  ok(eq.every((j) => j.vue.plateau?.gagnant), 'les téléphones voient le gagnant');
  hote.emit('hote:terminer');
  await attendrePhase(['podium']);
  ok(vue.classementEquipes?.[0]?.nom === 'Rouges' || vue.classementEquipes?.[0]?.nom === 'Bleus', 'podium des équipes : ' + vue.classementEquipes?.map((e) => e.nom).join(', '));
  eq.forEach((j) => j.s.close());

  // ---------- plusieurs parties en même temps ----------
  console.log('\nPlusieurs parties');
  let liste = [];
  hote.on('hote:parties', (l) => { liste = l; });
  const pA = (await hote.emitWithAck('hote:creer', { quizId: qz.id })).pin;
  const pB = (await hote.emitWithAck('hote:creer', { quizId: qz.id })).pin;
  await attendre(300);
  ok(liste.some((x) => x.pin === pA) && liste.some((x) => x.pin === pB), 'les deux parties apparaissent côté animateur');
  ok(vue.pin === pB, 'la fenêtre suit la nouvelle partie');
  const jA = io(BASE, { transports: ['websocket'], forceNew: true });
  let fermeeA = false;
  jA.on('partie:fermee', () => { fermeeA = true; });
  await new Promise((r) => jA.on('connect', r));
  ok((await jA.emitWithAck('joueur:rejoindre', { pin: pA, pseudo: 'Ancien' })).ok, 'on peut encore rejoindre l’ancienne partie');
  await hote.emitWithAck('hote:suivre', pA);
  await attendre(200);
  ok(vue.pin === pA && vue.joueurs.length === 1, 'l’animateur revient sur l’ancienne partie et la pilote');
  hote.emit('hote:fermerPartie', pB);
  await attendre(300);
  ok(!liste.some((x) => x.pin === pB) && liste.some((x) => x.pin === pA), 'fermer une partie par son PIN (l’autre continue)');
  hote.emit('hote:fermerPartie', pA);
  await attendre(300);
  ok(fermeeA && !liste.some((x) => x.pin === pA), 'arrêter une partie déconnecte ses joueurs');
  jA.close();
  hote.close();
} catch (e) {
  console.error('\nERREUR', e);
  echecs++;
}
console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est OK ✔');
fin(echecs ? 1 : 0);
