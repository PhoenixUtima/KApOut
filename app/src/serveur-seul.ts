// Serveur KApOut sans Electron : pour le développement (npm run dev) et les tests de bout en bout.
// Variables : KAPOUT_PORT (3456), KAPOUT_DONNEES (dossier Donnees), KAPOUT_CLE (clé d'accès modérateur, "dev").
import fs from 'fs';
import path from 'path';
import { creerServeur } from './server/serveur';
import { PARAMS_DEFAUT, nettoyerParams, type Parametres } from './parametres';

const racineDepot = path.resolve(__dirname, '..', '..');
const donnees = path.resolve(process.env.KAPOUT_DONNEES || path.join(racineDepot, 'Donnees'));
fs.mkdirSync(donnees, { recursive: true });
let params: Parametres = nettoyerParams({ ...PARAMS_DEFAUT, raccourcis: true, pareFeu: true });
const cle = process.env.KAPOUT_CLE || 'dev';

const serveur = creerServeur({
  racine: () => donnees, cle,
  dossierClient: path.join(racineDepot, 'app', 'client'),
  params: () => params,
  majParams: (p) => (params = nettoyerParams({ ...params, ...p })),
  urlPublique: () => null
});

serveur.demarrer(Number(process.env.KAPOUT_PORT) || PARAMS_DEFAUT.port).then((port) => {
  console.log(`KAPOUT_PRET ${port}`);
  console.log(`Modérateur : http://localhost:${port}/modo?cle=${cle}`);
  console.log(`Joueurs    : ${serveur.urlJoueur()}`);
});
const fin = () => { serveur.arreter(); process.exit(0); };
process.on('SIGINT', fin);
process.on('SIGTERM', fin);
