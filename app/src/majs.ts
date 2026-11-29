// KApOut — mises à jour en un clic, depuis les « Releases » GitHub du dépôt public.
// 1. verifier() : dernière release → version plus récente que celle-ci ?
// 2. preparer() : télécharge le bon fichier selon l'installation, vérifie son SHA-256, le prépare (dossier décompressé…)
// 3. appliquer() : lance un petit script PowerShell indépendant (lancerDetache) qui attend la fermeture de KApOut, remplace le programme,
//    relance KApOut, et remet l'ancienne version en place si quelque chose échoue.
// Les données (Donnees\, parametres.json) ne sont jamais touchées ; une copie des quiz est faite avant.
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

export const DEPOT = 'PhoenixUtima/KApOut';

/** sources (npm run dev), dossier KApOut\programme, exe portable, installateur (Program Files / AppData) */
export type Installation = 'sources' | 'dossier' | 'portable' | 'installe';

export interface InfoMaj {
  etat: 'aJour' | 'disponible' | 'sources' | 'erreur';
  actuelle: string;
  version?: string;
  notes?: string;
  erreur?: string;
}
export interface EtatMaj { etape: 'repos' | 'telechargement' | 'verification' | 'preparation' | 'pret' | 'erreur'; progression?: number; erreur?: string }

interface Fichier { name: string; browser_download_url: string; size: number }
interface Release { tag_name: string; body?: string; draft?: boolean; prerelease?: boolean; assets: Fichier[] }

/** « 1.10.0 » > « 1.9.3 » ; les suffixes (-beta) sont ignorés */
export function comparerVersions(a: string, b: string): number {
  const p = (v: string) => v.replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

/** nom du fichier de la release qui convient à cette installation */
export function nomFichier(inst: Installation, v: string): string | null {
  if (inst === 'dossier') return `KApOut-${v}-programme.zip`;
  if (inst === 'portable') return `KApOut-${v}-portable.exe`;
  if (inst === 'installe') return `KApOut-${v}-installation.exe`;
  return null;
}

/** « <sha256>  <fichier> » par ligne (format sha256sum) */
export function lireSommes(texte: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of texte.split(/\r?\n/)) {
    const r = l.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (r) m.set(r[2].trim(), r[1].toLowerCase());
  }
  return m;
}

const ENTETES = { 'User-Agent': 'KApOut-mise-a-jour', Accept: 'application/vnd.github+json' };

interface Options {
  version: string;
  installation: Installation;
  base: string;               // dossier qui contient Donnees, parametres.json, programme\ (ou l'exe portable)
  donnees: () => string;      // dossier Donnees (peut être ailleurs)
  exe: string;                // exe à relancer / remplacer (portable : le .exe d'origine, pas la copie temporaire)
  journal?: (m: string) => void;
}

export class MisesAJour {
  private release: Release | null = null;
  private pret: { version: string; chemin: string } | null = null;
  etat: EtatMaj = { etape: 'repos' };
  constructor(private o: Options) {}

  async verifier(): Promise<InfoMaj> {
    const actuelle = this.o.version;
    if (this.o.installation === 'sources') return { etat: 'sources', actuelle };
    try {
      const r = await fetch(`https://api.github.com/repos/${DEPOT}/releases/latest`, { headers: ENTETES, signal: AbortSignal.timeout(10000) });
      if (r.status === 404) return { etat: 'aJour', actuelle };            // pas encore de release publiée
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const rel = (await r.json()) as Release;
      const v = String(rel.tag_name || '').replace(/^v/i, '');
      if (rel.draft || rel.prerelease || !/^\d+\.\d+\.\d+/.test(v) || comparerVersions(v, actuelle) <= 0) return { etat: 'aJour', actuelle };
      const nom = nomFichier(this.o.installation, v);
      if (!nom || !rel.assets?.some((a) => a.name === nom)) return { etat: 'aJour', actuelle };   // pas de fichier pour ce type d'installation
      this.release = rel;
      return { etat: 'disponible', actuelle, version: v, notes: String(rel.body || '').slice(0, 4000) };
    } catch (e: any) {
      return { etat: 'erreur', actuelle, erreur: e?.name === 'TimeoutError' || e?.cause ? 'horsLigne' : String(e?.message || e) };
    }
  }

