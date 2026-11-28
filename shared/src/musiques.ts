// Catalogue des musiques originales de KApOut (composées et rendues avec FL Studio, voir scripts/musique/).
// Chaque fiche décrit le morceau : l'IA s'en sert pour choisir la bande originale d'une partie
// et la musique de chaque question ; le lecteur (client/src/lib/sons.ts) s'en sert pour les playlists.

/** Bande originale : une ambiance pour toute la partie, ou un mélange de tout */
export type Playlist = 'melange' | 'funk' | 'jazz' | 'electro' | 'rock';
export const PLAYLISTS: Playlist[] = ['melange', 'funk', 'jazz', 'electro', 'rock'];
/** moment de la partie où un morceau peut passer */
export type Ambiance = 'lobby' | 'plateau' | 'question' | 'podium';

export interface FicheMusique {
  id: string;                         // nom du fichier client/public/musique/<id>.ogg
  titre: string;
  playlist: Exclude<Playlist, 'melange'>;
  ambiances: Ambiance[];
  style: string;
  bpm: number;
  /** 1 = très calme … 5 = très énergique */
  energie: 1 | 2 | 3 | 4 | 5;
  /** 1 = détendu … 5 = très tendu (suspense) */
  tension: 1 | 2 | 3 | 4 | 5;
  humeur: string;
  instruments: string;
  /** conseils d'utilisation (lus par l'IA) */
  notes: string;
}

