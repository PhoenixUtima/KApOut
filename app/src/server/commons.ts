// KApOut — images et sons libres de droits trouvés sur Wikimedia Commons (pas de clé, gratuit).
// L'IA donne des mots de recherche ; pour les sons, elle choisit ensuite parmi les fichiers trouvés.

const UA = 'KApOut/1.0 (application de quiz en temps reel)';
const API = 'https://commons.wikimedia.org/w/api.php';

export interface TrouveCommons { url: string; ext: string; titre: string }

const MIME_IMAGE = /^image\/(jpeg|png|webp|gif)$/;
const MIME_SON: Record<string, string> = { 'application/ogg': 'ogg', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/x-flac': 'flac', 'audio/flac': 'flac' };
/** prononciations de mots, lectures d'articles, chansons… : pas des bruitages */
const BRUIT_SON = /^File:(LL-Q\d|[A-Z][a-z]{1,2}-[a-z]{2,3}-|[a-z]{2,3}-[a-z]{2}-)|pronunciation|wikipedia|spoken|reading|lecture|national anthem|hymne/i;

/** fichiers Commons qui correspondent à une recherche (images : le premier convient presque toujours) */
export async function candidatsCommons(recherche: string, type: 'image' | 'son', max = 6): Promise<TrouveCommons[]> {
  const q = recherche.trim().slice(0, 120);
  if (!q) return [];
  const u = new URL(API);
  const p: Record<string, string> = {
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '15',
    gsrsearch: `${q} ${type === 'image' ? 'filetype:bitmap' : 'filetype:audio'}`,
    prop: 'imageinfo', iiprop: 'url|mime|size', iiurlwidth: '1280'
  };
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
  let j: any;
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    j = await r.json();
  } catch { return []; }
  const pages = Object.values(j?.query?.pages || {}).sort((a: any, b: any) => (a.index || 0) - (b.index || 0)) as any[];
  const res: TrouveCommons[] = [];
  for (const pg of pages) {
    const ii = pg?.imageinfo?.[0];
    const titre = String(pg?.title || '');
    if (!ii) continue;
    if (type === 'image' && MIME_IMAGE.test(ii.mime) && (ii.width || 0) >= 300) res.push({ url: ii.thumburl || ii.url, ext: 'img', titre });
    if (type === 'son' && MIME_SON[ii.mime] && (ii.size || 0) < 8e6 && (!ii.duration || ii.duration <= 60) && !BRUIT_SON.test(titre)) res.push({ url: ii.url, ext: MIME_SON[ii.mime], titre });
    if (res.length >= max) break;
  }
  return res;
}

export async function chercherCommons(recherche: string, type: 'image' | 'son'): Promise<TrouveCommons | null> {
  return (await candidatsCommons(recherche, type, 1))[0] || null;
}

export async function telecharger(url: string, max = 15e6): Promise<Buffer | null> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length && b.length <= max ? b : null;
  } catch { return null; }
}
