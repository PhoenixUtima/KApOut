// KApOut — blind test en mode buzzer : file d'attente des buzz d'une carte.
// L'ordre est celui de réception par le serveur (jamais l'horloge du téléphone). Le premier de la file a la main ;
// l'animateur valide (fin de la carte) ou refuse (la main passe au suivant).
// Après un refus, selon la relance de la carte : « unique » = le joueur ne peut plus buzzer ; « bourrin » = il peut
// rebuzzer tout de suite (il repasse en fin de file) ; « cooldown » = il peut rebuzzer après un délai.
import type { RelanceBuzzer } from '@kapout/shared';

export interface Buzz { id: string; /** ms depuis le début de l'extrait */ t: number; /** ordre d'arrivée (1 = premier à avoir buzzé) */ rang: number }
export interface Validation { id: string; rang: number; t: number; titre: boolean | null; artiste: boolean | null; fraction: number }

export class FileBuzz {
  file: Buzz[] = [];
  /** chaque refus (un même joueur peut y être plusieurs fois en bourrin / cooldown) */
  refuses: Buzz[] = [];
  valide: Validation | null = null;
  private arrivees = 0;
  private relance: RelanceBuzzer = 'unique';
  private delaiMs = 0;
  /** heure (Date.now) du dernier refus de chaque joueur */
  private refusA = new Map<string, number>();

  /** nouvelle carte : file vide, relance de la carte */
  vider(relance: RelanceBuzzer = 'unique', delaiS = 0) {
    this.file = []; this.refuses = []; this.valide = null; this.arrivees = 0; this.refusA.clear();
    this.relance = relance; this.delaiMs = Math.max(0, delaiS) * 1000;
  }

  /** joueur qui a la main (null si personne, ou si la carte est déjà validée) */
  get main(): Buzz | null { return this.valide ? null : this.file[0] ?? null; }
  get nbBuzz() { return this.arrivees; }
  get avecRelance() { return this.relance !== 'unique'; }

  /** déjà dans la file, ou déjà validé */
  dansLaFile(id: string) { return this.file.some((b) => b.id === id) || this.valide?.id === id; }
  /** a été refusé au moins une fois sur cette carte */
  estRefuse(id: string) { return this.refusA.has(id); }
  /** nombre de refus du joueur sur cette carte */
  nbRefus(id: string) { return this.refuses.filter((b) => b.id === id).length; }
  /** refusé et ne pourra plus jamais buzzer sur cette carte (relance « unique ») */
  estElimine(id: string) { return this.relance === 'unique' && this.estRefuse(id); }
  /** cooldown : ms à attendre avant de pouvoir rebuzzer (0 = libre) */
  attente(id: string, maintenant = Date.now()): number {
    if (this.relance !== 'cooldown') return 0;
    const t = this.refusA.get(id);
    return t == null ? 0 : Math.max(0, t + this.delaiMs - maintenant);
  }
  /** peut buzzer maintenant (carte pas validée, pas dans la file, pas éliminé, cooldown fini) */
  peutBuzzer(id: string, maintenant = Date.now()) {
    return !this.valide && !this.dansLaFile(id) && !this.estElimine(id) && this.attente(id, maintenant) === 0;
  }
  /** compatibilité : « a déjà buzzé » = ne peut pas buzzer de nouveau pour l'instant */
  aBuzze(id: string) { return !this.peutBuzzer(id); }
  /** place dans la file (1 = a la main), null si pas dans la file */
  position(id: string): number | null { const i = this.file.findIndex((b) => b.id === id); return i < 0 ? null : i + 1; }

  /** ajoute un buzz ; renvoie sa place dans la file, ou null si refusé (déjà dans la file, éliminé, cooldown, carte validée) */
  buzzer(id: string, t: number, maintenant = Date.now()): number | null {
    if (!this.peutBuzzer(id, maintenant)) return null;
    this.file.push({ id, t: Math.max(0, Math.round(t)), rang: ++this.arrivees });
    return this.file.length;
  }

  /** l'animateur refuse la réponse de celui qui a la main ; renvoie le joueur refusé */
  refuser(maintenant = Date.now()): Buzz | null {
    const b = this.main;
    if (!b) return null;
    this.file.shift();
    this.refuses.push(b);
    this.refusA.set(b.id, maintenant);
    return b;
  }

  /** l'animateur valide la réponse de celui qui a la main (fraction = part des points : titre et/ou artiste) */
  valider(titre: boolean | null, artiste: boolean | null): Validation | null {
    const b = this.main;
    if (!b) return null;
    const demandes = [titre, artiste].filter((x) => x !== null) as boolean[];
    const fraction = demandes.length ? demandes.filter(Boolean).length / demandes.length : 1;
    if (fraction <= 0) return null;
    this.file.shift();
    this.valide = { id: b.id, rang: b.rang, t: b.t, titre, artiste, fraction };
    return this.valide;
  }

  /** joueur parti (déconnecté, exclu) : retiré de la file ; renvoie true s'il avait la main */
  retirer(id: string): boolean {
    const i = this.file.findIndex((b) => b.id === id);
    if (i < 0) return false;
    this.file.splice(i, 1);
    return i === 0 && !this.valide;
  }
}
