import { useEffect, useState } from 'react';
import { motion, animate } from 'framer-motion';
import type { LigneClassement } from '@kapout/shared';
import { T } from '../i18n';
import type { PropsEcran } from './Ecran';
import { Icone } from '../composants/Icone';

export function Classement({ vue }: PropsEcran) {
  const lignes = vue.classement || [];
  // d'abord l'ancien ordre, puis remontée des places
  const [phase, setPhase] = useState<'avant' | 'apres'>('avant');
  useEffect(() => { const t = setTimeout(() => setPhase('apres'), 1100); return () => clearTimeout(t); }, []);
  const avant = [...lignes].sort((a, b) => (a.ancienRang ?? 999) - (b.ancienRang ?? 999));
  const affichees = phase === 'avant' ? avant : lignes;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center px-[4vmin] py-[3vmin]">
      <motion.h1 initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-[3vmin] rounded-xl bg-white px-10 py-3 text-[5vmin] font-black text-[#333] shadow-[0_6px_0_rgba(0,0,0,.2)]">
        {T.ecran.classement}
      </motion.h1>
      <div className="flex w-full max-w-[110vmin] flex-col gap-[1.5vmin]">
        {affichees.map((l, i) => <Ligne key={l.id} l={l} rang={phase === 'avant' ? l.ancienRang ?? i + 1 : l.rang} premier={i === 0 && phase === 'apres'} animerScore={phase === 'apres'} />)}
      </div>
    </div>
  );
}

function Ligne({ l, rang, premier, animerScore }: { l: LigneClassement; rang: number; premier: boolean; animerScore: boolean }) {
  const [score, setScore] = useState(l.score - (l.gain || 0));
  useEffect(() => {
    if (!animerScore) return;
    const c = animate(l.score - (l.gain || 0), l.score, { duration: 1, ease: 'easeOut', onUpdate: (v) => setScore(Math.round(v)) });
    return () => c.stop();
  }, [animerScore, l.score, l.gain]);
  const monte = l.ancienRang != null && l.rang < l.ancienRang;
  return (
    <motion.div layout transition={{ type: 'spring', stiffness: 220, damping: 24 }}
      className={'flex items-center gap-[2vmin] rounded-lg px-[3vmin] py-[1.6vmin] text-[3.6vmin] font-black shadow-[0_5px_0_rgba(0,0,0,.25)] ' + (premier ? 'bg-white text-[#333]' : 'bg-[#2c0e5c]/80')}>
      <span className="w-[6vmin] text-center">{rang}</span>
      <span className="flex-1 truncate">{l.nom}</span>
      {animerScore && monte && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-[2.8vmin] text-[#66bf39]">▲</motion.span>}
      {(l.serie || 0) >= 2 && <span className="text-[2.6vmin]" title={T.joueur.serie(l.serie!)}><Icone nom="flamme" />{l.serie}</span>}
      <span className="tabular-nums">{score}</span>
    </motion.div>
  );
}