  /** télécharge, vérifie et prépare la nouvelle version (KApOut continue de tourner pendant ce temps) */
  async preparer(suivi: (e: EtatMaj) => void): Promise<void> {
    const maj = (e: EtatMaj) => { this.etat = e; suivi(e); };
    try {
      if (!this.release) { const i = await this.verifier(); if (i.etat !== 'disponible') throw new Error(i.erreur || 'aucuneMaj'); }
      const rel = this.release!;
      const v = rel.tag_name.replace(/^v/i, '');
      const nom = nomFichier(this.o.installation, v)!;
      const fichier = rel.assets.find((a) => a.name === nom)!;
      const sommes = rel.assets.find((a) => a.name === `KApOut-${v}.sha256`);
      if (!sommes) throw new Error('sommeManquante');
      const attendu = lireSommes(await (await fetch(sommes.browser_download_url, { headers: ENTETES, signal: AbortSignal.timeout(20000) })).text()).get(nom);
      if (!attendu) throw new Error('sommeManquante');

      const dossierTemp = path.join(os.tmpdir(), 'kapout-maj-' + v);
      fs.mkdirSync(dossierTemp, { recursive: true });
      const cible = path.join(dossierTemp, nom);
      maj({ etape: 'telechargement', progression: 0 });
      await telecharger(fichier.browser_download_url, cible, fichier.size, (p) => maj({ etape: 'telechargement', progression: p }));

      maj({ etape: 'verification' });
      if ((await sha256(cible)) !== attendu) { fs.rmSync(cible, { force: true }); throw new Error('fichierAbime'); }

      maj({ etape: 'preparation' });
      let chemin = cible;
      if (this.o.installation === 'dossier') {
        // décompressé à côté de programme\ (même disque : le remplacement est un simple renommage)
        chemin = path.join(this.o.base, 'programme.nouveau');
        fs.rmSync(chemin, { recursive: true, force: true });
        await decompresser(cible, chemin);
        if (!fs.existsSync(path.join(chemin, 'KApOut.exe'))) { fs.rmSync(chemin, { recursive: true, force: true }); throw new Error('archiveInvalide'); }
        fs.rmSync(cible, { force: true });
      } else if (this.o.installation === 'portable') {
        chemin = this.o.exe + '.nouveau';
        fs.copyFileSync(cible, chemin);
        fs.rmSync(cible, { force: true });
      }
      this.sauvegarderQuiz('avant-' + v);
      this.pret = { version: v, chemin };
      maj({ etape: 'pret' });
    } catch (e: any) {
      maj({ etape: 'erreur', erreur: String(e?.message || e) });
      throw e;
    }
  }

  /** lance le script de remplacement ; l'appelant doit ensuite quitter KApOut */
  appliquer(): boolean {
    if (!this.pret) return false;
    const script = path.join(os.tmpdir(), `kapout-maj-${this.pret.version}.ps1`);
    fs.writeFileSync(script, SCRIPT, 'utf8');
    const journal = path.join(this.o.base, 'mise-a-jour.log');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script,
      '-Attendre', String(process.pid), '-Mode', this.o.installation, '-Base', this.o.base, '-Exe', this.o.exe, '-Nouveau', this.pret.chemin, '-Journal', journal];
    return lancerDetache(args);
  }

  /** copie Donnees\Quiz dans Donnees\Sauvegardes (les 5 dernières sont gardées) */
  sauvegarderQuiz(etiquette: string) {
    try {
      const src = path.join(this.o.donnees(), 'Quiz');
      if (!fs.existsSync(src) || !fs.readdirSync(src).length) return;
      const dossier = path.join(this.o.donnees(), 'Sauvegardes');
      const date = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
      fs.cpSync(src, path.join(dossier, `Quiz-${etiquette.replace(/[^\w.-]/g, '')}-${date}`), { recursive: true });
      const anciennes = fs.readdirSync(dossier).filter((f) => f.startsWith('Quiz-')).sort((a, b) => fs.statSync(path.join(dossier, a)).mtimeMs - fs.statSync(path.join(dossier, b)).mtimeMs);
      for (const f of anciennes.slice(0, Math.max(0, anciennes.length - 5))) fs.rmSync(path.join(dossier, f), { recursive: true, force: true });
    } catch (e) { this.o.journal?.(String(e)); }
  }
}

