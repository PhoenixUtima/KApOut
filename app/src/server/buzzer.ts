// KApOut — blind test en mode buzzer : file d'attente des buzz d'une carte.
// L'ordre est celui de réception par le serveur (jamais l'horloge du téléphone). Le premier de la file a la main ;
// l'animateur valide (fin de la carte) ou refuse (la main passe au suivant, le refusé ne peut plus buzzer).

export interface Buzz { id: string; /** ms depuis le début de l'extrait */ t: number; /** ordre d'arrivée (1 = premier à avoir buzzé) */ rang: number }
export interface Validation { id: string; rang: number; t: number; titre: boolean | null; artiste: boolean | null; fraction: number }

export class FileBuzz {
  file: Buzz[] = [];
  refuses: Buzz[] = [];
  valide: Validation | null = null;
  private arrivees = 0;

  vider() { this.file = []; this.refuses = []; this.valide = null; this.arrivees = 0; }

  /** joueur qui a la main (null si personne, ou si la carte est déjà validée) */
  get main(): Buzz | null { return this.valide ? null : this.file[0] ?? null; }
  get nbBuzz() { return this.arrivees; }

  aBuzze(id: string) { return this.file.some((b) => b.id === id) || this.refuses.some((b) => b.id === id) || this.valide?.id === id; }
  estRefuse(id: string) { return this.refuses.some((b) => b.id === id); }
  /** place dans la file (1 = a la main), null si pas dans la file */
  position(id: string): number | null { const i = this.file.findIndex((b) => b.id === id); return i < 0 ? null : i + 1; }

  /** ajoute un buzz ; renvoie sa place dans la file, ou null si refusé (déjà buzzé, carte validée) */
  buzzer(id: string, t: number): number | null {
    if (this.valide || this.aBuzze(id)) return null;
    this.file.push({ id, t: Math.max(0, Math.round(t)), rang: ++this.arrivees });
    return this.file.length;
  }

  /** l'animateur refuse la réponse de celui qui a la main ; renvoie le joueur refusé */
  refuser(): Buzz | null {
    const b = this.main;
    if (!b) return null;
    this.file.shift();
    this.refuses.push(b);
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
