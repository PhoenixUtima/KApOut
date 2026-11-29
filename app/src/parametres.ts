// KApOut — réglages enregistrés dans parametres.json (à côté du dossier programme).
import fs from 'fs';
import crypto from 'crypto';
import { ROLES_IA, type InstanceIA, type CompteModele } from '@kapout/shared';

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
  geminiCle: string;            // ancienne clé unique : reprise dans geminiInstances puis vidée
  geminiInstances: InstanceIA[]; // plusieurs clés Gemini, chacune avec ses rôles et son compteur du jour
  geminiModele: string;
  tunnel: boolean;              // adresse publique Cloudflare au démarrage
  tunnelAdresse: string;        // tunnel nommé : adresse fixe (ex. https://kapout.mondomaine.fr)
  tunnelJeton: string;          // tunnel nommé : jeton du connecteur (vide = tunnel temporaire)
  relaisCle: string;            // clé secrète auprès du relais Worker (*.workers.dev), créée automatiquement
  volume: number;               // 0 à 1
  majsAuto: boolean;            // rechercher les mises à jour au démarrage
  derniereVersion: string;      // version lancée la dernière fois (sauvegarde des quiz quand elle change)
}

export const PARAMS_DEFAUT: Parametres = {
  cinematique: true, pleinEcran: false, port: 3456, raccourcis: false, pareFeu: false, dossierDonnees: '',
  adresseIP: '', filtrePseudos: true, motsInterdits: [], geminiCle: '', geminiInstances: [], geminiModele: 'gemini-flash-latest',
  tunnel: false, tunnelAdresse: '', tunnelJeton: '', relaisCle: '', volume: 0.8, majsAuto: true, derniereVersion: ''
};

export function lireParams(fichier: string): Parametres {
  try { return nettoyerParams({ ...PARAMS_DEFAUT, ...JSON.parse(fs.readFileSync(fichier, 'utf8').replace(/^\uFEFF/, '')) }); }
  catch { return { ...PARAMS_DEFAUT }; }
}

/** écriture atomique (fichier temporaire puis renommage) ; les clés inconnues (écrites par une autre version) sont conservées */
export function ecrireParams(fichier: string, p: Parametres) {
  try {
    let existant: Record<string, unknown> = {};
    try { const j = JSON.parse(fs.readFileSync(fichier, 'utf8').replace(/^﻿/, '')); if (j && typeof j === 'object' && !Array.isArray(j)) existant = j; } catch {}
    const temp = fichier + '.tmp';
    fs.writeFileSync(temp, JSON.stringify({ ...existant, ...p }, null, 2), 'utf8');
    fs.renameSync(temp, fichier);
  } catch (e) { console.error(e); }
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
    geminiCle: '',
    geminiInstances: instances(p?.geminiInstances, s(p?.geminiCle, '', 200).trim()),
    geminiModele: s(p?.geminiModele, d.geminiModele, 80).trim() || d.geminiModele,
    tunnel: b(p?.tunnel, d.tunnel),
    tunnelAdresse: adresseTunnel(p?.tunnelAdresse),
    tunnelJeton: s(p?.tunnelJeton, d.tunnelJeton, 2000).replace(/[^A-Za-z0-9_\-=.]/g, ''),
    relaisCle: typeof p?.relaisCle === 'string' && /^[a-f0-9]{64}$/.test(p.relaisCle) ? p.relaisCle : crypto.randomBytes(32).toString('hex'),
    volume: typeof p?.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : d.volume,
    majsAuto: b(p?.majsAuto, d.majsAuto),
    derniereVersion: typeof p?.derniereVersion === 'string' && /^\d+\.\d+\.\d+[\w.-]*$/.test(p.derniereVersion) ? p.derniereVersion.slice(0, 30) : ''
  };
}

function compteurs(v: unknown): Record<string, CompteModele> {
  const r: Record<string, CompteModele> = {};
  if (!v || typeof v !== 'object') return r;
  for (const [m, c] of Object.entries(v as Record<string, any>).slice(0, 12)) {
    if (!/^gemini[\w.-]{0,70}$/i.test(m)) continue;
    r[m] = { appels: Number.isFinite(+c?.appels) && +c.appels >= 0 ? Math.round(+c.appels) : 0, sature: c?.sature === true };
  }
  return r;
}

/** nettoie la liste des instances IA ; l'ancienne clé unique devient « Clé 1 » (tous les rôles) */
export function instances(v: unknown, ancienne = ''): InstanceIA[] {
  const s = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const l: InstanceIA[] = (Array.isArray(v) ? v : []).slice(0, 20).map((i: any, k: number) => ({
    id: /^[a-z0-9]{4,20}$/.test(i?.id) ? i.id : crypto.randomBytes(5).toString('hex'),
    nom: s(i?.nom, 40) || `Clé ${k + 1}`,
    cle: s(i?.cle, 200),
    modele: /^gemini[\w.-]*$/i.test(s(i?.modele, 80)) ? s(i?.modele, 80) : '',
    // 0 = limite réelle de Google ; 250 était la valeur par défaut (arbitraire) de l'ancien format (sans « modeles »)
    limite: Number.isFinite(+i?.limite) && +i.limite >= 1 && !(i?.modeles === undefined && +i.limite === 250) ? Math.min(100000, Math.round(+i.limite)) : 0,
    roles: Array.isArray(i?.roles) ? ROLES_IA.filter((r) => i.roles.includes(r)) : [...ROLES_IA],
    actif: i?.actif !== false,
    jour: s(i?.jour, 10),
    appels: Number.isFinite(+i?.appels) && +i.appels >= 0 ? Math.round(+i.appels) : 0,
    modeles: compteurs(i?.modeles),
    erreur: s(i?.erreur, 40)
  })).filter((i) => i.cle);
  if (ancienne && !l.some((i) => i.cle === ancienne)) {
    l.unshift({ id: crypto.randomBytes(5).toString('hex'), nom: 'Clé 1', cle: ancienne, modele: '', limite: 0, roles: [...ROLES_IA], actif: true, jour: '', appels: 0, modeles: {}, erreur: '' });
  }
  return l;
}

/** adresse d'un relais Worker (relais/ du dépôt) plutôt que d'un tunnel nommé */
export const estRelais = (adresse: string) => /\.workers\.dev$/i.test(adresse);

/** « kapout.exemple.fr » ou « https://kapout.exemple.fr/ » → « https://kapout.exemple.fr » ; invalide → '' */
export function adresseTunnel(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(v.trim()) ? v.trim() : 'https://' + v.trim());
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ? 'https://' + u.hostname.toLowerCase() : '';
  } catch { return ''; }
}
