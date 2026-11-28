// KApOut — plusieurs « instances » d'IA (une clé Gemini chacune), chacune avec ses rôles.
// Pour chaque tâche, l'appli prend l'instance la moins utilisée aujourd'hui parmi celles qui ont ce rôle.

/** les tâches que les IA se partagent pendant une génération */
export type RoleIA = 'redaction' | 'verification' | 'images' | 'sons' | 'musiques';
export const ROLES_IA: RoleIA[] = ['redaction', 'verification', 'images', 'sons', 'musiques'];

export interface InstanceIA {
  id: string;
  nom: string;
  cle: string;
  /** vide = modèle par défaut des paramètres */
  modele: string;
  /** nombre d'appels par jour qu'on s'autorise (l'offre gratuite de Google a une limite par jour et par clé) */
  limite: number;
  roles: RoleIA[];
  actif: boolean;
  /** jour du compteur (heure du Pacifique : c'est là que Google remet les quotas à zéro) */
  jour: string;
  appels: number;
  /** Google a répondu « quota dépassé » aujourd'hui */
  sature: boolean;
  /** dernière erreur durable (clé refusée…) ; vide si tout va bien */
  erreur: string;
}

/** ce que l'interface reçoit : jamais la clé entière */
export interface InstanceIAPublique extends Omit<InstanceIA, 'cle'> { fin: string; usage: number }

/** date du jour pour les quotas Google (minuit heure du Pacifique) */
export const jourQuota = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);

/** part du quota du jour déjà utilisée, de 0 à 1 */
export function usageInstance(i: Pick<InstanceIA, 'jour' | 'appels' | 'limite' | 'sature'>, jour = jourQuota()): number {
  if (i.jour !== jour) return 0;
  if (i.sature) return 1;
  return Math.min(1, i.appels / Math.max(1, i.limite));
}

/**
 * Instances à essayer pour un rôle, dans l'ordre : celles qui ont le rôle (ou toutes s'il n'y en a aucune),
 * la moins utilisée d'abord ; « eviter » (ex. l'IA qui a rédigé, pour la re-vérification) passe en dernier.
 */
export function instancesPour(liste: InstanceIA[], role: RoleIA, jour = jourQuota(), eviter?: string): InstanceIA[] {
  const actives = liste.filter((i) => i.actif && i.cle && i.erreur !== 'cleInvalide');
  const avecRole = actives.filter((i) => i.roles.includes(role));
  const base = avecRole.length ? avecRole : actives;
  return [...base].sort((a, b) =>
    Number(a.id === eviter) - Number(b.id === eviter) ||
    usageInstance(a, jour) - usageInstance(b, jour) ||
    a.appels - b.appels);
}

/** répartition des questions par niveau demandée à l'IA */
export interface RepartitionNiveaux { facile: number; moyen: number; difficile: number }
