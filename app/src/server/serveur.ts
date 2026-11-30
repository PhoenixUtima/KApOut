// KApOut — serveur embarqué : Express (pages + API) et Socket.IO (temps réel).
// Les pages joueur sont publiques (réseau local / tunnel). L'API et le rôle « animateur » exigent la clé
// de l'appli, générée à chaque lancement et donnée seulement aux fenêtres de l'appli.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { randomInt } from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { Server, type Socket } from 'socket.io';
import {
  type ClientVersServeur, type ServeurVersClient, type DonneesSocket, type Equipe, MOTS_INTERDITS_DEFAUT, normaliserQuiz, jourQuota, usageInstance, principalDe, limiteModele, limiteGoogle, ROLES_IA, type InstanceIA, type InstanceIAPublique, type ResumePartie } from '@kapout/shared';
import { Partie, type Notification } from './partie';
import { Stockage } from './stockage';
import { cartesReseau, adresseLocale } from './reseau';
import { genererQuestions, choisirMusiques, verifierQuiz, type GestionIA } from './ia';
import { instances as nettoyerInstances } from '../parametres';
import type { Parametres } from '../parametres';

export interface Contexte {
  racine: () => string;
  cle: string;
  params: () => Parametres;
  majParams: (p: Partial<Parametres>) => Parametres;
  dossierClient: string;
  /** adresse publique (Cloudflare Tunnel) si active */
  urlPublique: () => string | null;
  corbeille?: (p: string) => Promise<void>;
  montrer?: (p: string) => void;
  ouvrir?: (p: string) => void;
}

type SocketK = Socket<ClientVersServeur, ServeurVersClient, {}, DonneesSocket>;

