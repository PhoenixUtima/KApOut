// Icônes de l'interface (traits droits, angles vifs) : remplacent les emojis dans les boutons.
const TRACES: Record<string, string> = {
  de: 'M4 4h16v16H4z M8.5 8.5h.01 M15.5 15.5h.01 M15.5 8.5h.01 M8.5 15.5h.01 M12 12h.01',
  corbeille: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  stats: 'M4 20h16 M7 20v-7 M12 20V6 M17 20v-10',
  etincelle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M19 3v4 M17 5h4',
  dossier: 'M3 6h7l2 2h9v11H3z',
  flamme: 'M12 21c-4 0-6-3-6-6 0-4 3-6 4-10 2 2 3 4 3 6 1-1 2-2 2-4 2 2 3 5 3 8 0 3-2 6-6 6z',
  ecran: 'M3 4h18v12H3z M8 20h8 M12 16v4',
  pause: 'M7 5h3v14H7z M14 5h3v14h-3z',
  lecture: 'M7 4l12 8-12 8z',
  nuage: 'M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z',
  image: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15.5 9h.01',
  maison: 'M3 11l9-8 9 8 M5 9v11h5v-6h4v6h5V9',
  son: 'M4 9h4l5-4v14l-5-4H4z M16 9c1 1 1 5 0 6 M19 6c2.5 3 2.5 9 0 12',
  muet: 'M4 9h4l5-4v14l-5-4H4z M16 9l5 6 M21 9l-5 6',
  musique: 'M9 18V5l11-2v13 M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3z M20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  couronne: 'M3 18h18 M4 16L3 6l5 4 4-6 4 6 5-4-1 10z',
  rejouer: 'M4 4v6h6 M5 10a8 8 0 1 1 1 6',
  clavier: 'M2 6h20v12H2z M6 10h.01 M10 10h.01 M14 10h.01 M18 10h.01 M7 14h10',
  tele: 'M3 7h18v12H3z M8 3l4 4 4-4',
  trophee: 'M7 4h10v5a5 5 0 0 1-10 0z M7 6H4v2a3 3 0 0 0 3 3 M17 6h3v2a3 3 0 0 1-3 3 M12 14v4 M8 21h8',
  eclair: 'M13 2L4 14h7l-1 8 9-12h-7z',
  question: 'M9 9a3 3 0 1 1 4 2.8c-.7.4-1 1-1 1.7V15 M12 19h.01',
  alerte: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
  lien: 'M10 14l4-4 M8 11l-3 3a3 3 0 0 0 4 4l3-3 M16 13l3-3a3 3 0 0 0-4-4l-3 3',
  bouclier: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  cle: 'M14 10a4 4 0 1 0-1.5 3.1L21 21 M17 17l2-2 M19 19l1.5-1.5',
  importer: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  exporter: 'M12 4v12 M7 11l5 5 5-5 M4 20h16',
  crayon: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  cible: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 12h.01',
  dupliquer: 'M8 8h12v12H8z M4 16V4h12',
  croix: 'M6 6l12 12 M18 6L6 18',
  plus: 'M12 5v14 M5 12h14',
  coche: 'M4 12l5 5L20 6',
  fleche: 'M5 12h14 M13 6l6 6-6 6',
  externe: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6'
};
export type NomIcone = keyof typeof TRACES;

export function Icone({ nom, taille = '1.1em', className = '', epaisseur = 2.3 }: { nom: NomIcone; taille?: number | string; className?: string; epaisseur?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} className={'inline-block shrink-0 ' + className} fill="none" stroke="currentColor"
      strokeWidth={epaisseur} strokeLinecap="square" strokeLinejoin="miter" aria-hidden>
      <path d={TRACES[nom]} />
    </svg>
  );
}
