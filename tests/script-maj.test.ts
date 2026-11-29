import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { SCRIPT, lancerDetache, guillemets } from '../app/src/majs';

const EXE = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'hostname.exe');
const aEffacer: string[] = [];
afterAll(() => { for (const d of aEffacer) fs.rmSync(d, { recursive: true, force: true }); });
function lancer(args: string[]) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout-script-'));
  aEffacer.push(d);
  const s = path.join(d, 'maj.ps1');
  fs.writeFileSync(s, SCRIPT, 'utf8');
  return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', s, '-Attendre', '999999', ...args], { encoding: 'utf8', timeout: 60000 });
}
function installation() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout base é-'));
  aEffacer.push(base);
  const prog = path.join(base, 'programme');
  fs.mkdirSync(path.join(prog, 'profil'), { recursive: true });
  fs.copyFileSync(EXE, path.join(prog, 'KApOut.exe'));
  fs.writeFileSync(path.join(prog, 'ancien.txt'), '1');
  fs.writeFileSync(path.join(prog, 'profil', 'reglages.txt'), 'profil');
  fs.mkdirSync(path.join(base, 'Donnees', 'Quiz'), { recursive: true });
  fs.writeFileSync(path.join(base, 'Donnees', 'Quiz', 'a.quiz.json'), '{}');
  fs.writeFileSync(path.join(base, 'parametres.json'), '{"port":3456}');
  const nouveau = path.join(base, 'programme.nouveau');
  fs.mkdirSync(nouveau);
  return { base, prog, nouveau };
}

describe.skipIf(process.platform !== 'win32')('script de mise à jour (Windows)', () => {
  it('dossier : remplace programme, garde profil et données, relance, supprime l’ancien', () => {
    const { base, prog, nouveau } = installation();
    fs.copyFileSync(EXE, path.join(nouveau, 'KApOut.exe'));
    fs.writeFileSync(path.join(nouveau, 'nouveau.txt'), '2');
    const r = lancer(['-Mode', 'dossier', '-Base', base, '-Exe', path.join(prog, 'KApOut.exe'), '-Nouveau', nouveau, '-Journal', path.join(base, 'maj.log')]);

    expect(fs.existsSync(path.join(prog, 'nouveau.txt'))).toBe(true);
    expect(fs.existsSync(path.join(prog, 'ancien.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(prog, 'profil', 'reglages.txt'), 'utf8')).toBe('profil');
    expect(fs.existsSync(path.join(base, 'programme.ancien'))).toBe(false);
    expect(fs.existsSync(nouveau)).toBe(false);
    expect(fs.existsSync(path.join(base, 'Donnees', 'Quiz', 'a.quiz.json'))).toBe(true);
    expect(fs.readFileSync(path.join(base, 'parametres.json'), 'utf8')).toBe('{"port":3456}');
  }, 60000);

  it('dossier : nouvelle version incomplète → retour à l’ancienne', () => {
    const { base, prog, nouveau } = installation();
    fs.writeFileSync(path.join(nouveau, 'nouveau.txt'), '2');     // pas de KApOut.exe
    lancer(['-Mode', 'dossier', '-Base', base, '-Exe', path.join(prog, 'KApOut.exe'), '-Nouveau', nouveau, '-Journal', path.join(base, 'maj.log')]);

    expect(fs.existsSync(path.join(prog, 'ancien.txt'))).toBe(true);
    expect(fs.existsSync(path.join(prog, 'KApOut.exe'))).toBe(true);
    expect(fs.existsSync(path.join(prog, 'profil', 'reglages.txt'))).toBe(true);
  }, 60000);

  it('portable : remplace l’exe', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout-portable-'));
    const exe = path.join(base, 'KApOut.exe');
    fs.copyFileSync(EXE, exe);
    fs.appendFileSync(exe, 'ANCIEN');
    fs.copyFileSync(EXE, exe + '.nouveau');
    fs.appendFileSync(exe + '.nouveau', 'NOUVEAU');
    lancer(['-Mode', 'portable', '-Base', base, '-Exe', exe, '-Nouveau', exe + '.nouveau', '-Journal', path.join(base, 'maj.log')]);

    expect(fs.readFileSync(exe).subarray(-7).toString()).toBe('NOUVEAU');
    expect(fs.existsSync(exe + '.ancien')).toBe(false);
    expect(fs.existsSync(exe + '.nouveau')).toBe(false);
  }, 60000);
});

describe('lancement du script, indépendant de KApOut', () => {
  it('guillemets : espaces, antislash final, guillemet', () => {
    expect(guillemets('C:\\Mes Documents\\')).toBe('"C:\\Mes Documents\\\\"');
    expect(guillemets('a"b')).toBe(String.raw`"a\"b"`);
  });

  it.skipIf(process.platform !== 'win32')('lancerDetache passe les arguments intacts (espaces, accents, apostrophe)', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "kapout l'essai é "));
    aEffacer.push(d);
    const s = path.join(d, 'essai.ps1');
    fs.writeFileSync(s, "param([string]$Sortie, [string]$Texte)\nSet-Content -LiteralPath $Sortie -Value $Texte -Encoding UTF8\n", 'utf8');
    const sortie = path.join(d, 'sortie é.txt');
    expect(lancerDetache(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', s, '-Sortie', sortie, '-Texte', "l'été à 2 €"])).toBe(true);
    for (let i = 0; i < 100 && !fs.existsSync(sortie); i++) await new Promise((r) => setTimeout(r, 150));
    expect(fs.readFileSync(sortie, 'utf8').replace(/^\uFEFF/, '').trim()).toBe("l'été à 2 €");
  }, 30000);
});
