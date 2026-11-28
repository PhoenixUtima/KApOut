# Relais KApOut (Cloudflare Worker)

Donne une **adresse fixe gratuite** en `*.workers.dev` sans nom de domaine.

1. KApOut ouvre un tunnel Cloudflare temporaire (`https://xxx.trycloudflare.com`, qui change à chaque lancement).
2. Il l'annonce au relais (`POST /__kapout/hote` avec sa clé secrète `relaisCle` de `parametres.json`).
3. Le relais renvoie toutes les requêtes des joueurs (pages, médias, WebSocket) vers ce tunnel.
   Partie fermée : page « Aucune partie ouverte ».

Sécurité : le relais retient l'empreinte de la **première** clé reçue ; il n'accepte que des adresses `trycloudflare.com`.
Pour changer de PC : copier `relaisCle` dans le nouveau `parametres.json` (ou supprimer et redéployer le Worker).

Déployer (compte Cloudflare gratuit, `npx wrangler login` une fois) :

```
cd relais
npx wrangler deploy
```

Puis dans KApOut : Paramètres › Réseau › Adresse fixe = l'adresse affichée (sans jeton).
