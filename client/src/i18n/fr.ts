// KApOut — tous les textes de l'interface (français).
// Pour traduire : copier ce fichier (ex. en.ts) en gardant les mêmes clés, puis le choisir dans i18n/index.ts.
export const fr = {
  appli: { nom: 'KApOut', slogan: 'Le quiz qui met KO !' },
  commun: {
    retour: 'Retour', fermer: 'Fermer', annuler: 'Annuler', valider: 'Valider', enregistrer: 'Enregistrer', supprimer: 'Supprimer',
    dupliquer: 'Dupliquer', oui: 'Oui', non: 'Non', ok: 'OK', suivant: 'Suivant', chargement: 'Chargement…',
    pleinEcran: 'Plein écran (F11)', quitterPleinEcran: 'Quitter le plein écran', erreur: 'Une erreur est survenue',
    enregistre: 'Enregistré', enregistrement: 'Enregistrement…', secondes: 's', pts: 'pts', confirmer: 'Confirmer'
  },
  erreurs: {
    pinInconnu: 'Ce code PIN ne correspond à aucune partie.',
    pseudoPris: 'Ce pseudo est déjà pris.',
    pseudoCourt: 'Ton pseudo doit faire au moins 2 caractères.',
    pseudoRefuse: 'Ce pseudo n’est pas autorisé. Choisis-en un autre.',
    partieFinie: 'Cette partie est terminée.',
    complet: 'La partie est complète.',
    tropDEssais: 'Trop d’essais. Recharge la page.',
    sessionInconnue: 'Ta session a expiré.',
    tropTard: 'Trop tard !',
    dejaRepondu: 'Tu as déjà répondu.',
    pasTonTour: 'Ce n’est pas ton tour.',
    reponseInvalide: 'Réponse invalide.',
    quizIntrouvable: 'Quiz introuvable.',
    aucuneQuestion: 'Ce quiz n’a aucune question complète.',
    deconnecte: 'Connexion perdue… reconnexion en cours',
    horsLigne: 'Pas de connexion Internet.',
    imageInvalide: 'Ce fichier n’est pas une image valide.',
    imageTropGrande: 'Image trop grande.',
    urlInvalide: 'Adresse invalide.',
    cleManquante: 'Ajoute d’abord ta clé Gemini dans Paramètres › Intelligence artificielle.',
    cleInvalide: 'La clé Gemini est refusée par Google. Vérifie-la dans Paramètres.',
    quota: 'Limite gratuite de Gemini atteinte pour le moment. Réessaie dans une minute.',
    modeleIntrouvable: 'Modèle Gemini introuvable. Vérifie le nom du modèle dans Paramètres.',
    reponseIllisible: 'L’IA a répondu quelque chose d’illisible. Réessaie.',
    erreurIA: 'L’IA n’a pas pu répondre. Réessaie.',
    introuvable: 'Introuvable.'
  },
  formes: { triangle: 'Triangle', losange: 'Losange', cercle: 'Cercle', carre: 'Carré' },
  types: {
    quiz: 'Quiz', vraifaux: 'Vrai ou faux', texte: 'Réponse à taper', curseur: 'Curseur', puzzle: 'Puzzle',
    sondage: 'Sondage', nuage: 'Nuage de mots', diapo: 'Diapositive'
  },
  typesAide: {
    quiz: '2 à 4 réponses, une ou plusieurs bonnes', vraifaux: 'Vrai ou faux', texte: 'Les joueurs tapent la réponse',
    curseur: 'Une valeur sur une échelle', puzzle: 'Remettre dans l’ordre', sondage: 'Recueillir des avis, sans points',
    nuage: 'Réponses courtes en nuage', diapo: 'Titre, texte et média, sans réponse'
  },
  points: { standard: 'Standard', double: 'Double points', aucun: 'Aucun point' },
  vraiFaux: { vrai: 'Vrai', faux: 'Faux' },

  /* ---------- joueur ---------- */
  joueur: {
    pinPlaceholder: 'Code PIN', entrer: 'Entrer', pseudoPlaceholder: 'Pseudo', cestParti: 'C’est parti !',
    choisirEquipe: 'Choisis ton équipe', equipeAuto: 'Au hasard',
    dansLaPartie: 'Tu es dans la partie !', pseudoAEcran: 'Ton pseudo s’affiche à l’écran ?',
    attenteDebut: 'Attends que l’animateur lance la partie…',
    question: (n: number, t: number) => (t ? `Question ${n} sur ${t}` : `Question ${n}`),
    prepare: 'Prépare-toi !',
    regardeVideo: 'Regarde la vidéo à l’écran',
    regardeEcran: 'Regarde l’écran',
    attente: ['Tu es rapide ?', 'Réponse enregistrée…', 'Suspense…', 'Les autres réfléchissent encore…', 'Croisons les doigts !'],
    correct: 'Correct', incorrect: 'Incorrect', tempsEcoule: 'Temps écoulé', merci: 'Merci pour ta réponse !',
    serie: (n: number) => `Série de ${n} bonnes réponses`,
    bonusSerie: (n: number) => `+${n} bonus de série`,
    tuEs: (r: number) => `Tu es ${r === 1 ? '1er' : r + 'e'}`,
    aPtsDe: (pts: number, r: number) => `à ${pts} pts du ${r === 1 ? '1er' : r + 'e'}`,
    enTete: 'Tu es en tête !',
    pasTonTour: (nom?: string) => (nom ? `C’est au tour de ${nom}` : 'Ce n’est pas ton tour'),
    cetaitTour: (nom?: string) => (nom ? `C’était au tour de ${nom}` : 'Ce n’était pas ton tour'),
    tonTour: 'C’est ton tour !',
    caseActuelle: (c: number, n: number) => `Case ${c} sur ${n}`,
    finale: 'Partie terminée', rangFinal: (r: number) => (r === 1 ? '1re place !' : `${r}e place`),
    score: 'Score', exclu: 'Tu as été retiré de la partie.', fermee: 'La partie est terminée.',
    rejouer: 'Rejoindre une autre partie', envoyer: 'Envoyer', valider: 'Valider',
    tapeReponse: 'Tape ta réponse', motCourt: 'Un mot ou deux', glisser: 'Fais glisser pour remettre dans l’ordre',
    choisisN: (n: number) => `Choisis ${n} réponses`, choixMultiples: 'Plusieurs réponses possibles',
    pause: 'Pause', reconnexion: 'Reconnexion…', rejoindre: 'Rejoindre',
    pinAide: 'Saisis le code affiché à l’écran'
  },

  /* ---------- écran animateur ---------- */
  ecran: {
    rejoindre: 'Rejoins la partie sur', avecPin: 'avec le code PIN :', ouScanne: 'ou scanne le QR code',
    joueurs: (n: number) => `${n} joueur${n > 1 ? 's' : ''}`, attenteJoueurs: 'En attente des joueurs…',
    demarrer: 'Démarrer', cliquerExclure: 'Clique sur un pseudo pour le retirer',
    reponses: (n: number) => `${n} réponse${n > 1 ? 's' : ''}`,
    passer: 'Passer', suivant: 'Suivant', podium: 'Podium', classement: 'Classement', resultats: 'Résultats',
    pause: 'Pause', reprendre: 'Reprendre', terminer: 'Terminer la partie', confirmerTerminer: 'Terminer la partie maintenant et afficher le podium ?',
    son: 'Son', couperSon: 'Couper le son', remettreSon: 'Remettre le son', projection: 'Écran projeté', fermerProjection: 'Fermer l’écran projeté',
    tapezTel: 'Tapez votre réponse sur votre téléphone', motsTel: 'Envoyez un ou deux mots depuis votre téléphone',
    chronoApresVideo: 'Le chrono démarre à la fin de la vidéo', passerVideo: 'Passer la vidéo',
    bonneReponse: 'Bonne réponse', bonnesReponses: 'Réponses acceptées', bonOrdre: 'Le bon ordre',
    ontTrouve: (n: number, t: number) => `${n} sur ${t} ont trouvé`, aucuneReponse: 'Aucune réponse',
    tolerance: (t: number, u: string) => `± ${t}${u ? ' ' + u : ''}`,
    premier: '1er', deuxieme: '2e', troisieme: '3e', gagnant: 'Victoire !',
    rapportEnregistre: 'Rapport enregistré', voirRapport: 'Voir le rapport', accueil: 'Retour aux quiz',
    pinLabel: 'PIN du jeu', options: 'Options', enchainementAuto: 'Enchaînement automatique', questionsAleatoires: 'Questions dans le désordre',
    musique: 'Musique', adresse: 'Adresse', fin: 'Partie terminée', nouvellePartie: 'Rejouer ce quiz',
    diapo: 'Diapositive', pointsDoubles: 'Double points !', sansPoints: 'Sans points',
    equipes: 'Équipes', melangerEquipes: 'Répartir au hasard', personne: 'Personne pour l’instant',
    deconnecte: 'déconnecté', pasDeJoueur: 'Il faut au moins un joueur pour démarrer.',
    internetRequis: 'Vidéo YouTube indisponible : pas de connexion Internet.', videoErreur: 'La vidéo ne peut pas être lue.',
    plusieursCartes: 'Carte réseau', publique: 'Adresse publique (Internet)', attentePartie: 'En attente d’une partie…'
  },
  plateau: {
    titre: 'Plateau', tour: (n: string) => `Au tour de : ${n}`, lancerDe: 'Lancer le dé', avancer: (n: number) => `Avancer de ${n}`,
    poserQuestion: 'Poser la question de la case', questionHasard: 'Question au hasard', tourSuivant: 'Tour suivant',
    deplacerAide: 'Clique sur une case pour y déplacer le pion actif',
    choisirPion: 'Clique sur un pion pour lui donner la main',
    bonne: 'Bonne réponse !', mauvaise: 'Mauvaise réponse', depart: 'Départ', arrivee: 'Arrivée',
    bonus: (n: number) => `Bonus : avancer de ${n}`, malus: (n: number) => `Malus : reculer de ${-n}`, vide: 'Case libre',
    appliquer: 'Appliquer', reculer: 'Reculer d’une case', avancer1: 'Avancer d’une case', arrive: 'est arrivé(e) !',
    caseN: (n: number) => `Case ${n}`, tousRepondent: 'Tout le monde répond', actifRepond: 'Seul le pion actif répond'
  },

  /* ---------- espace modérateur ---------- */
  modo: {
    mesQuiz: 'Mes quiz', rapports: 'Rapports', parametres: 'Paramètres', quitter: 'Quitter',
    nouveauQuiz: 'Créer un quiz', nouveauPlateau: 'Créer un jeu de plateau', rechercher: 'Rechercher un quiz…',
    aucunQuiz: 'Aucun quiz pour l’instant. Crée le premier !', aucunResultat: 'Aucun quiz ne correspond.',
    questions: (n: number) => `${n} question${n > 1 ? 's' : ''}`, modifie: 'Modifié', jouer: 'Jouer', modifier: 'Modifier',
    exporter: 'Exporter', importer: 'Importer', importerAide: 'Glisse un fichier .quiz.json ici, ou clique sur Importer',
    importe: 'Quiz importé !', exporte: 'Fichier exporté dans Donnees\\Exports',
    supprimerQuiz: (t: string) => `Mettre « ${t} » à la corbeille ?`, partieEnCours: 'Partie en cours', revenirPartie: 'Revenir à la partie',
    fermerPartie: 'Fermer la partie', modeClassique: 'Classique', modePlateau: 'Plateau',
    lancerTitre: 'Lancer une partie', lancer: 'Lancer', incompletes: (n: number) => `${n} question${n > 1 ? 's' : ''} incomplète${n > 1 ? 's' : ''} (ignorée${n > 1 ? 's' : ''})`,
    ouvrirDossier: 'Ouvrir le dossier des quiz'
  },
  editeur: {
    titrePlaceholder: 'Titre du quiz', ajouter: 'Ajouter', ajouterQuestion: 'Ajouter une question',
    questionPlaceholder: 'Commence à taper ta question', titreDiapo: 'Titre de la diapositive', texteDiapo: 'Texte de la diapositive (facultatif)',
    reponse: (n: number) => `Réponse ${n}${n > 2 ? ' (facultative)' : ''}`, ajouterMedia: 'Ajouter une image ou une vidéo',
    changerMedia: 'Changer', retirerMedia: 'Retirer',
    type: 'Type de question', temps: 'Limite de temps', points: 'Points', choix: 'Choix des réponses',
    choixUnique: 'Choix unique', choixMultiple: 'Réponses multiples', media: 'Média',
    debut: 'Début (s)', fin: 'Fin (s)', chrono: 'Chrono', chronoPendant: 'Pendant la vidéo', chronoApres: 'Après la vidéo',
    acceptees: 'Réponses acceptées', ajouterAcceptee: 'Ajouter une réponse acceptée', accepteeAide: 'Majuscules, accents et espaces sont ignorés.',
    min: 'Minimum', max: 'Maximum', pas: 'Pas', unite: 'Unité', bonneValeur: 'Bonne réponse', toleranceL: 'Tolérance (±)',
    elements: 'Éléments dans le bon ordre', element: (n: number) => `Élément ${n}${n > 3 ? ' (facultatif)' : ''}`,
    puzzleAide: 'Écris les éléments dans le bon ordre : ils seront mélangés pour les joueurs.',
    nuageAide: 'Les joueurs envoient un ou deux mots. Les réponses identiques grossissent dans le nuage.',
    sondageAide: 'Pas de bonne réponse : on affiche simplement la répartition.',
    problemes: 'À compléter', reglages: 'Réglages du quiz', description: 'Description', couverture: 'Image de couverture',
    mode: 'Mode de jeu', modeClassiqueAide: 'Les questions s’enchaînent, comme à la télé.',
    modePlateauAide: 'Un plateau de cases : l’animateur déplace les pions, chaque case pose une question.',
    tester: 'Jouer', ia: 'Générer avec l’IA', plateau: 'Plateau', questionsOnglet: 'Questions',
    mediaTitre: 'Ajouter un média', imagePC: 'Image du PC', imageURL: 'Image par lien', youtube: 'Vidéo YouTube',
    choisirFichier: 'Choisir une image', deposerImage: 'ou glisse une image ici', lienImage: 'Colle le lien d’une image (https://…)',
    lienYoutube: 'Colle un lien YouTube (youtu.be, watch?v=, shorts…)', lienYoutubeInvalide: 'Lien YouTube non reconnu.',
    telechargementImage: 'Téléchargement de l’image…', imageGardeeEnLigne: 'Image gardée en ligne (il faudra Internet pour l’afficher).',
    apercu: 'Aperçu', utiliser: 'Utiliser', internetRequis: 'L’aperçu YouTube a besoin d’Internet.',
    supprimerQuestion: 'Supprimer la question', dupliquerQuestion: 'Dupliquer la question', bonneReponseAide: 'Clique sur la coche pour marquer la bonne réponse',
    vraiEstJuste: 'La bonne réponse est :'
  },
  plateauEditeur: {
    taille: 'Nombre de cases', colonnes: 'Cases par ligne', typeCase: 'Type de case', question: 'Question de la case',
    hasard: 'Au hasard (parmi les questions pas encore posées)', effet: 'Nombre de cases', libelle: 'Texte (facultatif)',
    equipes: 'Jouer en équipes', equipesAide: 'Un pion par équipe. Les joueurs choisissent leur équipe en arrivant.',
    ajouterEquipe: 'Ajouter une équipe', de: 'Dé virtuel', faces: 'Faces du dé', quiRepond: 'Qui répond à la question d’une case ?',
    remplir: 'Attacher les questions dans l’ordre', vider: 'Détacher toutes les questions',
    cliquerCase: 'Clique sur une case pour la régler',
    types: { depart: 'Départ', question: 'Question', bonus: 'Bonus', malus: 'Malus', vide: 'Case libre', arrivee: 'Arrivée' }
  },
  ia: {
    titre: 'Générer des questions avec l’IA', theme: 'Thème', themePlaceholder: 'ex. Les planètes du système solaire',
    nombre: 'Nombre de questions', difficulte: 'Difficulté', facile: 'Facile', moyen: 'Moyen', difficile: 'Difficile',
    types: 'Types de questions', public: 'Public (facultatif)', publicPlaceholder: 'ex. élèves de CM2',
    generer: 'Générer', generation: 'L’IA réfléchit…', ajouter: (n: number) => `Ajouter ${n} question${n > 1 ? 's' : ''}`,
    verifier: 'Relis les questions : l’IA peut se tromper.', pasDeCle: 'Pour utiliser l’IA, ajoute ta clé Gemini gratuite dans Paramètres.',
    allerParametres: 'Ouvrir les paramètres', internet: 'Cette fonction a besoin d’Internet.'
  },
  rapports: {
    titre: 'Rapports des parties', aucun: 'Aucune partie jouée pour l’instant.', joueurs: (n: number) => `${n} joueur${n > 1 ? 's' : ''}`,
    reussite: 'Taux de réussite', parQuestion: 'Par question', parJoueur: 'Par joueur', exporterCsv: 'Ouvrir le CSV (Excel)',
    montrerCsv: 'Montrer dans l’Explorateur', rang: 'Rang', joueur: 'Joueur', score: 'Score', bonnes: 'Bonnes réponses',
    reponse: 'Réponse', temps: 'Temps', supprimer: 'Supprimer ce rapport ?', equipe: 'Équipe', detail: 'Détail',
    nbReponses: (n: number) => `${n} réponse${n > 1 ? 's' : ''}`
  },
  parametres: {
    titre: 'Paramètres', demarrage: 'Démarrage', pleinEcran: 'Plein écran au démarrage', cinematique: 'Cinématique d’ouverture',
    reseau: 'Réseau', port: 'Port réseau', portAide: 'Pris en compte au prochain démarrage.', portActuel: (p: number) => `Port utilisé en ce moment : ${p}`,
    carte: 'Carte réseau pour le QR code', auto: 'Automatique', pareFeu: 'Autoriser KApOut dans le pare-feu Windows',
    pareFeuAide: 'À refaire si les téléphones n’arrivent pas à rejoindre la partie.', pareFeuOk: 'Règle de pare-feu ajoutée.', pareFeuKo: 'Autorisation annulée ou refusée.',
    tunnel: 'Adresse publique (jouer à distance)', tunnelAide: 'Crée une adresse Internet temporaire avec Cloudflare Tunnel (gratuit, sans compte). Le premier lancement télécharge cloudflared (~ 60 Mo).',
    tunnelEtat: { arrete: 'Désactivée', telechargement: 'Téléchargement de cloudflared…', demarrage: 'Démarrage…', actif: 'Active', erreur: 'Erreur' },
    donnees: 'Données', dossier: 'Dossier des données', ouvrirDossier: 'Ouvrir dans l’Explorateur', choisirDossier: 'Choisir un autre dossier',
    dossierDefaut: 'Revenir au dossier par défaut', donneesAide: 'Pour sauvegarder ou partager, copie simplement ce dossier.',
    pseudos: 'Pseudos des joueurs', filtre: 'Filtrer les pseudos injurieux', motsAjoutes: 'Mots interdits en plus (un par ligne)',
    ia: 'Intelligence artificielle (Gemini)', cle: 'Clé API Gemini', cleAide: 'Gratuite : crée-la en 2 minutes sur Google AI Studio avec ton compte Google, puis colle-la ici. Elle reste sur ce PC.',
    obtenirCle: 'Obtenir une clé gratuite', modele: 'Modèle', son: 'Son', volume: 'Volume', apropos: 'À propos',
    version: (v: string) => `Version ${v}`, redemarrer: 'Redémarrer KApOut', horsAppli: 'Certains réglages ne sont disponibles que dans l’application.'
  },
  intro: { passer: 'Échap pour passer' }
};

export type Textes = typeof fr;
