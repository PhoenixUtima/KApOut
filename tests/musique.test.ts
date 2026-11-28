import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MUSIQUES, PLAYLISTS, morceaux, type Ambiance } from '@kapout/shared';

const dossier = path.join(__dirname, '../client/public/musique');
/** durée d'un OGG Vorbis : position (granule) de la dernière page / fréquence d'échantillonnage */
function dureeOgg(f: string): number {
  const b = fs.readFileSync(f);
  const freq = b.readUInt32LE(b.indexOf('vorbis') + 12);
  const der = b.lastIndexOf('OggS');
  return Number(b.readBigUInt64LE(der + 6)) / freq;
}

describe('musiques', () => {
  it('chaque morceau du catalogue a son fichier, et chaque fichier sa fiche', () => {
    for (const m of MUSIQUES) expect(fs.existsSync(path.join(dossier, m.id + '.ogg')), m.id).toBe(true);
    const fichiers = fs.readdirSync(dossier).filter((f) => f.endsWith('.ogg')).map((f) => f.replace('.ogg', ''));
    for (const f of fichiers) expect(MUSIQUES.some((m) => m.id === f), f).toBe(true);
    expect(new Set(MUSIQUES.map((m) => m.id)).size).toBe(MUSIQUES.length);
  });
  it('au moins 5 morceaux par playlist, chaque moment de la partie couvert', () => {
    for (const l of PLAYLISTS) {
      if (l !== 'melange') expect(MUSIQUES.filter((m) => m.playlist === l).length, l).toBeGreaterThanOrEqual(5);
      for (const a of ['lobby', 'plateau', 'question', 'podium'] as Ambiance[]) expect(morceaux(l, a).length, l + '/' + a).toBeGreaterThan(0);
    }
  });
  it('au moins 45 minutes de musique', () => {
    const total = MUSIQUES.reduce((t, m) => t + dureeOgg(path.join(dossier, m.id + '.ogg')), 0);
    expect(total / 60).toBeGreaterThanOrEqual(45);
  });
});
