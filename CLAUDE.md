# KApOut — notes pour Claude

Quiz temps réel façon « jeu télé » (nom, logo et musiques originaux : ne jamais utiliser le nom, le logo ou les musiques de Kahoot). Interface et code en **français** (noms de variables compris). Tous les textes visibles sont dans `client/src/i18n/fr.ts` : n'écris pas de texte en dur dans les composants.

## Architecture
- Monorepo npm workspaces : `shared/` (TS pur, importé par app et client via `@kapout/shared`), `app/` (Electron + serveur), `client/` (React 19, Vite, Tailwind 4 `@theme`, framer-motion).
- `app/src/main.ts` compile avec esbuild (`scripts/build-app.mjs`) en un seul `app/dist/main.js`. Seul `sharp` reste externe (module natif).
- Le serveur fait autorité : `app/src/server/partie.ts` (machine à états `lobby → annonce → (video) → reponses → resultats → classement → … → podium → fin`, plus `plateau`). Chaque client reçoit une **vue** complète (`VueHote` / `VueJoueur`, dans `shared/src/evenements.ts`). Le temps de réponse est mesuré par le serveur. Les bonnes réponses ne sont jamais envoyées aux téléphones avant la phase `resultats`.
- Accès animateur : une clé aléatoire par lancement (`?cle=` puis en-tête `X-Kapout-Cle` et `auth.cle` du socket). Les requêtes qui arrivent par le tunnel Cloudflare (en-têtes `cf-*`) sont refusées côté animateur.
- Dossier de base (`dossierBase()` dans main.ts) : racine du dépôt (sources), dossier de l'exe portable, parent de `programme\`, sinon `Documents\KApOut`.
- Bruitages générés en WebAudio (`client/src/lib/sons.ts`). Musiques : fichiers OGG dans `client/public/musique/`, composés par `scripts/musique/compose.py` et rendus avec FL Studio (voir `scripts/musique/LISEZ-MOI.md`) ; **catalogue + fiches** dans `shared/src/musiques.ts` (`MUSIQUES` : playlist, moments, style, bpm, énergie, tension, notes — lues par l'IA). `sons.ts` les enchaîne avec fondu selon la bande originale (`OptionsPartie.playlist`, initialisée par `Quiz.bandeOriginale`) ; `Question.musique` impose un morceau pendant la question. L'IA (`choisirMusiques` dans `app/src/server/ia.ts`, route `/api/ia/musiques`) choisit bande originale + musique de chaque question. Ajouter un morceau = fonction dans compose.py + fiche dans MUSIQUES (`tests/musique.test.ts` vérifie fichiers, ≥ 5 morceaux par playlist, ≥ 45 min). Sons des boutons : `brancherSonsBoutons()` (main.tsx), désactivables (localStorage).
- IA (Gemini, `app/src/server/ia.ts`) : plusieurs **instances** (`Parametres.geminiInstances`, une clé chacune, rôles `redaction | verification | images | sons | musiques`, limite/jour, compteur remis à zéro à minuit heure du Pacifique). `instancesPour()` (shared/src/ia.ts) prend la moins utilisée parmi celles qui ont le rôle ; 429 → clé saturée, instance suivante. `genererQuestions` enchaîne rédaction (répartition par niveau) → re-vérification par une autre instance → images et sons (Wikimedia Commons, `commons.ts` ; pour les sons l'IA choisit ensuite parmi les fichiers trouvés) → musiques. `Question.son` = bruitage joué par l'écran animateur (`sons.bruitage`). Les clés ne sortent jamais vers l'interface (`InstanceIAPublique`).
- Adresse publique : tunnel temporaire trycloudflare ; adresse fixe = relais Worker `relais/` (https://kapout.jdrplay.workers.dev, déployé avec wrangler) à qui l'appli annonce son tunnel avec `relaisCle` (la première clé reçue est retenue par le relais), ou tunnel nommé (jeton + domaine). Les copies de test dans `build\KApOut` ne créent jamais de raccourcis ni de règle de pare-feu (`copieDeTest()`), mais **`npm run dist` efface leur parametres.json** : le réécrire après chaque compilation.
- Style : anguleux, biseaux et ombres franches (classes `.btn`, `.carte`, `.panneau-*` dans `client/src/styles.css`, rayons Tailwind quasi nuls). Icônes : `composants/Icone.tsx` (pas d'emoji dans l'interface).

## Règles de score (tests dans `tests/regles.test.ts`)
Plateau, règles de base automatiques (`ReglagePlateau.auto`, par défaut) : jet de dé → le pion avance → question / bonus / malus selon la case → récompense → joueur suivant (minuteurs dans partie.ts ; une action manuelle de l'animateur annule l'étape en attente).
`round(1000 × (1 − (t/limite)/2))`, ×2 en double points, × le multiplicateur de difficulté de la case en mode plateau, bonus de série +100 par bonne réponse d'affilée (max +500). Choix multiple : il faut exactement l'ensemble juste.

## Vérifier un changement
- `npm test` (unitaires), `npm run typecheck`, `npm run build:app && npm run test:e2e` (vrai serveur + 40 joueurs simulés, modes classique et plateau).
- `npm run dist` puis tester `build/KApOut/programme/KApOut.exe`. Pour une copie de test, mettre `"raccourcis": true, "pareFeu": true` dans son `parametres.json` (sinon elle recrée les raccourcis de l'utilisateur et demande le pare-feu).
- Pour arrêter une copie de test : par PID, jamais par nom d'image (l'utilisateur peut avoir KApOut ouvert).

## Conventions
- Pas de compte ni de base de données : fichiers JSON dans `Donnees/` (écriture atomique).
- Toujours `git push` après un commit (demande de l'utilisateur). Version installée de l'utilisateur : `C:\Users\sagot\Documents\0KApOut\KApOut\` (vérifier ses données avant de remplacer `programme\`).
