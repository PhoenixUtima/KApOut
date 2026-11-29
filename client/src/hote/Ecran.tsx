// KApOut — écran animateur (fenêtre de l'appli avec contrôles, ou écran projeté sans contrôles)
import { BandeauModePlateau } from './ResultatPlateau';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { VueHote } from '@kapout/shared';
import type { SocketK } from '../lib/socket';
import { useRestant } from '../lib/horloge';
import * as sons from '../lib/sons';
import { T } from '../i18n';
import { Lobby } from './Lobby';
import { Annonce, Reponses } from './Question';
import { Resultats } from './Resultats';
import { Classement } from './Classement';
import { Podium } from './Podium';
import { PlateauHote } from './PlateauHote';
import { Controles } from './Controles';
import { Icone } from '../composants/Icone';

export interface PropsEcran {
  vue: VueHote;
  socket: SocketK;
  controles: boolean;      // fenêtre de l'appli : boutons de l'animateur
  son: boolean;            // cette fenêtre joue le son (l'écran projeté s'il est ouvert)
  projectionOuverte?: boolean;
  onAccueil?: () => void;
  onRapport?: (fichier: string) => void;
  onRejouer?: () => void;
}

export function Ecran(p: PropsEcran) {
  const { vue } = p;
  useSonsPartie(vue, p.son, p.socket);
  const cle = vue.phase === 'reponses' || vue.phase === 'video' ? 'q' + (vue.question?.index ?? 0) : vue.phase + (vue.question?.index ?? '');
  return (
    <div className="fond-jeu relative flex h-full w-full flex-col overflow-hidden pas-de-selection">
      <BandeauModePlateau vue={vue} />
      <AnimatePresence mode="wait">
        <motion.div key={cle} className="flex min-h-0 flex-1 flex-col"
          initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.28 }}>
          <Phase {...p} />
        </motion.div>
      </AnimatePresence>
      <BarreAuto vue={vue} />
      {vue.pause && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-30 flex items-center justify-center bg-black/60">
          <span className="rounded-2xl bg-white px-10 py-6 text-[6vmin] font-black text-k-violet shadow-2xl"><Icone nom="pause" className="mr-3 align-[-0.1em]" />{T.ecran.pause}</span>
        </motion.div>
      )}
      {p.controles && <Controles {...p} />}
    </div>
  );
}

/** compte à rebours de l'enchaînement automatique (résultats / classement), visible aussi sur l'écran projeté */
function BarreAuto({ vue }: { vue: VueHote }) {
  const actif = (vue.phase === 'resultats' || vue.phase === 'classement') && !vue.pause && vue.finPhase && vue.dureePhase;
  const restant = useRestant(actif ? vue.finPhase : null);
  if (!actif || restant == null) return null;
  return (
    <div className="pointer-events-none h-[0.8vmin] min-h-1 w-full shrink-0 bg-black/25">
      <div className="h-full bg-white/80 transition-[width] duration-100 ease-linear" style={{ width: `${(restant / vue.dureePhase!) * 100}%` }} />
    </div>
  );
}

function Phase(p: PropsEcran) {
  const { vue } = p;
  switch (vue.phase) {
    case 'lobby': return <Lobby {...p} />;
    case 'plateau': return <PlateauHote {...p} />;
    case 'annonce': return <Annonce {...p} />;
    case 'video': case 'reponses': return <Reponses {...p} />;
    case 'resultats': return <Resultats {...p} />;
    case 'classement': return <Classement {...p} />;
    case 'podium': case 'fin': return <Podium {...p} />;
    default: return null;
  }
}

