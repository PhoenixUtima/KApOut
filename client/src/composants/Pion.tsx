// Pion de jeu de société (forme classique : socle, corps évasé, collerette, tête ronde) dessiné en SVG,
// avec volume (dégradés), reflet et ombre portée. La couleur vient de l'équipe ou du joueur.
import { useId } from 'react';

/** éclaircit (+) ou assombrit (−) une couleur #rrggbb */
export function nuance(hex: string, t: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)));
  return '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

interface Props { couleur: string; actif?: boolean; className?: string; style?: React.CSSProperties; titre?: string }

export function Pion({ couleur, actif, className = '', style, titre }: Props) {
  const id = useId().replace(/:/g, '');
  const clair = nuance(couleur, 0.45), fonce = nuance(couleur, -0.45), tresFonce = nuance(couleur, -0.7);
  return (
    <svg viewBox="0 0 60 100" className={className} style={{ overflow: 'visible', ...style }} aria-label={titre}>
      {titre && <title>{titre}</title>}
      <defs>
        <linearGradient id={'corps' + id} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={fonce} />
          <stop offset=".32" stopColor={clair} />
          <stop offset=".55" stopColor={couleur} />
          <stop offset="1" stopColor={tresFonce} />
        </linearGradient>
        <radialGradient id={'tete' + id} cx=".36" cy=".32" r=".75">
          <stop offset="0" stopColor={nuance(couleur, 0.75)} />
          <stop offset=".35" stopColor={couleur} />
          <stop offset="1" stopColor={tresFonce} />
        </radialGradient>
        <radialGradient id={'ombre' + id} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#000" stopOpacity=".55" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* ombre au sol */}
      <ellipse cx="33" cy="95" rx="30" ry="7" fill={`url(#ombre${id})`} />
      {actif && <ellipse cx="30" cy="93" rx="27" ry="7" fill="none" stroke="#ffcc1f" strokeWidth="3.5" />}
      {/* socle */}
      <path d="M4 86 Q4 78 14 76 L46 76 Q56 78 56 86 Q56 93 30 93 Q4 93 4 86 Z" fill={`url(#corps${id})`} />
      <ellipse cx="30" cy="78" rx="20" ry="4.5" fill={fonce} opacity=".55" />
      {/* corps évasé */}
      <path d="M12 78 C16 64 20 52 22 40 L38 40 C40 52 44 64 48 78 Z" fill={`url(#corps${id})`} />
      {/* collerette */}
      <ellipse cx="30" cy="40" rx="14" ry="4.5" fill={`url(#corps${id})`} />
      <ellipse cx="30" cy="38.6" rx="12.5" ry="3" fill={clair} opacity=".35" />
      {/* tête */}
      <circle cx="30" cy="24" r="15" fill={`url(#tete${id})`} />
      {/* reflets */}
      <ellipse cx="24" cy="17" rx="5" ry="3.4" fill="#fff" opacity=".55" transform="rotate(-30 24 17)" />
      <path d="M19 50 C18 60 16 68 14 76" stroke="#fff" strokeOpacity=".28" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