export const MUSIQUES: FicheMusique[] = [
  // ---------------- Funk ----------------
  { id: 'lobby-funk', titre: 'Salle d’attente funky', playlist: 'funk', ambiances: ['lobby', 'plateau'], style: 'funk', bpm: 104, energie: 4, tension: 2,
    humeur: 'joyeux, entraînant', instruments: 'guitare rythmique « scratch », basse slap, claviers, cordes, guitare solo',
    notes: 'Groove positif pour accueillir les joueurs. Convient à un public large, soirées entre amis, quiz culture générale ou pop culture.' },
  { id: 'plateau-funk', titre: 'Groove du plateau', playlist: 'funk', ambiances: ['plateau', 'lobby'], style: 'funk mixolydien', bpm: 96, energie: 3, tension: 1,
    humeur: 'décontracté, souriant', instruments: 'guitares funk, orgue, cordes en solo',
    notes: 'Tempo moyen, laisse parler l’animateur. Idéal pendant les déplacements de pions et les tours de table.' },
  { id: 'funk-disco', titre: 'Boule à facettes', playlist: 'funk', ambiances: ['lobby', 'podium', 'plateau'], style: 'disco-funk', bpm: 118, energie: 5, tension: 1,
    humeur: 'festif, dansant', instruments: 'grosse caisse quatre temps, basse en octaves, cordes, guitare',
    notes: 'Très festif : soirées, anniversaires, thèmes années 70-80, musique, danse. Bon choix de podium pour célébrer.' },
  { id: 'funk-lent', titre: 'Funk au ralenti', playlist: 'funk', ambiances: ['plateau', 'lobby'], style: 'slow funk / soul', bpm: 88, energie: 2, tension: 1,
    humeur: 'chaleureux, posé', instruments: 'piano électrique, guitare, basse ronde, cordes',
    notes: 'Fond sonore discret et chaleureux. Pour les moments de réflexion sans stress, publics adultes, thèmes cuisine, art, voyage.' },
  { id: 'question-cordes', titre: 'Compte à rebours en cordes', playlist: 'funk', ambiances: ['question'], style: 'funk tendu, cordes répétées', bpm: 120, energie: 4, tension: 4,
    humeur: 'pressant, dramatique', instruments: 'cordes en croches, arpèges de clavier, guitare',
    notes: 'Suspense « jeu télé » sans être agressif. Questions de connaissances classiques, histoire, géographie.' },
  { id: 'funk-question', titre: 'Chrono funky', playlist: 'funk', ambiances: ['question'], style: 'funk mineur rapide', bpm: 124, energie: 4, tension: 3,
    humeur: 'malicieux, nerveux', instruments: 'batterie funk, basse, guitare scratch, cordes',
    notes: 'Tension légère et ludique : questions amusantes, devinettes, pop culture, sport.' },
  { id: 'podium', titre: 'Fanfare du podium', playlist: 'funk', ambiances: ['podium'], style: 'funk triomphal', bpm: 112, energie: 5, tension: 1,
    humeur: 'victorieux', instruments: 'fanfare de cuivres en ouverture, cordes, guitare',
    notes: 'Le seul morceau avec des cuivres : à garder pour la remise des prix.' },
  // ---------------- Jazz ----------------
  { id: 'lobby-jazz', titre: 'Club de jazz', playlist: 'jazz', ambiances: ['lobby', 'plateau'], style: 'jazz swing', bpm: 132, energie: 3, tension: 1,
    humeur: 'élégant, convivial', instruments: 'contrebasse en marche, piano, saxophone, flûte',
    notes: 'Ambiance bar à cocktails. Soirées adultes, entreprise, culture générale, littérature, cinéma classique.' },
  { id: 'plateau-jazz', titre: 'Jazz de salon', playlist: 'jazz', ambiances: ['plateau', 'lobby'], style: 'jazz medium swing', bpm: 104, energie: 2, tension: 1,
    humeur: 'feutré, détendu', instruments: 'piano, orgue, saxophone, guitare',
    notes: 'Discret et chic, n’envahit pas la parole. Bon pour des parties longues.' },
  { id: 'jazz-bossa', titre: 'Bossa sur la plage', playlist: 'jazz', ambiances: ['plateau', 'lobby'], style: 'bossa nova', bpm: 136, energie: 2, tension: 1,
    humeur: 'ensoleillé, doux', instruments: 'guitare bossa, flûte, saxophone, cordes',
    notes: 'Rythme brésilien léger. Thèmes voyage, été, Brésil, nature, cuisine ; public familial.' },
  { id: 'jazz-ballade', titre: 'Ballade de minuit', playlist: 'jazz', ambiances: ['plateau'], style: 'ballade jazz aux balais', bpm: 66, energie: 1, tension: 1,
    humeur: 'calme, nostalgique', instruments: 'piano, saxophone, balais, contrebasse',
    notes: 'Très calme. Pour les questions de réflexion longues, les moments émouvants (souvenirs, histoire), ou une pause.' },
  { id: 'question-jazz', titre: 'Swing chronométré', playlist: 'jazz', ambiances: ['question'], style: 'jazz up-tempo', bpm: 168, energie: 4, tension: 3,
    humeur: 'vif, espiègle', instruments: 'walking bass, piano, saxophone, flûte',
    notes: 'Rapide sans être stressant. Questions de culture, art, cinéma ancien.' },
  { id: 'jazz-manouche', titre: 'Pompe manouche', playlist: 'jazz', ambiances: ['question', 'lobby'], style: 'jazz manouche', bpm: 190, energie: 4, tension: 3,
    humeur: 'virtuose, pétillant', instruments: 'guitare « pompe », guitare solo, violons, flûte',
    notes: 'Très rapide et acoustique. Questions sur la France, Paris, la musique, les années 30-50 ; questions de rapidité.' },
  { id: 'podium-jazz', titre: 'Final jazz', playlist: 'jazz', ambiances: ['podium'], style: 'big band sans cuivres', bpm: 150, energie: 5, tension: 1,
    humeur: 'célébration', instruments: 'piano, guitare, saxophone, flûte',
    notes: 'Fin de partie élégante.' },
  // ---------------- Électro ----------------
  { id: 'lobby-house', titre: 'House d’accueil', playlist: 'electro', ambiances: ['lobby', 'podium'], style: 'house', bpm: 122, energie: 4, tension: 2,
    humeur: 'moderne, motivant', instruments: 'kick quatre temps, basse synthé, stabs, lead',
    notes: 'Énergie de club. Jeunes publics, ados, soirées, thèmes technologie, jeux vidéo, réseaux sociaux.' },
  { id: 'lobby-chill', titre: 'Chill d’accueil', playlist: 'electro', ambiances: ['lobby', 'plateau'], style: 'chillout', bpm: 86, energie: 2, tension: 1,
    humeur: 'apaisant, rêveur', instruments: 'piano arpégé, nappes, sub-basse, cordes',
    notes: 'Fond doux, idéal en classe, en entreprise ou avec des enfants.' },
  { id: 'plateau-ambiance', titre: 'Nappes du plateau', playlist: 'electro', ambiances: ['plateau'], style: 'ambient downtempo', bpm: 76, energie: 1, tension: 2,
    humeur: 'mystérieux, posé', instruments: 'nappes, piano, cordes',
    notes: 'Légèrement mystérieux : thèmes sciences, espace, énigmes, nature.' },
  { id: 'electro-lofi', titre: 'Lo-fi des révisions', playlist: 'electro', ambiances: ['plateau', 'lobby'], style: 'lo-fi hip-hop', bpm: 80, energie: 2, tension: 1,
    humeur: 'cosy, studieux', instruments: 'accords jazzy, nappe, batterie hip-hop traînante, sub',
    notes: 'Ambiance « révisions ». Parfait en classe, pour des quiz scolaires, de vocabulaire, de langues.' },
  { id: 'electro-ambient', titre: 'Apesanteur', playlist: 'electro', ambiances: ['plateau'], style: 'ambient', bpm: 70, energie: 1, tension: 1,
    humeur: 'contemplatif, lumineux', instruments: 'nappes, piano, cordes',
    notes: 'Le plus calme. Espace, océans, méditation, questions longues ou images à observer.' },
  { id: 'question-pulse', titre: 'Pulsation', playlist: 'electro', ambiances: ['question'], style: 'électro pulsée', bpm: 132, energie: 4, tension: 4,
    humeur: 'tendu, hypnotique', instruments: 'kick, basse pulsée, arpèges 16es',
    notes: 'Suspense moderne type jeu télé. Questions difficiles, sciences, technologie.' },
  { id: 'electro-dnb', titre: 'Course contre la montre', playlist: 'electro', ambiances: ['question'], style: 'drum & bass', bpm: 172, energie: 5, tension: 5,
    humeur: 'urgent, intense', instruments: 'breakbeat rapide, sub-basse, nappes, arpèges',
    notes: 'Le plus stressant : questions de rapidité, temps courts (5-10 s), manches finales, sport, jeux vidéo.' },
  { id: 'electro-trap', titre: 'Trap épique', playlist: 'electro', ambiances: ['question', 'podium'], style: 'trap demi-temps', bpm: 140, energie: 4, tension: 4,
    humeur: 'puissant, cinématique', instruments: 'basse 808, charleston en roulements, nappe, arpèges',
    notes: 'Gros son moderne : ados, rap, culture urbaine, questions « boss » ou à double points.' },
  { id: 'electro-breakbeat', titre: 'Breakbeat', playlist: 'electro', ambiances: ['lobby', 'question'], style: 'breakbeat', bpm: 128, energie: 4, tension: 3,
    humeur: 'dynamique, joueur', instruments: 'rythmes cassés, basse synthé, stabs, lead',
    notes: 'Dynamique sans être angoissant : questions de culture numérique, jeux vidéo, années 90-2000.' },
  { id: 'podium-electro', titre: 'Final électro', playlist: 'electro', ambiances: ['podium', 'lobby'], style: 'EDM', bpm: 126, energie: 5, tension: 1,
    humeur: 'euphorique', instruments: 'montée de caisse claire, kick, basse, synthés',
    notes: 'Montée puis explosion : parfait pour révéler le gagnant.' },
  // ---------------- Rock ----------------
  { id: 'rock-energie', titre: 'Plein volume', playlist: 'rock', ambiances: ['lobby', 'podium'], style: 'rock binaire', bpm: 140, energie: 5, tension: 2,
    humeur: 'énergique, rebelle', instruments: 'guitares saturées en quintes, basse, batterie, guitare solo',
    notes: 'Pour réveiller la salle. Thèmes rock, sport, cinéma d’action, voitures.' },
  { id: 'rock-shuffle', titre: 'Blues du dé', playlist: 'rock', ambiances: ['plateau', 'lobby'], style: 'blues-rock shuffle', bpm: 116, energie: 3, tension: 1,
    humeur: 'cool, rétro', instruments: 'basse boogie, guitare, orgue, guitare solo',
    notes: 'Blues de 12 mesures, ambiance road-trip : États-Unis, western, années 50-60, histoire de la musique.' },
  { id: 'rock-ballade', titre: 'Ballade électrique', playlist: 'rock', ambiances: ['plateau'], style: 'ballade rock', bpm: 76, energie: 2, tension: 1,
    humeur: 'tendre, nostalgique', instruments: 'guitare arpégée, cordes, orgue',
    notes: 'Calme, pour réfléchir ou évoquer des souvenirs.' },
  { id: 'rock-metal', titre: 'Double pédale', playlist: 'rock', ambiances: ['question'], style: 'metal', bpm: 160, energie: 5, tension: 5,
    humeur: 'féroce, épique', instruments: 'double grosse caisse, guitares saturées, chœurs, nappes',
    notes: 'Très intense : questions difficiles, manches finales, thèmes fantasy, mythologie, jeux vidéo. À éviter avec de jeunes enfants.' },
  { id: 'rock-podium', titre: 'Hymne du vainqueur', playlist: 'rock', ambiances: ['podium'], style: 'hymne rock', bpm: 132, energie: 5, tension: 1,
    humeur: 'héroïque', instruments: 'guitares, chœurs, cordes, batterie',
    notes: 'Hymne de stade pour la remise des prix.' }
];

export const ficheMusique = (id: string | undefined | null) => (id ? MUSIQUES.find((m) => m.id === id) : undefined);

/** morceaux d'une playlist pour une ambiance (« mélange » : tous) */
export function morceaux(playlist: Playlist, ambiance: Ambiance): string[] {
  return MUSIQUES.filter((m) => (playlist === 'melange' || m.playlist === playlist) && m.ambiances.includes(ambiance)).map((m) => m.id);
}

/** résumé des fiches pour l'IA (une ligne par morceau) */
export function fichesPourIA(ambiance?: Ambiance): string {
  return MUSIQUES.filter((m) => !ambiance || m.ambiances.includes(ambiance))
    .map((m) => `- ${m.id} [${m.playlist}; ${m.ambiances.join('/')}] ${m.style}, ${m.bpm} bpm, énergie ${m.energie}/5, tension ${m.tension}/5, ${m.humeur}. ${m.notes}`)
    .join('\n');
}
