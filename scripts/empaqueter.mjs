// Fabrique les versions Windows de KApOut (après « npm run build ») :
//   build/dist/KApOut-<v>-portable.exe     un seul fichier, données à côté de l'exe
//   build/dist/KApOut-<v>-installation.exe installateur classique (données dans Documents\KApOut)
//   build/KApOut/                           dossier prêt à copier : KApOut\programme\KApOut.exe + KApOut\Donnees\
// Les dépendances sont déjà incluses dans dist/main.js (esbuild), sauf sharp (module natif) copié à part.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { build, Platform } from 'electron-builder';

const racine = path.resolve(import.meta.dirname, '..');
const appDir = path.join(racine, 'app');
const stage = path.join(racine, 'build', 'app-stage');
const sortie = path.join(racine, 'build', 'dist');
const version = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')).version;
const electronVersion = JSON.parse(fs.readFileSync(path.join(racine, 'node_modules/electron/package.json'), 'utf8')).version;

for (const f of ['dist/main.js', 'dist/preload.js', 'client/index.html']) {
  if (!fs.existsSync(path.join(appDir, f))) { console.error(`app/${f} manquant : lance d'abord « npm run build »`); process.exit(1); }
}
if (!fs.existsSync(path.join(racine, 'ressources/icone.ico'))) { console.error('ressources/icone.ico manquant : lance « npm run icones »'); process.exit(1); }

// ---------- dossier de préparation ----------
console.log('Préparation…');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
fs.cpSync(path.join(appDir, 'dist'), path.join(stage, 'dist'), { recursive: true, filter: (s) => !s.endsWith('serveur-seul.js') });
fs.cpSync(path.join(appDir, 'client'), path.join(stage, 'client'), { recursive: true });
fs.copyFileSync(path.join(racine, 'ressources/icone.ico'), path.join(stage, 'icone.ico'));
fs.cpSync(path.join(racine, 'exemples'), path.join(stage, 'exemples'), { recursive: true });
const sharpVersion = JSON.parse(fs.readFileSync(path.join(racine, 'node_modules/sharp/package.json'), 'utf8')).version;
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({
  name: 'kapout', productName: 'KApOut', version, description: 'KApOut - quiz en temps réel', author: 'KApOut',
  main: 'dist/main.js', dependencies: { sharp: sharpVersion }
}, null, 2));
// sharp et ses dépendances (copiés depuis node_modules : pas besoin d'Internet)
function copierModule(nom) {
  const src = path.join(racine, 'node_modules', nom);
  const dst = path.join(stage, 'node_modules', nom);
  if (fs.existsSync(dst)) return;
  if (!fs.existsSync(src)) throw new Error('module introuvable : ' + nom);
  fs.cpSync(src, dst, { recursive: true, dereference: true });
  const pj = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
  for (const d of Object.keys(pj.dependencies || {})) copierModule(d);
}
copierModule('sharp');
copierModule('@img/sharp-win32-x64');

// ---------- electron-builder ----------
const config = {
  appId: 'fr.kapout.app',
  productName: 'KApOut',
  executableName: 'KApOut',
  copyright: 'KApOut',
  electronVersion,
  directories: { app: stage, output: sortie },
  files: ['**/*'],
  asar: true,
  asarUnpack: ['node_modules/sharp/**', 'node_modules/@img/**'],
  npmRebuild: false,
  nodeGypRebuild: false,
  compression: 'normal',
  win: {
    icon: path.join(racine, 'ressources/icone.ico'),
    target: [{ target: 'dir', arch: ['x64'] }, { target: 'portable', arch: ['x64'] }, { target: 'nsis', arch: ['x64'] }],
    signAndEditExecutable: true
  },
  portable: { artifactName: 'KApOut-${version}-portable.exe' },
  nsis: {
    artifactName: 'KApOut-${version}-installation.exe',
    oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: 'KApOut',
    installerIcon: path.join(racine, 'ressources/icone.ico'), uninstallerIcon: path.join(racine, 'ressources/icone.ico'),
    language: '1036'
  }
};
console.log('electron-builder…');
await build({ targets: Platform.WINDOWS.createTarget(), config, projectDir: stage, publish: 'never' });

// ---------- dossier KApOut\programme ----------
const deplie = path.join(sortie, 'win-unpacked');
const dossier = path.join(racine, 'build', 'KApOut');
fs.rmSync(dossier, { recursive: true, force: true });
fs.cpSync(deplie, path.join(dossier, 'programme'), { recursive: true });
for (const d of ['Quiz', 'Medias', 'Rapports']) fs.mkdirSync(path.join(dossier, 'Donnees', d), { recursive: true });
fs.copyFileSync(path.join(racine, 'LISEZ-MOI.txt'), path.join(dossier, 'LISEZ-MOI.txt'));

// ---------- fichiers de la mise à jour en un clic (Releases GitHub) ----------
// KApOut-<v>-programme.zip : contenu de programme\ (installations « dossier ») ; KApOut-<v>.sha256 : empreintes vérifiées avant d'installer
const zip = path.join(sortie, `KApOut-${version}-programme.zip`);
fs.rmSync(zip, { force: true });
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const entrees = fs.readdirSync(path.join(dossier, 'programme'));
const rz = spawnSync(tar, ['-a', '-cf', zip, '-C', path.join(dossier, 'programme'), ...entrees], { stdio: 'inherit' });
if (rz.status !== 0 || !fs.existsSync(zip)) { console.error('zip du programme impossible'); process.exit(1); }
const publies = [`KApOut-${version}-programme.zip`, `KApOut-${version}-portable.exe`, `KApOut-${version}-installation.exe`].filter((f) => fs.existsSync(path.join(sortie, f)));
const empreinte = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(sortie, f))).digest('hex');
fs.writeFileSync(path.join(sortie, `KApOut-${version}.sha256`), publies.map((f) => `${empreinte(f)}  ${f}`).join('\n') + '\n');

console.log('\nTerminé :');
for (const f of fs.readdirSync(sortie)) if (/\.(exe|zip|sha256)$/.test(f)) console.log('  build/dist/' + f + '  (' + (fs.statSync(path.join(sortie, f)).size / 1e6).toFixed(0) + ' Mo)');
console.log('  build/KApOut/  (dossier : programme\\KApOut.exe + Donnees)');