export function creerServeur(ctx: Contexte) {
  const stockage = new Stockage({ racine: ctx.racine, corbeille: ctx.corbeille });
  stockage.preparer();
  const parties = new Map<string, Partie>();
  let partieCourante: string | null = null;
  let port = ctx.params().port;

  const urlJoueur = () => ctx.urlPublique() || `http://${adresseLocale(ctx.params().adresseIP)}:${port}`;

  /* ---------------- Express ---------------- */
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  /** requêtes venant de l'appli : bonne clé, et jamais au travers du tunnel public */
  const estAppli = (req: { headers: http.IncomingHttpHeaders }, cle?: unknown) =>
    cle === ctx.cle && !req.headers['cf-connecting-ip'] && !req.headers['cf-ray'];
  const garde = (req: Request, res: Response, next: NextFunction) => {
    if (estAppli(req, req.headers['x-kapout-cle'])) return next();
    res.status(403).json({ erreur: 'interdit' });
  };

  const api = express.Router();
  api.use(garde);
  api.use(express.json({ limit: '40mb' }));
  const envoyer = (res: Response, fn: () => unknown) => {
    Promise.resolve().then(fn).then((v) => res.json(v ?? { ok: true })).catch((e) => {
      console.error(e);
      res.status(400).json({ erreur: e?.message || 'erreur' });
    });
  };

  api.get('/quiz', (req, res) => envoyer(res, () => stockage.listerQuiz()));
  api.post('/quiz', (req, res) => envoyer(res, () => stockage.creerQuiz(req.body?.titre, req.body?.mode)));
  api.post('/quiz/importer', (req, res) => envoyer(res, () => stockage.importerQuiz(req.body)));
  api.get('/quiz/:id', (req, res) => envoyer(res, () => {
    const q = stockage.lireQuiz(req.params.id);
    if (!q) throw new Error('introuvable');
    return q;
  }));
  api.put('/quiz/:id', (req, res) => envoyer(res, () => stockage.enregistrerQuiz({ ...req.body, id: req.params.id })));
  api.post('/quiz/:id/dupliquer', (req, res) => envoyer(res, () => stockage.dupliquerQuiz(req.params.id)));
  api.delete('/quiz/:id', (req, res) => envoyer(res, () => stockage.supprimerQuiz(req.params.id)));
  api.post('/quiz/:id/exporter', (req, res) => envoyer(res, () => {
    const p = stockage.exporterQuiz(req.params.id);
    if (!p) throw new Error('introuvable');
    ctx.montrer?.(p);
    return { chemin: p };
  }));

  api.post('/medias', (req, res) => envoyer(res, async () => {
    const m = String(req.body?.donnees || '').match(/^data:image\/[\w.+-]+;base64,(.+)$/);
    if (!m) throw new Error('imageInvalide');
    return { src: await stockage.enregistrerImage(Buffer.from(m[1], 'base64')) };
  }));
  api.post('/medias/url', (req, res) => envoyer(res, async () => {
    const url = String(req.body?.url || '');
    if (!/^https?:\/\//i.test(url)) throw new Error('urlInvalide');
    let r: globalThis.Response;
    try { r = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch { throw new Error('horsLigne'); }
    if (!r.ok) throw new Error('imageInvalide');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 30e6) throw new Error('imageTropGrande');
    return { src: await stockage.enregistrerImage(buf) };
  }));

  // fichier audio du PC pour un blind test (mp3, ogg…), gardé tel quel dans Donnees/Medias
  api.post('/medias/son', (req, res) => envoyer(res, async () => {
    const m = String(req.body?.donnees || '').match(/^data:(audio\/[\w.+-]+|video\/(?:ogg|webm|mp4));base64,(.+)$/);
    if (!m) throw new Error('sonInvalide');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 25e6) throw new Error('sonTropGrand');
    const ext = String(req.body?.nom || '').match(/\.(mp3|ogg|oga|wav|webm|flac|m4a|aac)$/i)?.[1] || ({ 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/aac': 'aac' } as Record<string, string>)[m[1]] || 'ogg';
    return { src: await stockage.enregistrerSon(buf, ext) };
  }));

  // vidéo YouTube : existe-t-elle, peut-on l'intégrer (lecteur dans l'appli) ? + titre et chaîne pour préremplir le blind test
  api.get('/youtube/:id', (req, res) => envoyer(res, async () => {
    const id = String(req.params.id);
    if (!/^[\w-]{11}$/.test(id)) throw new Error('urlInvalide');
    let r: globalThis.Response;
    try {
      r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(8000) });
    } catch { return { etat: 'horsLigne' }; }
    if (r.status === 401 || r.status === 403) return { etat: 'nonIntegrable' };
    if (!r.ok) return { etat: 'introuvable' };
    const j: any = await r.json().catch(() => ({}));
    return { etat: 'ok', titre: String(j.title || ''), chaine: String(j.author_name || '') };
  }));

  api.get('/rapports', (req, res) => envoyer(res, () => stockage.listerRapports()));
  api.get('/rapports/:f', (req, res) => envoyer(res, () => {
    const r = stockage.lireRapport(req.params.f);
    if (!r) throw new Error('introuvable');
    return r;
  }));
  api.delete('/rapports/:f', (req, res) => envoyer(res, () => stockage.supprimerRapport(req.params.f)));
  api.post('/rapports/:f/csv', (req, res) => envoyer(res, () => {
    const p = stockage.cheminRapport(String(req.params.f).replace(/\.json$/, '.csv'));
    if (!p) throw new Error('introuvable');
    if (req.body?.ouvrir) ctx.ouvrir?.(p); else ctx.montrer?.(p);
    return { chemin: p };
  }));

  api.get('/reseau', (req, res) => envoyer(res, () => ({
    cartes: cartesReseau(), choisie: adresseLocale(ctx.params().adresseIP), port, url: urlJoueur(), publique: ctx.urlPublique()
  })));
  api.get('/parties', (req, res) => envoyer(res, () => [...parties.values()]
    .filter((p) => p.phase !== 'fin')
    .map((p) => ({ pin: p.pin, titre: p.quiz.titre, phase: p.phase, joueurs: p.joueurs.size, debut: p.debut }))));

  /* ---------- instances IA (plusieurs clés Gemini) ---------- */
  const publiques = (): InstanceIAPublique[] => {
    const jour = jourQuota();
    const defaut = ctx.params().geminiModele;
    return ctx.params().geminiInstances.map(({ cle, modeles, ...i }) => {
      const p = principalDe(i, defaut);
      const aujourdhui = i.jour === jour ? modeles : {};
      const details = [p, ...Object.keys(aujourdhui).filter((m) => m !== p)].map((m) => ({
        modele: m, appels: aujourdhui[m]?.appels || 0, limite: limiteModele(i, m, defaut), sature: !!aujourdhui[m]?.sature
      }));
      return {
        ...i, appels: i.jour === jour ? i.appels : 0, fin: '••••' + cle.slice(-4), usage: usageInstance({ ...i, modeles }, jour, defaut),
        principal: p, limiteGoogle: limiteGoogle(p), limiteEffective: limiteModele(i, p, defaut), sature: details[0].sature, details
      };
    });
  };
  const majInstances = (f: (l: InstanceIA[]) => InstanceIA[]) => ctx.majParams({ geminiInstances: nettoyerInstances(f(ctx.params().geminiInstances.map((i) => ({ ...i })))) });
  const gestion: GestionIA = {
    liste: () => ctx.params().geminiInstances,
    modeleDefaut: () => ctx.params().geminiModele,
    noter: (id, n) => majInstances((l) => l.map((i) => {
      if (i.id !== id) return i;
      const jour = jourQuota();
      const x = i.jour === jour ? i : { ...i, jour, appels: 0, modeles: {} };
      const modeles = { ...x.modeles };
      if (n.modele) {
        const c = modeles[n.modele] || { appels: 0, sature: false };
        modeles[n.modele] = { appels: c.appels + (n.appel ? 1 : 0), sature: c.sature || !!n.sature };
      }
      return { ...x, appels: x.appels + (n.appel ? 1 : 0), modeles, erreur: n.erreur ?? x.erreur };
    }))
  };
  const medias = { image: (b: Buffer) => stockage.enregistrerImage(b), son: (b: Buffer, e: string) => stockage.enregistrerSon(b, e) };

  api.get('/ia/instances', (req, res) => envoyer(res, () => publiques()));
  api.post('/ia/instances', (req, res) => envoyer(res, () => {
    const b = req.body || {};
    const cle = String(b.cle || '').trim();
    if (!/^[\w.-]{20,200}$/.test(cle)) throw new Error('cleInvalide');
    if (ctx.params().geminiInstances.some((i) => i.cle === cle)) throw new Error('cleDejaLa');
    majInstances((l) => [...l, { id: '', nom: String(b.nom || '').trim() || `Clé ${l.length + 1}`, cle, modele: String(b.modele || ''), limite: Number(b.limite) || 0, roles: Array.isArray(b.roles) ? b.roles : [...ROLES_IA], actif: true, jour: '', appels: 0, modeles: {}, erreur: '' }]);
    return publiques();
  }));
  api.put('/ia/instances/:id', (req, res) => envoyer(res, () => {
    const b = req.body || {};
    majInstances((l) => l.map((i) => (i.id !== req.params.id ? i : {
      ...i,
      ...(typeof b.nom === 'string' ? { nom: b.nom } : {}),
      ...(typeof b.modele === 'string' ? { modele: b.modele } : {}),
      ...(b.limite != null ? { limite: Number(b.limite) } : {}),
      ...(Array.isArray(b.roles) ? { roles: b.roles } : {}),
      ...(typeof b.actif === 'boolean' ? { actif: b.actif } : {}),
      ...(b.remettre ? { appels: 0, modeles: {}, erreur: '' } : {})
    })));
    return publiques();
  }));
  api.delete('/ia/instances/:id', (req, res) => envoyer(res, () => { majInstances((l) => l.filter((i) => i.id !== req.params.id)); return publiques(); }));

  api.get('/params', (req, res) => envoyer(res, () => {
    const { geminiInstances, geminiCle, relaisCle, tunnelJeton, ...p } = ctx.params();
    return { ...p, aCleGemini: geminiInstances.some((i) => i.actif && i.erreur !== 'cleInvalide'), motsDeBase: MOTS_INTERDITS_DEFAUT };
  }));
  api.put('/params', (req, res) => envoyer(res, () => {
    const b = { ...(req.body || {}) };
    // port, dossier, plein écran… passent par l'appli (main) ; ici seulement ce que le serveur utilise
    const permis = ['filtrePseudos', 'motsInterdits', 'geminiModele', 'adresseIP', 'volume'];
    const p: any = {};
    for (const k of permis) if (k in b) p[k] = b[k];
    ctx.majParams(p);
    for (const pa of parties.values()) notifier(pa, { hote: true });
    return { ok: true };
  }));

  api.post('/ia/generer', (req, res) => envoyer(res, async () => {
    return await genererQuestions(gestion, req.body || {}, medias);
  }));
  api.post('/ia/verifier', (req, res) => envoyer(res, async () => {
    return await verifierQuiz(gestion, normaliserQuiz(req.body || {}));
  }));
  api.post('/ia/musiques', (req, res) => envoyer(res, async () => {
    return await choisirMusiques(gestion, normaliserQuiz(req.body || {}));
  }));

  app.use('/api', api);

  // images des quiz (noms = empreinte du contenu, impossibles à deviner)
  app.use('/medias', (req, res, next) => {
    const f = path.basename(decodeURIComponent(req.path));
    if (!/^[\w.-]+\.(webp|png|jpe?g|gif|ogg|oga|mp3|wav|webm|flac|m4a|aac)$/i.test(f)) return res.status(404).end();
    const p = path.join(stockage.dossier('Medias'), f);
    if (!fs.existsSync(p)) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(p);
  });

  // interfaces (React) : un seul index.html pour /, /modo et /ecran
  if (fs.existsSync(ctx.dossierClient)) {
    app.use(express.static(ctx.dossierClient, { index: false, maxAge: '1h' }));
    app.use((req, res) => {
      if (req.method !== 'GET') return res.status(404).end();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(ctx.dossierClient, 'index.html'));
    });
  }

  /* ---------------- Socket.IO ---------------- */
  const serveurHttp = http.createServer(app);
  // une génération IA complète (rédaction, vérification, images, sons, musiques) peut durer plusieurs minutes
  serveurHttp.requestTimeout = 15 * 60 * 1000;
  const io = new Server<ClientVersServeur, ServeurVersClient, {}, DonneesSocket>(serveurHttp, {
    cors: { origin: false },
    maxHttpBufferSize: 1e5,
    pingInterval: 10000,
    pingTimeout: 8000
  });

  const salleHote = (pin: string) => 'h:' + pin;
  const salleJoueur = (pin: string, id: string) => `j:${pin}:${id}`;

  // envoi des vues : animateur au plus toutes les 80 ms, joueurs à la demande
  const attenteHote = new Map<string, ReturnType<typeof setTimeout>>();
  /** liste des parties en cours pour l'animateur (envoyée seulement si elle a changé) */
  const resumeParties = (): ResumePartie[] => [...parties.values()].filter((p) => p.phase !== 'fin')
    .map((p) => ({ pin: p.pin, titre: p.quiz.titre, mode: p.quiz.mode, phase: p.phase, joueurs: p.joueurs.size, debut: p.debut }))
    .sort((a, b) => a.debut - b.debut);
  let dernieresParties = '';
  function diffuserParties(force = false) {
    const l = resumeParties(), t = JSON.stringify(l);
    if (!force && t === dernieresParties) return;
    dernieresParties = t;
    io.to('hotes').emit('hote:parties', l);
  }

  function notifier(p: Partie, n: Notification) {
    if (n.hote) {
      if (!attenteHote.has(p.pin)) {
        attenteHote.set(p.pin, setTimeout(() => {
          attenteHote.delete(p.pin);
          if (parties.get(p.pin) === p) io.to(salleHote(p.pin)).emit('hote:etat', p.lot(() => p.vueHote(urlJoueur())));
          diffuserParties();
        }, 80));
      }
    }
    if (n.joueurs) {
      const ids = n.joueurs === 'tous' ? [...p.joueurs.keys()] : n.joueurs;
      p.lot(() => {
        for (const id of ids) {
          const v = p.vueJoueur(id);
          if (v) io.to(salleJoueur(p.pin, id)).emit('joueur:etat', v);
        }
      });
    }
  }

  function nouveauPin(): string {
    for (let i = 0; i < 1000; i++) {
      const pin = String(randomInt(100000, 1000000));
      if (!parties.has(pin)) return pin;
    }
    throw new Error('plusDePin');
  }

  function enregistrerRapport(r: Parameters<Stockage['enregistrerRapport']>[0]) { return stockage.enregistrerRapport(r); }

  io.on('connection', (socket: SocketK) => {
    const hote = estAppli(socket.handshake, socket.handshake.auth?.cle);
    const partieDuSocket = () => (socket.data.pin ? parties.get(socket.data.pin) : undefined);

    /* ---------- joueur ---------- */
    socket.on('joueur:verifierPin', (pin, ack) => {
      if (typeof ack !== 'function') return;
      const p = parties.get(String(pin || '').trim());
      if (!p || p.phase === 'fin' || p.phase === 'podium') return ack({ ok: false, erreur: 'pinInconnu' });
      ack({ ok: true, equipes: p.avecEquipes ? p.equipes as Equipe[] : null, titre: p.quiz.titre });
    });

    let essais = 0;
    socket.on('joueur:rejoindre', (d, ack) => {
      if (typeof ack !== 'function') return;
      if (++essais > 30) return ack({ ok: false, erreur: 'tropDEssais' });
      const p = parties.get(String(d?.pin || '').trim());
      if (!p) return ack({ ok: false, erreur: 'pinInconnu' });
      const r = p.rejoindre(String(d?.pseudo || ''), d?.equipe ?? null);
      if (!r.ok) return ack(r);
      lierJoueur(p, r.joueur.id);
      ack({ ok: true, token: r.joueur.token });
      notifier(p, { joueurs: [r.joueur.id] });
      io.to(salleHote(p.pin)).emit('hote:joueurArrive', { pseudo: r.joueur.pseudo });
    });

    socket.on('joueur:reprendre', (d, ack) => {
      if (typeof ack !== 'function') return;
      const p = parties.get(String(d?.pin || ''));
      if (!p || p.phase === 'fin') return ack({ ok: false, erreur: 'pinInconnu' });
      const j = p.reprendre(String(d?.token || ''));
      if (!j) return ack({ ok: false, erreur: 'sessionInconnue' });
      lierJoueur(p, j.id);
      ack({ ok: true });
      notifier(p, { joueurs: [j.id] });
    });

    function lierJoueur(p: Partie, id: string) {
      if (socket.data.pin && socket.data.joueurId) socket.leave(salleJoueur(socket.data.pin, socket.data.joueurId));
      socket.data = { role: 'joueur', pin: p.pin, joueurId: id };
      socket.join(salleJoueur(p.pin, id));
    }

    socket.on('joueur:repondre', (d, ack) => {
      const p = partieDuSocket();
      const id = socket.data.joueurId;
      if (!p || !id || socket.data.role !== 'joueur') return typeof ack === 'function' && ack({ ok: false, erreur: 'inconnu' });
      const err = p.repondre(id, Number(d?.index), d?.reponse);
      if (typeof ack === 'function') ack(err ? { ok: false, erreur: err } : { ok: true });
    });

    socket.on('joueur:buzz', (d, ack) => {
      const p = partieDuSocket();
      const id = socket.data.joueurId;
      if (typeof ack !== 'function') return;
      if (!p || !id || socket.data.role !== 'joueur') return ack({ ok: false, erreur: 'inconnu' });
      const r = p.buzzer(id, Number(d?.index));
      ack('erreur' in r ? { ok: false, erreur: r.erreur } : { ok: true, rang: r.rang });
    });

    socket.on('joueur:pion', (forme) => {
      const p = partieDuSocket();
      if (p && socket.data.role === 'joueur' && socket.data.joueurId) p.choisirPion(socket.data.joueurId, forme);
    });

    socket.on('joueur:plateauCible', (pionId) => {
      const p = partieDuSocket();
      if (p && socket.data.role === 'joueur' && socket.data.joueurId) p.plateauCible(String(pionId), socket.data.joueurId);
    });

    socket.on('joueur:plateauChemin', (position) => {
      const p = partieDuSocket();
      if (p && socket.data.role === 'joueur' && socket.data.joueurId) p.plateauChemin(Number(position), socket.data.joueurId);
    });

    socket.on('joueur:plateauDe', () => {
      const p = partieDuSocket();
      if (p && socket.data.role === 'joueur' && socket.data.joueurId) p.joueurDe(socket.data.joueurId);
    });

    socket.on('joueur:quitter', () => {
      const p = partieDuSocket();
      if (p && socket.data.joueurId) { socket.leave(salleJoueur(p.pin, socket.data.joueurId)); p.quitter(socket.data.joueurId); }
      socket.data = {};
    });

    socket.on('disconnect', () => {
      const p = partieDuSocket();
      const id = socket.data.joueurId;
      if (!p || !id) return;
      const reste = io.sockets.adapter.rooms.get(salleJoueur(p.pin, id))?.size || 0;
      if (!reste) p.deconnecte(id);
    });

    /* ---------- animateur ---------- */
    if (!hote) return;
    const avecPartie = (fn: (p: Partie) => void) => () => { const p = partieDuSocket(); if (p) fn(p); };
    socket.join('hotes');
    socket.emit('hote:parties', resumeParties());
    const suivrePartie = (p: Partie, s: SocketK = socket) => {
      if (s.data.pin) s.leave(salleHote(s.data.pin));
      s.data = { role: 'hote', pin: p.pin };
      s.join(salleHote(p.pin));
      s.emit('hote:etat', p.vueHote(urlJoueur()));
    };
    /** toutes les fenêtres de l'appli (dont l'écran projeté) suivent la partie choisie */
    const toutesSuivent = (p: Partie) => {
      for (const s of io.of('/').sockets.values()) if (s.rooms.has('hotes') && s.data.pin !== p.pin) suivrePartie(p, s as SocketK);
    };

    socket.on('hote:creer', (d, ack) => {
      if (typeof ack !== 'function') return;
      const quiz = stockage.lireQuiz(String(d?.quizId || ''));
      if (!quiz) return ack({ ok: false, erreur: 'quizIntrouvable' });
      const pin = nouveauPin();
      const p: Partie = new Partie(pin, quiz, {
        notifier: (n) => notifier(p, n),
        enregistrerRapport,
        motsInterdits: () => [...MOTS_INTERDITS_DEFAUT, ...ctx.params().motsInterdits],
        filtreActif: () => ctx.params().filtrePseudos
      }, d?.options);
      if (p.nbQuestions === 0) return ack({ ok: false, erreur: 'aucuneQuestion' });
      parties.set(pin, p);
      partieCourante = pin;
      suivrePartie(p);
      toutesSuivent(p);
      diffuserParties();
      ack({ ok: true, pin });
    });

    socket.on('hote:suivre', (pin, ack) => {
      const p = parties.get(String(pin || partieCourante || ''));
      if (!p) return typeof ack === 'function' && ack({ ok: false, erreur: 'pinInconnu' });
      partieCourante = p.pin;
      suivrePartie(p);
      if (pin) toutesSuivent(p);
      if (typeof ack === 'function') ack({ ok: true, pin: p.pin });
    });

    socket.on('hote:demarrer', avecPartie((p) => p.demarrer()));
    socket.on('hote:suivant', avecPartie((p) => p.suivant()));
    socket.on('hote:passer', avecPartie((p) => p.passer()));
    socket.on('hote:pause', (v) => partieDuSocket()?.mettreEnPause(!!v));
    socket.on('hote:videoFinie', (n) => partieDuSocket()?.videoFinie(Number(n)));
    socket.on('hote:options', (o) => partieDuSocket()?.changerOptions(o || {}));
    socket.on('hote:terminer', avecPartie((p) => p.terminer()));
    socket.on('hote:exclure', (id) => {
      const p = partieDuSocket();
      if (!p) return;
      const salle = salleJoueur(p.pin, String(id));
      if (p.exclure(String(id))) { io.to(salle).emit('joueur:exclu'); io.in(salle).socketsLeave(salle); }
    });
    socket.on('hote:changerEquipe', (d) => partieDuSocket()?.changerEquipe(String(d?.joueurId), String(d?.equipe)));
    socket.on('hote:melangerEquipes', avecPartie((p) => p.melangerEquipes()));
    socket.on('hote:rejouerExtrait', avecPartie((p) => p.rejouerExtrait()));
    socket.on('hote:buzzValider', (d) => partieDuSocket()?.buzzValider(!!d?.titre, !!d?.artiste));
    socket.on('hote:buzzRefuser', avecPartie((p) => p.buzzRefuser()));
    socket.on('hote:fermer', avecPartie((p) => fermerPartie(p)));
    socket.on('hote:fermerPartie', (pin) => { const p = parties.get(String(pin || '')); if (p) fermerPartie(p); });
    socket.on('hote:plateauActif', (id) => partieDuSocket()?.plateauActif(String(id)));
    socket.on('hote:plateauTourSuivant', avecPartie((p) => p.plateauTourSuivant()));
    socket.on('hote:plateauDe', (d) => {
      const p = partieDuSocket();
      if (!p) return;
      const v = p.plateauDe(d?.valeur != null ? Number(d.valeur) : undefined);
      if (v != null) io.to(salleHote(p.pin)).emit('hote:de', { valeur: v, faces: p.quiz.plateau!.de.faces });
    });
    socket.on('hote:plateauAller', (d) => partieDuSocket()?.plateauAller(String(d?.pionId), Number(d?.position)));
    socket.on('hote:plateauDeplacer', (d) => partieDuSocket()?.plateauDeplacer(String(d?.pionId), Number(d?.position)));
    socket.on('hote:plateauQuestion', (d) => partieDuSocket()?.poserQuestionPlateau({ questionId: typeof d?.questionId === 'string' ? d.questionId : null }));
    socket.on('hote:plateauCible', (id) => partieDuSocket()?.plateauCible(String(id)));
    socket.on('hote:plateauChemin', (position) => partieDuSocket()?.plateauChemin(Number(position)));
    socket.on('hote:plateauAvancer', (d) => partieDuSocket()?.plateauAvancer(String(d?.pionId), Math.round(Number(d?.cases)), d?.de === true));
  });

  function fermerPartie(p: Partie) {
    p.detruire();
    parties.delete(p.pin);
    if (partieCourante === p.pin) partieCourante = null;
    io.to(salleHote(p.pin)).emit('partie:fermee');
    for (const id of p.joueurs.keys()) io.to(salleJoueur(p.pin, id)).emit('partie:fermee');
    diffuserParties();
  }

  // ménage : parties finies depuis 30 min, ou abandonnées depuis 12 h
  const menage = setInterval(() => {
    const t = Date.now();
    for (const p of parties.values()) {
      if ((p.phase === 'fin' && t - (p.fin || t) > 30 * 60e3) || t - p.derniereActivite > 12 * 3600e3) fermerPartie(p);
    }
  }, 60e3);
  menage.unref();

  function demarrer(portVoulu: number): Promise<number> {
    return new Promise((ok, ko) => {
      const essai = (pt: number, secours: boolean) => {
        const surErreur = (e: NodeJS.ErrnoException) => {
          serveurHttp.off('listening', surOk);
          if (secours && e.code === 'EADDRINUSE') essai(0, false); else ko(e);
        };
        const surOk = () => {
          serveurHttp.off('error', surErreur);
          port = (serveurHttp.address() as { port: number }).port;
          ok(port);
        };
        serveurHttp.once('error', surErreur);
        serveurHttp.once('listening', surOk);
        serveurHttp.listen(pt, '0.0.0.0');
      };
      essai(portVoulu, true);
    });
  }

  function arreter() {
    clearInterval(menage);
    for (const p of parties.values()) p.detruire();
    io.close();
    serveurHttp.close();
  }

  return { app, io, serveurHttp, stockage, parties, demarrer, arreter, urlJoueur, port: () => port };
}
