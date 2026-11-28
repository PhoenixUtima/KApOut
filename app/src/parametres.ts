// KApOut — réglages enregistrés dans parametres.json (à côté du dossier programme).
import fs from 'fs';

export interface Parametres {
  cinematique: boolean;
  pleinEcran: boolean;
  port: number;
  raccourcis: boolean;          // raccourcis déjà créés (premier lancement fait)
  pareFeu: boolean;             // question du pare-feu déjà posée
  dossierDonnees: string;       // vide = Donnees à côté du programme
  adresseIP: string;            // carte réseau choisie (vide = automatique)
  filtrePseudos: boolean;
  motsInterdits: string[];      // ajoutés à la liste de base
  geminiCle: string;
  geminiModele: string;
  tunnel: boolean;              // adresse publique Cloudflare au démarrage
  volume: number;               // 0 à 1
}

export const PARAMS_DEFAUT: Parametres = {
  cinematique: true, pleinEcran: false, port: 3456, raccourcis: false, pareFeu: false, dossierDonnees: '',
  adresseIP: '', filtrePseudos: true, motsInterdits: [], geminiCle: '', geminiModele: 'gemini-flash-latest',
  tunnel: false, volume: 0.8
};

export function lireParams(fichier: string): Parametres {
  try { return nettoyerParams({ ...PARAMS_DEFAUT, ...JSON.parse(fs.readFileSync(fichier, 'utf8').replace(/^\uFEFF/, '')) }); }
  catch { return { ...PARAMS_DEFAUT }; }
}

export function ecrireParams(fichier: string, p: Parametres) {
  try { fs.writeFileSync(fichier, JSON.stringify(p, null, 2), 'utf8'); } catch (e) { console.error(e); }
}

export function nettoyerParams(p: any): Parametres {
  const d = PARAMS_DEFAUT;
  const b = (v: unknown, x: boolean) => (typeof v === 'boolean' ? v : x);
  const s = (v: unknown, x: string, max = 300) => (typeof v === 'string' ? v.slice(0, max) : x);
  const port = Number(p?.port);
  return {
    cinematique: b(p?.cinematique, d.cinematique),
    pleinEcran: b(p?.pleinEcran, d.pleinEcran),
    port: Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : d.port,
    raccourcis: b(p?.raccourcis, d.raccourcis),
    pareFeu: b(p?.pareFeu, d.pareFeu),
    dossierDonnees: s(p?.dossierDonnees, d.dossierDonnees, 1000),
    adresseIP: s(p?.adresseIP, d.adresseIP, 50),
    filtrePseudos: b(p?.filtrePseudos, d.filtrePseudos),
    motsInterdits: Array.isArray(p?.motsInterdits) ? p.motsInterdits.filter((x: unknown) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().slice(0, 40)).slice(0, 500) : [],
    geminiCle: s(p?.geminiCle, d.geminiCle, 200).trim(),
    geminiModele: s(p?.geminiModele, d.geminiModele, 80).trim() || d.geminiModele,
    tunnel: b(p?.tunnel, d.tunnel),
    volume: typeof p?.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : d.volume
  };
}
