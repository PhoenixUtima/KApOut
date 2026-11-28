// Cinématique d'ouverture (~4 s). Échap, Espace ou clic pour passer.
import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { intro as sonIntro } from '../lib/sons';
import { T } from '../i18n';

const LETTRES = ['K', 'A', 'p', 'O', 'u', 't'];
const COULEURS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c'];

export function Intro({ onFin }: { onFin: () => void }) {
  useEffect(() => {
    sonIntro();
    const t = setTimeout(onFin, 4300);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') onFin(); };
    window.addEventListener('keydown', k);
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); };
  }, [onFin]);

  return (
    <div className="fond-jeu relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden" onClick={onFin}>
      {/* formes qui traversent l'écran */}
      {COULEURS.map((c, i) => (
        <motion.div key={i} className="absolute h-[30vmin] w-[30vmin] opacity-80"
          style={{ background: c, borderRadius: i === 2 ? '50%' : '12%', clipPath: i === 0 ? 'polygon(50% 0, 100% 100%, 0 100%)' : i === 1 ? 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' : undefined }}
          initial={{ x: (i % 2 ? 1 : -1) * 900, y: (i < 2 ? -1 : 1) * 400, rotate: 0, scale: 0.5 }}
          animate={{ x: 0, y: 0, rotate: 360, scale: [0.5, 1, 0] }} transition={{ duration: 1.3, delay: i * 0.08, ease: 'easeInOut' }} />
      ))}
      {/* éclat */}
      <motion.svg viewBox="0 0 256 256" className="absolute h-[90vmin] w-[90vmin]" initial={{ scale: 0, rotate: -40 }} animate={{ scale: [0, 1.15, 1], rotate: 0 }} transition={{ delay: 1.2, duration: 0.7 }}>
        <path d="M128 10 L150 80 L210 40 L185 105 L250 128 L185 151 L210 216 L150 176 L128 246 L106 176 L46 216 L71 151 L6 128 L71 105 L46 40 L106 80 Z" fill="#ffcc1f" opacity=".95" />
        <path d="M128 40 L145 92 L190 64 L170 112 L222 128 L170 144 L190 192 L145 164 L128 216 L111 164 L66 192 L86 144 L34 128 L86 112 L66 64 L111 92 Z" fill="#ff8a1f" />
      </motion.svg>
      <div className="relative flex text-[18vmin] font-black leading-none" style={{ WebkitTextStroke: '1.2vmin #2a0a5c', paintOrder: 'stroke' } as any}>
        {LETTRES.map((l, i) => (
          <motion.span key={i} initial={{ y: -300, opacity: 0, rotate: -30 }} animate={{ y: 0, opacity: 1, rotate: 0 }}
            transition={{ delay: 1.35 + i * 0.07, type: 'spring', stiffness: 420, damping: 14 }} style={{ color: l === 'A' || l === 'O' ? '#ffcc1f' : '#fff' }}>{l}</motion.span>
        ))}
      </div>
      <motion.p className="relative mt-[3vmin] text-[4vmin] font-black texte-ombre" initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 2.2, type: 'spring' }}>
        {T.appli.slogan}
      </motion.p>
      <p className="absolute bottom-6 right-8 text-sm font-bold opacity-60">{T.intro.passer}</p>
    </div>
  );
}