/** Musique et effets selon la phase (uniquement dans la fenêtre qui a le son) */
function useSonsPartie(vue: VueHote, actif: boolean, socket: SocketK) {
  const avant = useRef<string>('');
  const restant = useRestant(vue.phase === 'reponses' ? vue.finPhase : null);
  const dernierTic = useRef<number>(-1);

  useEffect(() => {
    if (!actif) { sons.musique(''); return; }
    const m = vue.options.musique, l = vue.options.playlist || 'melange';
    if (vue.phase === 'lobby') sons.musique(m ? 'lobby' : '', l);
    else if (vue.phase === 'plateau') sons.musique(m ? 'plateau' : '', l);
    else if (vue.phase === 'reponses') sons.musique(m && !vue.pause && vue.question?.type !== 'blindtest' ? 'question' : '', l, vue.question?.musique);
    else if (vue.phase === 'classement') sons.musique(m ? 'lobby' : '', l);
    else if (vue.phase === 'podium' || vue.phase === 'fin') sons.musique(m ? 'podium' : '', l);
    else sons.musique('', l);
  }, [actif, vue.phase, vue.options.musique, vue.options.playlist, vue.pause, vue.question?.musique, vue.question?.type]);

  useEffect(() => () => sons.musique(''), []);
  // bruitage de la question (trouvé par l'IA) : une fois, quand la question apparaît
  const sonJoue = useRef('');
  useEffect(() => {
    const q = vue.question;
    if (!actif || !q?.son || (vue.phase !== 'annonce' && vue.phase !== 'reponses')) return;
    const cle = `${vue.question?.index}:${q.son}`;
    if (sonJoue.current === cle) return;
    sonJoue.current = cle;
    sons.bruitage(q.son);
  }, [actif, vue.phase, vue.question?.son, vue.question?.index]);

  useEffect(() => {
    if (!actif) return;
    const cle = vue.phase + ':' + (vue.question?.index ?? '');
    if (cle === avant.current) return;
    const ancienne = avant.current.split(':')[0];
    avant.current = cle;
    if (vue.phase === 'resultats' && ancienne === 'reponses') sons.gong();
    if (vue.phase === 'annonce' || vue.phase === 'classement') sons.swoosh();
  }, [actif, vue.phase, vue.question?.index]);

  // tic-tac des 5 dernières secondes
  useEffect(() => {
    if (!actif || restant == null || vue.pause) return;
    const s = Math.ceil(restant / 1000);
    if (s <= 5 && s >= 1 && s !== dernierTic.current) { dernierTic.current = s; sons.tic(s <= 3); }
    if (s > 5) dernierTic.current = -1;
  }, [actif, restant, vue.pause]);

  useEffect(() => {
    if (!actif) return;
    const f = () => sons.pop();
    socket.on('hote:joueurArrive', f);
    return () => { socket.off('hote:joueurArrive', f); };
  }, [actif, socket]);
}

/** Compte à rebours rond (style télé) */
export function CompteARebours({ fin, duree, pause, restantPause, taille = '14vmin' }: { fin: number | null; duree: number | null; pause?: boolean; restantPause?: number | null; taille?: string }) {
  const r = useRestant(fin);
  const ms = pause ? restantPause ?? 0 : r ?? 0;
  const s = Math.ceil(ms / 1000);
  const frac = duree ? ms / duree : 0;
  const urgent = s <= 5;
  return (
    <motion.div animate={urgent && !pause ? { scale: [1, 1.08, 1] } : { scale: 1 }} transition={{ repeat: urgent ? Infinity : 0, duration: 1 }}
      className="relative flex items-center justify-center rounded-full font-black" style={{ width: taille, height: taille, fontSize: `calc(${taille} * 0.42)` }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="46" fill={urgent ? '#e21b3c' : '#46178f'} stroke="rgba(255,255,255,.25)" strokeWidth="8" />
        <circle cx="50" cy="50" r="46" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={`${Math.max(0, frac) * 289} 289`} style={{ transition: 'stroke-dasharray .1s linear' }} />
      </svg>
      <span className="relative texte-ombre">{s}</span>
    </motion.div>
  );
}

export function useDebutPhase() {
  const [t] = useState(() => Date.now());
  return t;
}
