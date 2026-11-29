// KApOut - application de bureau (processus principal Electron + serveur embarqué)
// Structure installée (même principe que JDR Tools) :
//   KApOut\
//     KApOut.lnk           raccourci
//     Donnees\             Quiz, Medias, Rapports (copier ce dossier = sauvegarder / partager)
//     parametres.json      réglages (créé automatiquement)
//     programme\           ce programme (KApOut.exe + moteur) — ne rien modifier
//       profil\            réglages internes des fenêtres
'use strict';
import { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, screen } from 'electron';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { lireParams, ecrireParams, nettoyerParams, estRelais, type Parametres } from './parametres';
import { creerServeur } from './server/serveur';
import { Tunnel } from './tunnel';
import { MisesAJour, type Installation } from './majs';

const NOM = 'KApOut';
const EXE_DIR = path.dirname(process.execPath);
const PORTABLE = process.env.PORTABLE_EXECUTABLE_DIR;   // version « portable » d'electron-builder (un seul .exe)

/** Dossier de l'appli (celui qui contient Donnees et parametres.json) */
function dossierBase(): string {
  if (!app.isPackaged) return path.resolve(__dirname, '..', '..');           // sources : racine du dépôt
  if (PORTABLE) return PORTABLE;                                             // à côté du .exe portable
  if (path.basename(EXE_DIR).toLowerCase() === 'programme') return path.dirname(EXE_DIR); // dossier KApOut\programme
  return path.join(app.getPath('documents'), NOM);                           // installé (Program Files…) : Documents\KApOut
}
const BASE = dossierBase();
fs.mkdirSync(BASE, { recursive: true });
const CONF = path.join(BASE, 'parametres.json');
const RESSOURCES = path.join(__dirname, '..');                 // app/ (dist/, client/, icone.ico)
const CLIENT = path.join(RESSOURCES, 'client');
const ICONE = path.join(RESSOURCES, 'icone.ico');

if (app.isPackaged && !PORTABLE && path.basename(EXE_DIR).toLowerCase() === 'programme') app.setPath('userData', path.join(EXE_DIR, 'profil'));
app.setAppUserModelId('KApOut.Quiz');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

/* ---------- réglages ---------- */
let params: Parametres = lireParams(CONF);
const enregistrer = () => ecrireParams(CONF, params);
// la clé du relais doit rester la même d'un lancement à l'autre : on l'écrit dès qu'elle vient d'être créée
try { if (fs.existsSync(CONF) && !fs.readFileSync(CONF, 'utf8').includes(params.relaisCle)) enregistrer(); } catch {}
if (!fs.existsSync(CONF)) enregistrer();

