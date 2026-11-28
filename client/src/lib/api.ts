import { CLE } from './cle';

export async function api<T = any>(chemin: string, options: { methode?: string; corps?: unknown } = {}): Promise<T> {
  const r = await fetch('/api' + chemin, {
    method: options.methode || (options.corps !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', 'X-Kapout-Cle': CLE },
    body: options.corps !== undefined ? JSON.stringify(options.corps) : undefined
  });
  let j: any = null;
  try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j?.erreur || 'erreur');
  return j as T;
}

/** adresse d'une image de quiz ("medias/x.webp" ou URL) */
export const urlMedia = (src?: string | null) => (!src ? '' : /^https?:\/\//i.test(src) ? src : '/' + src.replace(/^\/+/, ''));
