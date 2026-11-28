import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('musiques', () => {
  it('chaque morceau des playlists existe dans client/public/musique', () => {
    const src = fs.readFileSync(path.join(__dirname, '../client/src/lib/sons.ts'), 'utf8');
    const bloc = src.slice(src.indexOf('const PLAYLISTS'), src.indexOf('let playlist'));
    const noms = new Set([...bloc.matchAll(/'([a-z]+-[a-z]+|podium)'/g)].map((m) => m[1]));
    expect(noms.size).toBeGreaterThanOrEqual(13);
    for (const n of noms) expect(fs.existsSync(path.join(__dirname, '../client/public/musique', n + '.ogg')), n).toBe(true);
  });
});
