// KApOut — adresse publique facultative avec Cloudflare Tunnel (« quick tunnel », sans compte).
// cloudflared.exe est téléchargé une seule fois dans le dossier profil, à la demande.
import fs from 'fs';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';

const URL_CLOUDFLARED = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';

export interface EtatTunnel { statut: 'arrete' | 'telechargement' | 'demarrage' | 'actif' | 'erreur'; url: string | null; erreur?: string; progression?: number }

export class Tunnel {
  url: string | null = null;
  private proc: ChildProcess | null = null;
  private e: EtatTunnel = { statut: 'arrete', url: null };
  constructor(private exe: string) {}

  etat(): EtatTunnel { return { ...this.e, url: this.url }; }

  private maj(e: Partial<EtatTunnel>, cb?: (e: EtatTunnel) => void) { this.e = { ...this.e, ...e }; cb?.(this.etat()); }

  private async telecharger(cb?: (e: EtatTunnel) => void) {
    if (fs.existsSync(this.exe) && fs.statSync(this.exe).size > 1e6) return;
    this.maj({ statut: 'telechargement', progression: 0 }, cb);
    const r = await fetch(URL_CLOUDFLARED, { signal: AbortSignal.timeout(300000) });
    if (!r.ok || !r.body) throw new Error('telechargement');
    const total = Number(r.headers.get('content-length')) || 0;
    const morceaux: Buffer[] = [];
    let recu = 0;
    const lecteur = r.body.getReader();
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(Buffer.from(value));
      recu += value.length;
      if (total) this.maj({ progression: Math.round((recu / total) * 100) }, cb);
    }
    fs.mkdirSync(path.dirname(this.exe), { recursive: true });
    fs.writeFileSync(this.exe + '.tmp', Buffer.concat(morceaux));
    fs.renameSync(this.exe + '.tmp', this.exe);
  }

  /** fixe : tunnel nommé créé dans le tableau de bord Cloudflare (jeton + adresse) ; sinon tunnel temporaire trycloudflare */
  async demarrer(port: number, cb?: (e: EtatTunnel) => void, fixe?: { jeton: string; adresse: string }) {
    this.arreter();
    try { await this.telecharger(cb); }
    catch { this.maj({ statut: 'erreur', erreur: 'horsLigne' }, cb); return; }
    this.maj({ statut: 'demarrage', erreur: undefined }, cb);
    // le jeton passe par l'environnement (TUNNEL_TOKEN) plutôt que par la ligne de commande
    const p = fixe
      ? spawn(this.exe, ['tunnel', '--no-autoupdate', 'run'], { windowsHide: true, env: { ...process.env, TUNNEL_TOKEN: fixe.jeton } })
      : spawn(this.exe, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { windowsHide: true });
    this.proc = p;
    const lire = (d: Buffer) => {
      const t = d.toString();
      if (fixe) {
        if (!this.url && /Registered tunnel connection/i.test(t)) { this.url = fixe.adresse; this.maj({ statut: 'actif', erreur: undefined }, cb); }
        if (/Unauthorized|invalid token|token is not valid/i.test(t)) this.maj({ statut: 'erreur', erreur: 'jeton' }, cb);
        return;
      }
      const m = t.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !this.url) { this.url = m[0]; this.maj({ statut: 'actif' }, cb); }
    };
    p.stdout?.on('data', lire);
    p.stderr?.on('data', lire);
    p.on('exit', () => {
      if (this.proc !== p) return;
      this.proc = null; this.url = null;
      this.maj({ statut: this.e.statut === 'arrete' ? 'arrete' : 'erreur', erreur: 'arret' }, cb);
    });
    setTimeout(() => { if (this.proc === p && !this.url) this.maj({ statut: 'erreur', erreur: 'delai' }, cb); }, 45000);
  }

  arreter() {
    this.e = { statut: 'arrete', url: null };
    this.url = null;
    const p = this.proc;
    this.proc = null;
    if (p) { try { p.kill(); } catch {} }
  }
}