async function telecharger(url: string, cible: string, taille: number, progression: (p: number) => void) {
  const r = await fetch(url, { headers: { 'User-Agent': ENTETES['User-Agent'] }, signal: AbortSignal.timeout(30 * 60 * 1000) });
  if (!r.ok || !r.body) throw new Error('telechargement ' + r.status);
  const total = Number(r.headers.get('content-length')) || taille || 0;
  let recu = 0, dernier = -1;
  const source = Readable.fromWeb(r.body as any);
  source.on('data', (c: Buffer) => {
    recu += c.length;
    const p = total ? Math.min(100, Math.floor((recu / total) * 100)) : 0;
    if (p !== dernier) { dernier = p; progression(p); }
  });
  const temp = cible + '.partiel';
  await pipeline(source, fs.createWriteStream(temp));
  fs.renameSync(temp, cible);
}

function sha256(f: string): Promise<string> {
  return new Promise((ok, ko) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(f).on('data', (c) => h.update(c)).on('error', ko).on('end', () => ok(h.digest('hex')));
  });
}

const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
/** argument entre guillemets pour une ligne de commande Windows (antislashs avant un guillemet doublés) */
export const guillemets = (a: string) => '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';

/**
 * lance PowerShell (arguments donnés) complètement séparé de KApOut, pour qu'il survive à sa fermeture.
 * Piège vécu (v1.1.0) : lancé directement en « detached », PowerShell n'a pas de console et s'arrête aussitôt ; sans
 * « detached », Windows le tue en même temps qu'Electron. On le fait donc créer par le service WMI (hors de l'arbre de
 * processus de KApOut, dans la session de l'utilisateur), et à défaut par « cmd start ».
 */
