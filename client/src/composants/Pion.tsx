// Pions de jeu de société dessinés en SVG (volume par dégradés, reflet, ombre portée). La couleur vient de
// l'équipe ou du joueur ; la forme est choisie par le joueur dans le salon d'attente.
import { useId } from 'react';
import type { FormePion } from '@kapout/shared';

/** éclaircit (+) ou assombrit (−) une couleur #rrggbb */
export function nuance(hex: string, t: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)));
  return '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

interface Props { couleur: string; forme?: FormePion; actif?: boolean; className?: string; style?: React.CSSProperties; titre?: string }

/** socle rond commun à plusieurs pions */
const Socle = ({ corps, fonce }: { corps: string; fonce: string }) => (
  <>
    <path d="M6 87 Q6 80 15 78 L45 78 Q54 80 54 87 Q54 93 30 93 Q6 93 6 87 Z" fill={corps} />
    <ellipse cx="30" cy="80" rx="19" ry="4" fill={fonce} opacity=".5" />
  </>
);

export function Pion({ couleur, forme = 'classique', actif, className = '', style, titre }: Props) {
  const id = useId().replace(/:/g, '');
  const clair = nuance(couleur, 0.45), fonce = nuance(couleur, -0.45), tresFonce = nuance(couleur, -0.7);
  const corps = `url(#corps${id})`, tete = `url(#tete${id})`;
  const trait = { stroke: tresFonce, strokeWidth: 1.2, strokeLinejoin: 'round' as const };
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
      {forme === 'classique' && (
        <>
          <path d="M4 86 Q4 78 14 76 L46 76 Q56 78 56 86 Q56 93 30 93 Q4 93 4 86 Z" fill={corps} />
          <ellipse cx="30" cy="78" rx="20" ry="4.5" fill={fonce} opacity=".55" />
          <path d="M12 78 C16 64 20 52 22 40 L38 40 C40 52 44 64 48 78 Z" fill={corps} />
          <ellipse cx="30" cy="40" rx="14" ry="4.5" fill={corps} />
          <ellipse cx="30" cy="38.6" rx="12.5" ry="3" fill={clair} opacity=".35" />
          <circle cx="30" cy="24" r="15" fill={tete} />
          <ellipse cx="24" cy="17" rx="5" ry="3.4" fill="#fff" opacity=".55" transform="rotate(-30 24 17)" />
          <path d="M19 50 C18 60 16 68 14 76" stroke="#fff" strokeOpacity=".28" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      )}
      {forme === 'meeple' && (
        <>
          <path d="M24 46 L9 51 Q2 53 3 59 Q4 64 10 64 L19 63 L12 87 Q11 93 17 93 L25 93 Q28 93 29 90 L30 82 L31 90 Q32 93 35 93 L43 93 Q49 93 48 87 L41 63 L50 64 Q56 64 57 59 Q58 53 51 51 L36 46 Z" fill={corps} {...trait} />
          <circle cx="30" cy="35" r="12" fill={corps} {...trait} />
          <path d="M22 30 Q25 25 31 25" stroke="#fff" strokeOpacity=".55" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M8 55 Q16 52 24 51" stroke="#fff" strokeOpacity=".3" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {forme === 'cheval' && (
        <>
          <Socle corps={corps} fonce={fonce} />
          {/* tête de cheval (cavalier d'échecs) */}
          <path d="M15 79 L45 79 L43 68 Q41 59 45 50 Q49 41 47 32 Q44 21 34 16 L33 9 L28 15 L25 11 L23 18 Q16 22 13 30 L6 41 Q4 46 9 48 Q13 49 17 45 L24 41 Q27 47 22 54 Q15 63 15 79 Z" fill={corps} {...trait} />
          <path d="M34 17 Q44 24 45 36 Q46 44 42 52" stroke={tresFonce} strokeWidth="3" fill="none" strokeLinecap="round" opacity=".55" />
          <circle cx="24" cy="27" r="2.2" fill={tresFonce} />
          <circle cx="23.4" cy="26.4" r=".8" fill="#fff" />
          <path d="M9 44 L11 43" stroke={tresFonce} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M20 22 Q15 28 12 34" stroke="#fff" strokeOpacity=".45" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      )}
      {forme === 'voiture' && (
        <>
          {/* petite voiture rétro vue de côté */}
          <path d="M3 82 L3 71 Q4 65 12 64 L18 63 L25 52 Q27 49 31 49 L42 49 Q46 49 48 53 L53 63 Q58 64 58 71 L58 82 Z" fill={corps} {...trait} />
          <path d="M27 54 L22 62 L35 62 L35 54 Z" fill="#d9eeff" opacity=".9" />
          <path d="M38 54 L38 62 L50 62 L46 55 Q45 54 43 54 Z" fill="#d9eeff" opacity=".9" />
          <path d="M6 70 L56 70" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
          <rect x="53" y="66" width="5" height="4" fill="#ffe27a" />
          <rect x="3" y="67" width="3" height="4" fill="#ff6b6b" />
          {[16, 46].map((x) => (
            <g key={x}>
              <circle cx={x} cy="82" r="8" fill="#222" />
              <circle cx={x} cy="82" r="3.6" fill="#bbb" />
              <circle cx={x - 1} cy="81" r="1.2" fill="#fff" />
            </g>
          ))}
        </>
      )}
      {forme === 'd20' && (
        <>
          {/* dé à 20 faces : hexagone et faces triangulaires */}
          <path d="M30 34 L55 48 L55 78 L30 92 L5 78 L5 48 Z" fill={fonce} {...trait} />
          <path d="M30 44 L48 74 L12 74 Z" fill={tete} />
          <path d="M30 34 L30 44 L12 74 L5 78 L5 48 Z" fill={clair} opacity=".85" />
          <path d="M30 34 L55 48 L55 78 L48 74 L30 44 Z" fill={couleur} />
          <path d="M12 74 L48 74 L30 92 Z" fill={tresFonce} opacity=".75" />
          <path d="M30 34 L30 44 M5 48 L30 44 L55 48 M12 74 L5 78 M48 74 L55 78 M12 74 L30 92 L48 74" stroke={tresFonce} strokeWidth="1" fill="none" />
          <text x="30" y="68" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff" style={{ fontFamily: 'inherit' }}>20</text>
        </>
      )}
      {forme === 'dragon' && (
        <>
          <Socle corps={corps} fonce={fonce} />
          {/* ailes */}
          <path d="M28 50 L4 24 L10 40 L2 44 L12 50 L6 58 L24 62 Z" fill={fonce} {...trait} />
          <path d="M32 50 L56 24 L50 40 L58 44 L48 50 L54 58 L36 62 Z" fill={fonce} {...trait} />
          {/* corps assis et cou */}
          <path d="M17 80 Q13 66 21 58 Q26 52 25 44 Q23 35 27 29 L21 21 L29 24 L31 15 L35 25 Q44 28 43 37 L39 40 Q34 44 35 52 Q43 61 43 72 L44 80 Z" fill={corps} {...trait} />
          {/* queue */}
          <path d="M42 76 Q53 78 54 68 L58 64 L52 63 Q50 72 42 71 Z" fill={corps} {...trait} />
          {/* ventre */}
          <path d="M26 58 Q22 68 24 79 L34 79 Q35 66 31 58 Z" fill={clair} opacity=".55" />
          <circle cx="33" cy="31" r="1.8" fill="#ffd23f" />
          <path d="M28 30 Q26 36 27 42" stroke="#fff" strokeOpacity=".4" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {forme === 'fusee' && (
        <>
          <path d="M23 78 L30 96 L37 78 Z" fill="#ff9a1f" />
          <path d="M26 78 L30 89 L34 78 Z" fill="#ffe27a" />
          <path d="M19 58 L8 74 L8 84 L19 76 Z" fill={fonce} {...trait} />
          <path d="M41 58 L52 74 L52 84 L41 76 Z" fill={fonce} {...trait} />
          <path d="M30 12 Q43 25 43 52 L43 78 L17 78 L17 52 Q17 25 30 12 Z" fill={corps} {...trait} />
          <path d="M30 12 Q37 18 40 27 L20 27 Q23 18 30 12 Z" fill={tresFonce} opacity=".6" />
          <circle cx="30" cy="45" r="7" fill="#d9eeff" stroke={tresFonce} strokeWidth="2" />
          <circle cx="28" cy="43" r="2" fill="#fff" />
          <path d="M30 76 L30 66" stroke={tresFonce} strokeWidth="2" opacity=".5" />
        </>
      )}
      {forme === 'couronne' && (
        <>
          <Socle corps={corps} fonce={fonce} />
          <path d="M9 76 L6 38 L19 55 L30 30 L41 55 L54 38 L51 76 Z" fill="#f2c230" stroke="#9c7400" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M9 66 L51 66 L51 77 L9 77 Z" fill={corps} {...trait} />
          <path d="M14 50 L19 55 L24 43" stroke="#fff" strokeOpacity=".5" strokeWidth="2" fill="none" />
          {[[6, 38], [30, 30], [54, 38]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.6" fill="#fff4c2" stroke="#9c7400" strokeWidth="1" />)}
          {[18, 30, 42].map((x) => <rect key={x} x={x - 2.6} y="68.8" width="5.2" height="5.2" transform={`rotate(45 ${x} 71.4)`} fill={x === 30 ? '#fff' : clair} />)}
        </>
      )}
    </svg>
  );
}
