// Compile le processus principal (main + preload + serveur) avec esbuild, et copie l'interface dans app/client.
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const racine = path.resolve(import.meta.dirname, '..');
const app = path.join(racine, 'app');

await build({
  entryPoints: { main: path.join(app, 'src/main.ts'), preload: path.join(app, 'src/preload.ts'), 'serveur-seul': path.join(app, 'src/serveur-seul.ts') },
  outdir: path.join(app, 'dist'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  external: ['electron', 'sharp', 'bufferutil', 'utf-8-validate'],
  sourcemap: false, minify: false, logLevel: 'warning', legalComments: 'none'
});

// interface React compilée (client/dist) -> app/client
const src = path.join(racine, 'client', 'dist');
const dst = path.join(app, 'client');
if (fs.existsSync(src)) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true });
}
// quiz d'exemple
fs.rmSync(path.join(app, 'exemples'), { recursive: true, force: true });
fs.cpSync(path.join(racine, 'exemples'), path.join(app, 'exemples'), { recursive: true });
// icône
const ico = path.join(racine, 'ressources', 'icone.ico');
if (fs.existsSync(ico)) fs.copyFileSync(ico, path.join(app, 'icone.ico'));
console.log('app compilée');
