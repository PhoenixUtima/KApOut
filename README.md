# KApOut

Quiz en temps réel pour la classe, les soirées ou les formations : l'animateur projette les questions, les joueurs répondent sur leur téléphone. Application de bureau Windows, **100 % hors ligne** (sauf IA, vidéos YouTube et adresse publique).

- **Mode classique** : les questions s'enchaînent (annonce, réponses, histogramme, classement, podium).
- **Mode jeu de plateau** : plateau de cases réglé à l'avance (taille, question par case, bonus/malus, difficulté facile/moyenne/difficile qui multiplie les points et fait avancer plus loin). Objectif de victoire au choix : premier à l'arrivée (exacte ou non), premier à N points, ou meilleur score après N tours. L'animateur lance le dé virtuel et déplace les pions (un par joueur ou un par équipe).
- **Musiques** originales composées et rendues avec FL Studio (`scripts/musique/`) : 29 morceaux (≈ 55 min) aux styles et rythmes variés — funk, disco, jazz, bossa, manouche, house, drum & bass, trap, lo-fi, ambient, rock, blues, metal — en 5 bandes originales (Mélange, Funk, Jazz, Électro, Rock). Chaque morceau a une fiche (tempo, énergie, tension, ambiance) : l'IA choisit la bande originale du quiz et la musique de chaque question. Petits sons sur les boutons (désactivables).
- **8 types de cartes** : quiz (choix unique ou multiple), vrai/faux, réponse à taper, curseur, puzzle, sondage, nuage de mots, diapositive.
- **Médias** : images (PC ou lien, converties en WebP) et vidéos YouTube (début/fin, chrono pendant ou après la vidéo).
- **IA** : génération de questions avec Gemini (clés gratuites dans Paramètres). Plusieurs clés possibles, chacune avec ses rôles (rédaction, vérification, images, sons, musiques) et son % d'utilisation du jour : pour chaque tâche, la clé la moins utilisée travaille. Nombre de questions choisi par niveau (facile / moyenne / difficile), re-vérification par une autre IA, images et bruitages libres trouvés sur Wikimedia Commons.
- **Adresse publique** : tunnel Cloudflare temporaire, ou adresse fixe gratuite avec le relais `relais/` (Cloudflare Worker en `*.workers.dev`).
- **Rapports** : un JSON et un CSV (Excel) par partie.

## Utilisation

1. Lancer `KApOut.exe`, puis cliquer sur **Jouer** à côté d'un quiz.
2. Ouvrir **Écran projeté** sur le vidéoprojecteur.
3. Les joueurs scannent le QR code (même Wi-Fi), entrent le PIN et leur pseudo.

Raccourcis animateur : `Espace`/`Entrée` = suivant, `P` = pause, `F11` = plein écran, `Échap` = passer l'intro.

## Développement

```bash
npm install                 # Node 22+ ; npm 11 : « npm approve-scripts » si Electron ne se télécharge pas
npm run dev                 # serveur + Vite : http://localhost:5173/modo?cle=dev
npm start                   # compile et lance l'appli Electron
npm test                    # tests unitaires (règles de score, machine à états, exemples)
npm run build:app && npm run test:e2e   # partie complète simulée : animateur + 40 joueurs
npm run typecheck
npm run dist                # build/dist/*.exe (portable + installateur) et build/KApOut/
```

| Dossier | Contenu |
|---|---|
| `shared/` | types, règles (score, validation des réponses), évènements Socket.IO, filtre de pseudos |
| `app/` | processus Electron + serveur Express/Socket.IO (`server/partie.ts` = machine à états) |
| `client/` | React + Vite + Tailwind : `joueur/` (téléphone), `hote/` (écran de jeu), `modo/` (espace animateur) |
| `exemples/` | quiz copiés dans `Donnees/Quiz` au premier lancement |
| `scripts/` | build, empaquetage, e2e, icônes, dev |

Données : `Donnees/Quiz/*.quiz.json` (format `kapout/quiz/1`), `Donnees/Medias`, `Donnees/Rapports`, `Donnees/Exports`. Réglages dans `parametres.json`.