/* ---------- dossier des données ---------- */
function racine(): string {
  const d = params.dossierDonnees && fs.existsSync(params.dossierDonnees) ? params.dossierDonnees : path.join(BASE, 'Donnees');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/* ---------- mises à jour ---------- */
const INSTALLATION: Installation = !app.isPackaged ? 'sources' : PORTABLE ? 'portable' : path.basename(EXE_DIR).toLowerCase() === 'programme' ? 'dossier' : 'installe';
const EXE = (PORTABLE && process.env.PORTABLE_EXECUTABLE_FILE) || process.execPath;
const majs = new MisesAJour({ version: app.getVersion(), installation: INSTALLATION, base: BASE, donnees: racine, exe: EXE, journal: (m) => console.error(m) });
let majEnCours = false;

/** première ouverture d'une nouvelle version : copie de sécurité des quiz, restes d'une mise à jour effacés */
function apresMiseAJour() {
  if (!app.isPackaged) return;
  for (const reste of [path.join(BASE, 'programme.ancien'), path.join(BASE, 'programme.nouveau'), EXE + '.ancien', EXE + '.nouveau']) {
    if (reste !== process.execPath && fs.existsSync(reste)) { try { fs.rmSync(reste, { recursive: true, force: true }); } catch {} }
  }
  if (params.derniereVersion === app.getVersion()) return;
  majs.sauvegarderQuiz('de-' + (params.derniereVersion || 'ancienne-version'));
  params.derniereVersion = app.getVersion();
  enregistrer();
}

/* ---------- serveur embarqué ---------- */
const CLE = crypto.randomBytes(24).toString('base64url');   // clé de l'appli (change à chaque lancement)
const tunnel = new Tunnel(path.join(app.getPath('userData'), 'cloudflared.exe'));
const serveur = creerServeur({
  racine, cle: CLE, dossierClient: CLIENT,
  params: () => params,
  majParams: (p) => { params = nettoyerParams({ ...params, ...p }); enregistrer(); return params; },
  urlPublique: () => tunnel.url,
  corbeille: (p) => shell.trashItem(p),
  montrer: (p) => shell.showItemInFolder(p),
  ouvrir: (p) => { shell.openPath(p); }
});
let port = 0;

/* ---------- quiz d'exemple au premier lancement (dossier Quiz vide) ---------- */
function installerExemples() {
  try {
    const marque = path.join(racine(), '.exemples');   // une seule fois : supprimer les exemples ne les fait pas revenir
    if (fs.existsSync(marque)) return;
    fs.writeFileSync(marque, '');
    const src = path.join(RESSOURCES, 'exemples');
    const dst = path.join(racine(), 'Quiz');
    fs.mkdirSync(dst, { recursive: true });
    if (!fs.existsSync(src) || fs.readdirSync(dst).some((f) => f.endsWith('.quiz.json'))) return;
    for (const f of fs.readdirSync(src)) if (f.endsWith('.quiz.json')) fs.writeFileSync(path.join(dst, f), fs.readFileSync(path.join(src, f)));
  } catch (e) { console.error(e); }
}

/* ---------- raccourcis Bureau + menu Démarrer + dossier de l'appli (premier lancement) ---------- */
/** exe lancé depuis build\KApOut\programme du dépôt */
const copieDeTest = () => /[\\/]build[\\/]KApOut[\\/]programme[\\/]/i.test(process.execPath);

function creerRaccourcis() {
  if (!app.isPackaged || params.raccourcis) return;
  // copie de test dans le dépôt (build\KApOut) : ne jamais toucher aux raccourcis ni au pare-feu de la vraie installation
  if (copieDeTest()) return;
  const cibles = [
    path.join(app.getPath('desktop'), NOM + '.lnk'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', NOM + '.lnk')
  ];
  if (!PORTABLE && path.basename(EXE_DIR).toLowerCase() === 'programme') cibles.push(path.join(BASE, NOM + '.lnk'));
  const exe = PORTABLE && process.env.PORTABLE_EXECUTABLE_FILE ? process.env.PORTABLE_EXECUTABLE_FILE : process.execPath;
  for (const c of cibles) {
    try {
      shell.writeShortcutLink(c, fs.existsSync(c) ? 'replace' : 'create', {
        target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0,
        description: 'KApOut - quiz en temps réel', appUserModelId: 'KApOut.Quiz'
      });
    } catch (e) { console.error(e); }
  }
  params.raccourcis = true;
  enregistrer();
}

/* ---------- pare-feu Windows ---------- */
function autoriserPareFeu(): Promise<boolean> {
  return new Promise((ok) => {
    if (process.platform !== 'win32') return ok(true);
    const exe = (PORTABLE && process.env.PORTABLE_EXECUTABLE_FILE) || process.execPath;
    const regle = `advfirewall firewall add rule name="${NOM}" dir=in action=allow program="${exe}" enable=yes profile=any`;
    const suppr = `advfirewall firewall delete rule name="${NOM}"`;
    // une seule fenêtre de confirmation Windows (UAC) pour supprimer l'ancienne règle et créer la nouvelle
    const cmd = `Start-Process -FilePath cmd.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '/c netsh ${suppr.replace(/'/g, "''")} >nul & netsh ${regle.replace(/'/g, "''")}'`;
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true });
    p.on('exit', (code) => ok(code === 0));
    p.on('error', () => ok(false));
  });
}

