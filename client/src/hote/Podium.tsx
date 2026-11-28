import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import type { LigneClassement } from '@kapout/shared';
import * as sons from '../lib/sons';
import { T } from '../i18n';
import { Logo } from '../composants/Logo';
import type { PropsEcran } from './Ecran';
import { Icone } from '../composants/Icone';

// Révélation : 3e, puis 2e, puis 1er (roulement de tambour), confettis et fanfare.
export function Podium({ vue, son, controles, onAccueil, onRapport, onRejouer }: PropsEcran) {
  const cl = vue.equipes && vue.classementEquipes?.length ? vue.classementEquipes : vue.classement || [];
  const [etape, setEtape] = useState(vue.phase === 'fin' ? 4 : 0);
  useEffect(() => {
    if (vue.phase === 'fin') return () => confetti.reset();
    const ts = [
      setTimeout(() => { setEtape(1); if (son) sons.revelation(); }, 1200),
      setTimeout(() => { setEtape(2); if (son) sons.revelation(); }, 2800),
      setTimeout(() => { if (son) sons.roulement(2.2); }, 3800),
      setTimeout(() => {
        setEtape(3);
        if (son) sons.fanfare();
        const tir = (x: number) => confetti({ particleCount: 140, spread: 80, origin: { x, y: 0.7 }, colors: ['#e21b3c', '#1368ce', '#d89e00', '#26890c', '#ffffff', '#ffcc1f'] });
        tir(0.2); tir(0.8); setTimeout(() => tir(0.5), 400); setTimeout(() => { tir(0.3); tir(0.7); }, 1200);
      }, 6000),
      setTimeout(() => setEtape(4), 8000)
    ];
    return () => { ts.forEach(clearTimeout); confetti.reset(); };
  }, []); // eslint-disable-line

  const marche = (rang: 1 | 2 | 3, l?: LigneClassement) => {
    const visible = (rang === 3 && etape >= 1) || (rang === 2 && etape >= 2) || (rang === 1 && etape >= 3);
    const h = rang === 1 ? '46vh' : rang === 2 ? '34vh' : '25vh';
    const couleur = rang === 1 ? '#d89e00' : rang === 2 ? '#9aa4b1' : '#b5651d';
    return (
      <div className="flex w-[26vmin] flex-col items-center justify-end">
        {l && visible && (
          <motion.div initial={{ y: 30, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} className="mb-[1.5vmin] text-center">
            {rang === 1 && <motion.div animate={{ rotate: [-8, 8, -8] }} transition={{ repeat: Infinity, duration: 1.6 }} className="text-[8vmin] leading-none text-[#ffcc1f] drop-shadow-[0_3px_0_rgba(0,0,0,.35)]"><Icone nom="couronne" taille="1em" epaisseur={2.6} /></motion.div>}
            <div className="max-w-[26vmin] truncate rounded-lg bg-white px-4 py-2 text-[3.4vmin] font-black text-[#333] shadow-[0_5px_0_rgba(0,0,0,.25)]">{l.nom}</div>
            <div className="mt-1 text-[2.8vmin] font-black texte-ombre">{l.score} {T.commun.pts}</div>
          </motion.div>
        )}
        <motion.div className="flex w-full items-start justify-center rounded-t-lg pt-[2vmin] text-[8vmin] font-black texte-ombre"
          style={{ background: couleur, boxShadow: 'inset 0 -8px 0 rgba(0,0,0,.25)' }}
          initial={{ height: 0 }} animate={{ height: visible || etape >= rang ? h : '6vh' }} transition={{ type: 'spring', stiffness: 90, damping: 15 }}>
          {rang}
        </motion.div>
      </div>
    );
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-center gap-4 pt-[3vmin]">
        <Logo taille={Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.06)} />
        <span className="max-w-[60vw] truncate text-[3.4vmin] font-black opacity-90">{vue.titre}</span>
      </div>
      <div className="flex min-h-0 flex-1 items-end justify-center gap-[2vmin] px-[4vmin]">
        {marche(2, cl.find((l) => l.rang === 2) || cl[1])}
        {marche(1, cl[0])}
        {marche(3, cl.find((l) => l.rang === 3) || cl[2])}
      </div>
      {controles && etape >= 4 && (
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="absolute bottom-[3vmin] left-0 right-0 flex flex-wrap justify-center gap-3">
          {vue.rapport && <button className="btn btn-blanc" onClick={() => onRapport?.(vue.rapport!)}><Icone nom="stats" /> {T.ecran.voirRapport}</button>}
          <button className="btn btn-blanc" onClick={onRejouer}><Icone nom="rejouer" /> {T.ecran.nouvellePartie}</button>
          <button className="btn btn-violet" onClick={onAccueil}>{T.ecran.accueil}</button>
        </motion.div>
      )}
      {vue.rapport && etape >= 4 && <div className="absolute left-4 top-4 rounded bg-black/30 px-3 py-1 text-sm font-bold">✓ {T.ecran.rapportEnregistre}</div>}
    </div>
  );
}
