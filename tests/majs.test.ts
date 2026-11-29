import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { comparerVersions, nomFichier, lireSommes } from '../app/src/majs';
import { lireParams, ecrireParams, PARAMS_DEFAUT } from '../app/src/parametres';

describe('mises à jour', () => {
  it('compare les versions numériquement', () => {
    expect(comparerVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(comparerVersions('v1.1.0', '1.1.0')).toBe(0);
    expect(comparerVersions('1.0.9', '1.1.0')).toBeLessThan(0);
    expect(comparerVersions('2.0.0-beta', '1.9.9')).toBeGreaterThan(0);
  });
  it('choisit le fichier selon le type d’installation', () => {
    expect(nomFichier('dossier', '1.1.0')).toBe('KApOut-1.1.0-programme.zip');
    expect(nomFichier('portable', '1.1.0')).toBe('KApOut-1.1.0-portable.exe');
    expect(nomFichier('installe', '1.1.0')).toBe('KApOut-1.1.0-installation.exe');
    expect(nomFichier('sources', '1.1.0')).toBeNull();
  });
  it('lit le fichier d’empreintes (format sha256sum)', () => {
    const h = 'a'.repeat(64);
    const m = lireSommes(`${h}  KApOut-1.1.0-programme.zip\r\n${'b'.repeat(64)} *KApOut-1.1.0-portable.exe\nligne invalide\n`);
    expect(m.get('KApOut-1.1.0-programme.zip')).toBe(h);
    expect(m.get('KApOut-1.1.0-portable.exe')).toBe('b'.repeat(64));
    expect(m.size).toBe(2);
  });
});

describe('parametres.json', () => {
  it('garde les clés inconnues (écrites par une autre version) et écrit sans fichier temporaire restant', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout-params-'));
    const f = path.join(d, 'parametres.json');
    fs.writeFileSync(f, '﻿' + JSON.stringify({ port: 4000, optionFuture: { a: 1 }, tunnelJeton: 'eyJabc' }));
    const p = lireParams(f);
    expect(p.port).toBe(4000);
    expect(p.majsAuto).toBe(true);
    ecrireParams(f, { ...p, volume: 0.5 });
    const relu = JSON.parse(fs.readFileSync(f, 'utf8'));
    expect(relu.optionFuture).toEqual({ a: 1 });
    expect(relu.tunnelJeton).toBe('eyJabc');
    expect(relu.volume).toBe(0.5);
    expect(fs.existsSync(f + '.tmp')).toBe(false);
    fs.rmSync(d, { recursive: true, force: true });
  });
  it('réglages illisibles : valeurs par défaut', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kapout-params-'));
    const f = path.join(d, 'parametres.json');
    fs.writeFileSync(f, '{ pas du json');
    expect(lireParams(f).port).toBe(PARAMS_DEFAUT.port);
    fs.rmSync(d, { recursive: true, force: true });
  });
});
