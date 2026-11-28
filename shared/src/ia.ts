// KApOut — plusieurs « instances » d'IA (une clé Gemini chacune), chacune avec ses rôles.
// Pour chaque tâche, l'appli prend l'instance la moins utilisée aujourd'hui parmi celles qui ont ce rôle.

/** les tâches que les IA se partagent pendant une génération */
export type RoleIA = 'redaction' | 'verification' | 'images' | 'sons' | 'musiques';
export const ROLES_IA: RoleIA[] = ['redaction', 'verification', 'images', 'sons', 'musiques'];

/** compteur du jour d'un modèle : Google compte les quotas par modèle */
export interface CompteModele { appels: number; sature: boolean }

export interface InstanceIA {
  id: string;
  nom: string;
  cle: string;
  /** vide = modèle par défaut des paramètres */
  modele: string;
  /** 0 = limite réelle de Google pour le modèle principal (indicative) ; sinon limite choisie par l'utilisateur */
  limite: number;
  roles: RoleIA[];
  actif: boolean;
  /** jour des compteurs (heure du Pacifique : c'est là que Google remet les quotas à zéro) */
  jour: string;
  /** appels du jour, tous modèles confondus */
  appels: number;
  /** appels du jour par modèle ; sature = Google a répondu « quota du jour dépassé » pour ce modèle */
  modeles: Record<string, CompteModele>;
  /** dernière erreur durable (clé refusée…) ; vide si tout va bien */
  erreur: string;
}

export interface DetailModele { modele: string; appels: number; limite: number; sature: boolean }

/** ce que l'interface reçoit : jamais la clé entière */
export interface InstanceIAPublique extends Omit<InstanceIA, 'cle' | 'modeles'> {
  fin: string;
  /** part utilisée du quota du modèle principal, de 0 à 1 */
  usage: number;
  principal: string;
  /** limite réelle indicative de Google pour le modèle principal */
  limiteGoogle: number;
  limiteEffective: number;
  sature: boolean;
  /** modèles utilisés aujourd'hui (principal en premier) */
  details: DetailModele[];
}

export const MODELE_DEFAUT = 'gemini-flash-latest';

/** date du jour pour les quotas Google (minuit heure du Pacifique) */
export const jourQuota = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);

/**
 * Limite gratuite de Google, en requêtes par jour (indicatif, relevé fin 2026 : Google ne la publie pas
 * officiellement et la change souvent ; la vraie valeur de ton projet est dans Google AI Studio → Usage).
 * Elle vaut par projet Google et par modèle : plusieurs clés d'un même projet se partagent le même quota.
 */
export function limiteGoogle(modele: string): number {
  const m = modele.toLowerCase();
  if (m.includes('lite')) return 500;
  return 20;
}

export const principalDe = (i: Pick<InstanceIA, 'modele'>, defaut = MODELE_DEFAUT) => i.modele || defaut || MODELE_DEFAUT;

/** limite du jour d'un modèle pour cette instance (la limite choisie ne vaut que pour le modèle principal) */
export const limiteModele = (i: Pick<InstanceIA, 'modele' | 'limite'>, modele: string, defaut = MODELE_DEFAUT) =>
  modele === principalDe(i, defaut) && i.limite > 0 ? i.limite : limiteGoogle(modele);

/** part du quota du jour du modèle principal déjà utilisée, de 0 à 1 */
export function usageInstance(i: Pick<InstanceIA, 'jour' | 'modele' | 'limite' | 'modeles'>, jour = jourQuota(), defaut = MODELE_DEFAUT): number {
  if (i.jour !== jour) return 0;
  const p = principalDe(i, defaut);
  const c = i.modeles?.[p];
  if (!c) return 0;
  if (c.sature) return 1;
  return Math.min(1, c.appels / Math.max(1, limiteModele(i, p, defaut)));
}

/** ce modèle a déjà épuisé son quota du jour pour cette instance */
export const modeleSature = (i: Pick<InstanceIA, 'jour' | 'modeles'>, modele: string, jour = jourQuota()) => i.jour === jour && !!i.modeles?.[modele]?.sature;

/**
 * Instances à essayer pour un rôle, dans l'ordre : celles qui ont le rôle (ou toutes s'il n'y en a aucune),
 * la moins utilisée d'abord ; « eviter » (ex. l'IA qui a rédigé, pour la re-vérification) passe en dernier.
 */
export function instancesPour(liste: InstanceIA[], role: RoleIA, jour = jourQuota(), eviter?: string, defaut = MODELE_DEFAUT): InstanceIA[] {
  const actives = liste.filter((i) => i.actif && i.cle && i.erreur !== 'cleInvalide');
  const avecRole = actives.filter((i) => i.roles.includes(role));
  const base = avecRole.length ? avecRole : actives;
  const appels = (i: InstanceIA) => (i.jour === jour ? i.appels : 0);
  return [...base].sort((a, b) =>
    Number(a.id === eviter) - Number(b.id === eviter) ||
    usageInstance(a, jour, defaut) - usageInstance(b, jour, defaut) ||
    appels(a) - appels(b));
}

/** répartition des questions par niveau demandée à l'IA */
export interface RepartitionNiveaux { facile: number; moyen: number; difficile: number }