async function questionPareFeu() {
  if (!app.isPackaged || params.pareFeu || copieDeTest()) return;
  const r = await dialog.showMessageBox({
    type: 'info', title: NOM, icon: ICONE,
    message: 'Autoriser KApOut sur le réseau local ?',
    detail: "Les joueurs rejoignent la partie avec leur téléphone, en scannant le QR code. Pour cela, leur téléphone doit pouvoir joindre ce PC sur le Wi-Fi.\n\n" +
      "Windows va demander une confirmation (pare-feu). KApOut n'ouvre que son propre port, uniquement pour le jeu.\n\nVous pourrez refaire cette autorisation plus tard dans Paramètres.",
    buttons: ['Autoriser', 'Plus tard'], defaultId: 0, cancelId: 1, noLink: true
  });
  params.pareFeu = true;
  enregistrer();
  if (r.response === 0) await autoriserPareFeu();
}

/* ---------- fenêtres ---------- */
let fenetre: BrowserWindow | null = null;
let projection: BrowserWindow | null = null;

const webPrefs = () => ({
  preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false,
  autoplayPolicy: 'no-user-gesture-required' as const
});

function brancherFenetre(w: BrowserWindow) {
  w.on('page-title-updated', (e) => e.preventDefault());
  w.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { w.setFullScreen(!w.isFullScreen()); e.preventDefault(); }
    else if (input.key === 'F12') { w.webContents.toggleDevTools(); e.preventDefault(); }
  });
  // liens externes (aide, Google AI Studio…) : navigateur par défaut
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(`http://localhost:${port}`)) shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`http://localhost:${port}/`)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
  w.on('enter-full-screen', () => w.webContents.send('fenetre:pleinEcran', true));
  w.on('leave-full-screen', () => w.webContents.send('fenetre:pleinEcran', false));
}

function creerFenetre(avecIntro: boolean) {
  fenetre = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, show: false,
    backgroundColor: '#1e0b3d', icon: ICONE, autoHideMenuBar: true, title: NOM,
    fullscreen: !!params.pleinEcran, webPreferences: webPrefs()
  });
  brancherFenetre(fenetre);
  fenetre.once('ready-to-show', () => fenetre?.show());
  const q = new URLSearchParams({ cle: CLE, intro: avecIntro && params.cinematique ? '1' : '0' });
  fenetre.loadURL(`http://localhost:${port}/modo?${q}`);
  fenetre.on('closed', () => { fenetre = null; projection?.close(); });
}

function ouvrirProjection() {
  if (projection) { projection.show(); projection.focus(); return; }
  const ecrans = screen.getAllDisplays();
  const principal = screen.getPrimaryDisplay();
  const autre = ecrans.find((d) => d.id !== principal.id);
  const zone = (autre || principal).workArea;
  projection = new BrowserWindow({
    x: zone.x + 40, y: zone.y + 40, width: Math.min(1280, zone.width - 80), height: Math.min(760, zone.height - 80),
    backgroundColor: '#1e0b3d', icon: ICONE, autoHideMenuBar: true, title: NOM + ' — Écran projeté',
    webPreferences: webPrefs()
  });
  brancherFenetre(projection);
  // un 2e écran (vidéoprojecteur) est branché : on s'y met directement en plein écran
  if (autre) projection.once('ready-to-show', () => projection?.setFullScreen(true));
  projection.loadURL(`http://localhost:${port}/ecran?${new URLSearchParams({ cle: CLE })}`);
  projection.on('closed', () => { projection = null; fenetre?.webContents.send('projection:etat', false); });
  fenetre?.webContents.send('projection:etat', true);
}

/* ---------- pont avec l'interface ---------- */
const fenetreDe = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender);

