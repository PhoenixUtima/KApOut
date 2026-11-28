// Génère ressources/icone.ico (16 à 256 px) et ressources/icone.png à partir de client/public/icone.svg.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const racine = path.resolve(import.meta.dirname, '..');
const svg = fs.readFileSync(path.join(racine, 'client/public/icone.svg'));
fs.mkdirSync(path.join(racine, 'ressources'), { recursive: true });
const tailles = [16, 24, 32, 48, 64, 128, 256];
const pngs = await Promise.all(tailles.map((t) => sharp(svg, { density: 384 }).resize(t, t).png().toBuffer()));
// format ICO : en-tête + répertoire + images PNG
const entete = Buffer.alloc(6); entete.writeUInt16LE(0, 0); entete.writeUInt16LE(1, 2); entete.writeUInt16LE(tailles.length, 4);
const rep = Buffer.alloc(16 * tailles.length);
let decalage = 6 + rep.length;
tailles.forEach((t, i) => {
  const o = i * 16;
  rep.writeUInt8(t >= 256 ? 0 : t, o); rep.writeUInt8(t >= 256 ? 0 : t, o + 1);
  rep.writeUInt16LE(1, o + 4); rep.writeUInt16LE(32, o + 6);
  rep.writeUInt32LE(pngs[i].length, o + 8); rep.writeUInt32LE(decalage, o + 12);
  decalage += pngs[i].length;
});
fs.writeFileSync(path.join(racine, 'ressources/icone.ico'), Buffer.concat([entete, rep, ...pngs]));
await sharp(svg, { density: 384 }).resize(512, 512).png().toFile(path.join(racine, 'ressources/icone.png'));
console.log('icônes générées dans ressources/');
