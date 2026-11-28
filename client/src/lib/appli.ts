// Accès aux fonctions de l'application de bureau (preload). Absent quand la page est ouverte dans un navigateur.
export interface EtatTunnel { statut: 'arrete' | 'telechargement' | 'demarrage' | 'actif' | 'erreur'; url: string | null; erreur?: string; progression?: number }
export interface ParamsAppli { cinematique: boolean; pleinEcran: boolean; port: number; portActuel: number; tunnel: boolean; tunnelAdresse: string; aJetonTunnel: boolean; relais?: boolean; tunnelJeton?: string; dossier: string; dossierPerso: boolean; version: string; appli: boolean }
interface KapoutApp {
  params: { get(): Promise<ParamsAppli>; set(p: Partial<ParamsAppli>): Promise<boolean> };
  pleinEcran(v?: boolean): Promise<boolean>;
  estPleinEcran(): Promise<boolean>;
  surPleinEcran(cb: (v: boolean) => void): void;
  projection: { ouvrir(): Promise<boolean>; fermer(): Promise<boolean>; etat(): Promise<boolean>; surEtat(cb: (v: boolean) => void): void };
  donnees: { ouvrir(): Promise<string>; choisir(): Promise<string | null>; defaut(): Promise<string> };
  pareFeu(): Promise<boolean>;
  tunnel: { etat(): Promise<EtatTunnel>; activer(v: boolean): Promise<EtatTunnel>; surEtat(cb: (e: EtatTunnel) => void): void };
  redemarrer(): Promise<void>;
  quitter(): Promise<boolean>;
}
declare global { interface Window { kapoutApp?: KapoutApp } }
export const appli = (): KapoutApp | undefined => window.kapoutApp;

/** plein écran : celui de la fenêtre de l'appli, sinon celui du navigateur */
export async function basculerPleinEcran() {
  const a = appli();
  if (a) return a.pleinEcran();
  if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen().catch(() => {});
  return !!document.fullscreenElement;
}
