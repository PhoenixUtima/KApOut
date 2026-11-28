// Développement : serveur KApOut (sans Electron, rechargé à chaque modification) + Vite (interface à chaud).
// Modérateur : http://localhost:5173/modo?cle=dev   Écran projeté : /ecran?cle=dev   Joueur : http://<ip>:5173/
import { spawn } from 'child_process';
import { context } from 'esbuild';
import path from 'path';

const racine = path.resolve(import.meta.dirname, '..');
const PORT = process.env.KAPOUT_PORT || '3456';
let serveur = null;
const relancer = () => {
  serveur?.kill();
  serveur = spawn(process.execPath, [path.join(racine, 'app/dist/serveur-seul.js')], { stdio: 'inherit', env: { ...process.env, KAPOUT_PORT: PORT, KAPOUT_CLE: 'dev' } });
};
const ctx = await context({
  entryPoints: { 'serveur-seul': path.join(racine, 'app/src/serveur-seul.ts') }, outdir: path.join(racine, 'app/dist'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'sharp', 'bufferutil', 'utf-8-validate'], logLevel: 'warning',
  plugins: [{ name: 'relance', setup(b) { b.onEnd((r) => { if (!r.errors.length) relancer(); }); } }]
});
await ctx.watch();
const vite = spawn('npm', ['--workspace', 'client', 'run', 'dev'], { stdio: 'inherit', shell: true, cwd: racine, env: { ...process.env, KAPOUT_PORT: PORT } });
console.log('\n  Modérateur : http://localhost:5173/modo?cle=dev\n');
const fin = () => { serveur?.kill(); vite.kill(); ctx.dispose(); process.exit(0); };
process.on('SIGINT', fin);