export function lancerDetache(args: string[]): boolean {
  const ligne = [POWERSHELL, ...args].map(guillemets).join(' ');
  const cmd = `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne.replace(/'/g, "''")}' }; exit [int]$r.ReturnValue`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true, timeout: 30000 });
  if (r.status === 0) return true;
  try {
    spawn('cmd.exe', ['/d', '/c', 'start', '""', '/b', POWERSHELL, ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return true;
  } catch { return false; }
}

/** décompresse un .zip avec les outils de Windows (tar, sinon Expand-Archive) : aucune dépendance en plus */
function decompresser(zip: string, dossier: string): Promise<void> {
  fs.mkdirSync(dossier, { recursive: true });
  const lancer = (cmd: string, args: string[]) => new Promise<boolean>((ok) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: 'ignore' });
    p.on('exit', (c) => ok(c === 0));
    p.on('error', () => ok(false));
  });
  return (async () => {
    if (await lancer(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', dossier])) return;
    const ps = `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dossier.replace(/'/g, "''")}' -Force`;
    if (!(await lancer('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]))) throw new Error('decompression');
  })();
}

// Script de remplacement (ASCII uniquement : PowerShell 5 lit les .ps1 sans BOM en ANSI).
export const SCRIPT = String.raw`param([int]$Attendre, [string]$Mode, [string]$Base, [string]$Exe, [string]$Nouveau, [string]$Journal)
$ErrorActionPreference = 'Stop'
function Note($m) { try { Add-Content -LiteralPath $Journal -Value ((Get-Date -Format 's') + ' ' + $m) -Encoding UTF8 } catch {} }
function Lancer($f) { try { Start-Process -FilePath $f -WorkingDirectory (Split-Path $f) } catch { Note ('relance impossible : ' + $_) } }
function Reessayer([scriptblock]$b) {
  for ($i = 0; $i -lt 60; $i++) { try { & $b; return $true } catch { Start-Sleep -Milliseconds 500 } }
  return $false
}
Note ('mise a jour (' + $Mode + ') : attente de la fermeture de KApOut')
try { Wait-Process -Id $Attendre -Timeout 60 -ErrorAction SilentlyContinue } catch {}
Start-Sleep -Milliseconds 800

if ($Mode -eq 'dossier') {
  $prog = Join-Path $Base 'programme'
  $ancien = Join-Path $Base 'programme.ancien'
  if (Test-Path -LiteralPath $ancien) { Remove-Item -LiteralPath $ancien -Recurse -Force -ErrorAction SilentlyContinue }
  if (-not (Reessayer { Rename-Item -LiteralPath $prog -NewName 'programme.ancien' })) { Note 'programme encore utilise : abandon'; Lancer (Join-Path $prog 'KApOut.exe'); exit 1 }
  try {
    Rename-Item -LiteralPath $Nouveau -NewName 'programme'
    if (-not (Test-Path -LiteralPath (Join-Path $prog 'KApOut.exe'))) { throw 'KApOut.exe absent' }
    # reglages internes des fenetres et cloudflared : repris de l'ancienne version
    $profil = Join-Path $ancien 'profil'
    if (Test-Path -LiteralPath $profil) { Move-Item -LiteralPath $profil -Destination (Join-Path $prog 'profil') -Force }
  } catch {
    Note ('echec : ' + $_ + ' -> retour a l ancienne version')
    $profilDeplace = Join-Path $prog 'profil'
    if ((Test-Path -LiteralPath $profilDeplace) -and -not (Test-Path -LiteralPath (Join-Path $ancien 'profil'))) { Move-Item -LiteralPath $profilDeplace -Destination (Join-Path $ancien 'profil') -Force }
    if (Test-Path -LiteralPath $prog) { Remove-Item -LiteralPath $prog -Recurse -Force -ErrorAction SilentlyContinue }
    Rename-Item -LiteralPath $ancien -NewName 'programme'
    Lancer (Join-Path $prog 'KApOut.exe'); exit 1
  }
  Lancer (Join-Path $prog 'KApOut.exe')
  Start-Sleep -Seconds 5
  Remove-Item -LiteralPath $ancien -Recurse -Force -ErrorAction SilentlyContinue
  Note 'termine'
}
elseif ($Mode -eq 'portable') {
  $ancien = $Exe + '.ancien'
  if (Test-Path -LiteralPath $ancien) { Remove-Item -LiteralPath $ancien -Force -ErrorAction SilentlyContinue }
  if (-not (Reessayer { Move-Item -LiteralPath $Exe -Destination $ancien })) { Note 'exe encore utilise : abandon'; Lancer $Exe; exit 1 }
  try { Move-Item -LiteralPath $Nouveau -Destination $Exe }
  catch { Note ('echec : ' + $_ + ' -> retour a l ancienne version'); Move-Item -LiteralPath $ancien -Destination $Exe -Force; Lancer $Exe; exit 1 }
  Lancer $Exe
  Start-Sleep -Seconds 5
  Remove-Item -LiteralPath $ancien -Force -ErrorAction SilentlyContinue
  Note 'termine'
}
elseif ($Mode -eq 'installe') {
  try {
    $p = Start-Process -FilePath $Nouveau -ArgumentList '/S', '--force-run' -Wait -PassThru
    Note ('installateur termine, code ' + $p.ExitCode)
    if ($p.ExitCode -ne 0) { Lancer $Exe }
  } catch { Note ('echec installateur : ' + $_); Lancer $Exe }
  Remove-Item -LiteralPath $Nouveau -Force -ErrorAction SilentlyContinue
}
`;
