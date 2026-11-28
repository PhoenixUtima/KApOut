// Langue de l'interface. Pour ajouter une langue : créer en.ts sur le modèle de fr.ts et l'utiliser ici.
import { fr } from './fr';
export const T = fr;
export const erreur = (code?: string) => (code && (T.erreurs as Record<string, string>)[code]) || T.commun.erreur;
