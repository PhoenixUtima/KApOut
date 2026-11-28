// KApOut — adresses IP locales du PC (pour le QR code des joueurs).
import os from 'os';

export interface CarteReseau { nom: string; adresse: string; score: number }

const VIRTUELLES = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|Tailscale|ZeroTier|Hamachi|Docker|TAP|VPN|Npcap/i;

/** Cartes réseau IPv4 utilisables, la plus probable en premier. */
export function cartesReseau(): CarteReseau[] {
  const out: CarteReseau[] = [];
  for (const [nom, liste] of Object.entries(os.networkInterfaces())) {
    for (const a of liste || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      let score = 0;
      if (/^192\.168\./.test(a.address)) score += 30;
      else if (/^10\./.test(a.address)) score += 20;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 10;
      if (/wi-?fi|wlan|sans fil|wireless/i.test(nom)) score += 8;
      if (/ethernet|lan/i.test(nom) && !VIRTUELLES.test(nom)) score += 6;
      if (VIRTUELLES.test(nom)) score -= 50;
      out.push({ nom, adresse: a.address, score });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Adresse choisie dans les Paramètres si elle existe encore, sinon la meilleure. */
export function adresseLocale(preferee?: string): string {
  const c = cartesReseau();
  if (preferee && c.some((x) => x.adresse === preferee)) return preferee;
  return c[0]?.adresse || '127.0.0.1';
}
