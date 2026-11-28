// Relais KApOut — adresse fixe gratuite en *.workers.dev.
// L'appli ouvre un tunnel Cloudflare temporaire (https://xxx.trycloudflare.com, change à chaque lancement)
// et l'enregistre ici avec sa clé secrète. Le Worker renvoie ensuite toutes les requêtes des joueurs
// (pages, médias, WebSocket socket.io) vers ce tunnel.
// Sécurité : la première clé reçue est retenue (empreinte SHA-256), les suivantes doivent correspondre ;
// seules des adresses trycloudflare.com sont acceptées (le relais ne peut pas servir de proxy ouvert).

const RE_TUNNEL = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;
const CHEMIN_ENREGISTRER = '/__kapout/hote';

let cache = { url: null, jusqua: 0 };

const empreinte = async (t) => {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

export class Hote {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const s = this.state.storage;
    if (req.method === 'GET') return Response.json({ url: (await s.get('url')) || null });
    let d;
    try { d = await req.json(); } catch { return new Response('json', { status: 400 }); }
    if (typeof d?.cle !== 'string' || d.cle.length < 32) return new Response('cle', { status: 400 });
    if (d.url !== null && !RE_TUNNEL.test(d.url)) return new Response('url', { status: 400 });
    const e = await empreinte(d.cle);
    const connue = await s.get('cle');
    if (connue && connue !== e) return new Response('refuse', { status: 403 });
    if (!connue) await s.put('cle', e);
    if (d.url) await s.put('url', d.url); else await s.delete('url');
    return Response.json({ ok: true });
  }
}

const objet = (env) => env.HOTE.get(env.HOTE.idFromName('hote'));

async function adresseHote(env) {
  if (Date.now() < cache.jusqua) return cache.url;
  const r = await objet(env).fetch('https://hote/');
  const { url } = await r.json();
  cache = { url, jusqua: Date.now() + 10000 };
  return url;
}

const pageFermee = () => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KApOut</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#46178f;color:#fff;font:700 18px system-ui,sans-serif;text-align:center;padding:24px}h1{font-size:40px;margin:0 0 12px;letter-spacing:-1px}p{opacity:.85;max-width:420px}</style>
<meta http-equiv="refresh" content="10"></head><body><div><h1>KApOut</h1><p>Aucune partie ouverte pour le moment. L’animateur doit lancer KApOut avec l’adresse publique activée.</p><p style="font-size:14px;opacity:.6">Cette page se recharge toute seule.</p></div></body></html>`,
  { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === CHEMIN_ENREGISTRER) {
      if (req.method !== 'POST') return new Response('POST', { status: 405 });
      const r = await objet(env).fetch('https://hote/', { method: 'POST', body: await req.text() });
      cache.jusqua = 0;
      return r;
    }
    const base = await adresseHote(env);
    if (!base) return pageFermee();
    try {
      // new Request(cible, req) garde méthode, en-têtes, corps et l'en-tête Upgrade (WebSocket)
      const rep = await fetch(new Request(base + u.pathname + u.search, req));
      if (rep.status === 502 || rep.status === 530 || rep.status === 1033) { cache.jusqua = 0; return pageFermee(); }
      return rep;
    } catch {
      cache.jusqua = 0;
      return pageFermee();
    }
  }
};