ipcMain.handle('params:get', () => ({
  cinematique: params.cinematique, pleinEcran: params.pleinEcran, port: params.port, portActuel: port,
  tunnel: params.tunnel, tunnelAdresse: params.tunnelAdresse, aJetonTunnel: !!params.tunnelJeton, relais: estRelais(params.tunnelAdresse), dossier: racine(), dossierPerso: !!params.dossierDonnees, version: app.getVersion(), appli: app.isPackaged,
  majsAuto: params.majsAuto, installation: INSTALLATION
}));
ipcMain.handle('params:set', (e, p: Partial<Parametres>) => {
  const permis: (keyof Parametres)[] = ['cinematique', 'pleinEcran', 'port', 'tunnelAdresse', 'tunnelJeton', 'majsAuto'];
  const n: any = {};
  for (const k of permis) if (p && k in p) n[k] = (p as any)[k];
  params = nettoyerParams({ ...params, ...n });
  enregistrer();
  return true;
});
ipcMain.handle('fenetre:pleinEcran', (e, v?: boolean) => {
  const w = fenetreDe(e);
  if (!w) return false;
  w.setFullScreen(typeof v === 'boolean' ? v : !w.isFullScreen());
  return w.isFullScreen();
});
ipcMain.handle('fenetre:estPleinEcran', (e) => !!fenetreDe(e)?.isFullScreen());
ipcMain.handle('projection:ouvrir', () => { ouvrirProjection(); return true; });
ipcMain.handle('projection:fermer', () => { projection?.close(); return true; });
ipcMain.handle('projection:etat', () => !!projection);
ipcMain.handle('donnees:ouvrir', () => shell.openPath(racine()));
ipcMain.handle('donnees:choisir', async (e) => {
  const w = fenetreDe(e);
  const opts: Electron.OpenDialogOptions = { title: 'Dossier des données de KApOut', defaultPath: racine(), properties: ['openDirectory', 'createDirectory'] };
  const r = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
  if (r.canceled || !r.filePaths[0]) return null;
  params.dossierDonnees = path.resolve(r.filePaths[0]) === path.join(BASE, 'Donnees') ? '' : r.filePaths[0];
  enregistrer();
  serveur.stockage.preparer();
  return racine();
});
ipcMain.handle('donnees:defaut', () => { params.dossierDonnees = ''; enregistrer(); serveur.stockage.preparer(); return racine(); });
ipcMain.handle('parefeu:autoriser', () => autoriserPareFeu());
const tunnelFixe = () => (params.tunnelJeton && params.tunnelAdresse && !estRelais(params.tunnelAdresse) ? { jeton: params.tunnelJeton, adresse: params.tunnelAdresse } : undefined);
const tunnelRelais = () => (params.tunnelAdresse && estRelais(params.tunnelAdresse) ? { adresse: params.tunnelAdresse, cle: params.relaisCle } : undefined);
ipcMain.handle('tunnel:etat', () => tunnel.etat());
ipcMain.handle('tunnel:activer', async (e, v: boolean) => {
  params.tunnel = !!v; enregistrer();
  if (v) await tunnel.demarrer(port, (et) => fenetre?.webContents.send('tunnel:etat', et), tunnelFixe(), tunnelRelais());
  else tunnel.arreter();
  return tunnel.etat();
});
ipcMain.handle('majs:verifier', () => majs.verifier());
ipcMain.handle('majs:etat', () => majs.etat);
// l'interface a déjà demandé confirmation : téléchargement, vérification, puis KApOut se ferme et le script le relance
ipcMain.handle('majs:installer', async () => {
  if (majEnCours) return false;
  majEnCours = true;
  const envoyer = (et: unknown) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send('majs:etat', et); };
  try {
    await majs.preparer(envoyer);
    if (!majs.appliquer()) throw new Error('preparation');
    setTimeout(() => app.quit(), 800);
    return true;
  } catch {
    majEnCours = false;
    return false;
  }
});
ipcMain.handle('app:redemarrer', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('app:quitter', () => { setTimeout(() => app.quit(), 50); return true; });

/* ---------- démarrage ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); }
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const OK = new Set(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write']);
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(OK.has(perm)));
    apresMiseAJour();
    installerExemples();
    creerRaccourcis();
    await questionPareFeu();
    try {
      port = await serveur.demarrer(params.port);
    } catch (e: any) {
      dialog.showErrorBox(NOM, 'Le serveur du jeu ne démarre pas : ' + (e?.message || e));
      app.quit();
      return;
    }
    if (port !== params.port) {
      dialog.showMessageBox({ type: 'warning', title: NOM, message: `Le port ${params.port} est déjà utilisé.`, detail: `KApOut utilise le port ${port} pour cette fois. Vous pouvez choisir un autre port dans Paramètres.` });
    }
    creerFenetre(true);
    if (params.tunnel) tunnel.demarrer(port, (et) => fenetre?.webContents.send('tunnel:etat', et), tunnelFixe(), tunnelRelais()).catch(() => {});
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { tunnel.arreter(); serveur.arreter(); });
}
