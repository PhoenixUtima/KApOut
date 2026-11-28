// Mode jeu de plateau : le plateau, les pions, et (dans l'appli) les commandes du modérateur.
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { T } from '../i18n';
import { Plateau } from '../composants/Plateau';
import * as sons from '../lib/sons';
import type { PropsEcran } from './Ecran';

export function PlateauHote({ vue, socket, controles, son }: PropsEcran) {
  const pl = vue.plateau!;
  const actif = pl.pions.find((p) => p.id === pl.actif);
  const caseActive = actif ? pl.cases[actif.position] : null;
  const [roule, setRoule] = useState(false);
  const [faceAff, setFaceAff] = useState<number | null>(pl.de.valeur);

  useEffect(() => {
    const f = ({ valeur, faces }: { valeur: number; faces: number }) => {
      setRoule(true);
      if (son) sons.roulement(0.9);
      let n = 0;
      const t = setInterval(() => {
        setFaceAff(1 + Math.floor(Math.random() * faces));
        if (++n > 10) { clearInterval(t); setFaceAff(valeur); setRoule(false); if (son) sons.revelation(); }
      }, 85);
    };
    socket.on('hote:de', f);
    return () => { socket.off('hote:de', f); };
  }, [socket, son]);
  useEffect(() => { if (!roule) setFaceAff(pl.de.valeur); }, [pl.de.valeur]); // eslint-disable-line

  const deplacer = (pos: number) => { if (controles && actif) socket.emit('hote:plateauDeplacer', { pionId: actif.id, position: pos }); };
  const nb = pl.cases.length;
  const arrives = pl.pions.filter((p) => p.position === nb - 1);
  const classes = [...pl.pions].sort((a, b) => b.position - a.position || b.score - a.score);

  return (
    <div className="flex min-h-0 flex-1 gap-[2vmin] p-[2vmin]">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center">
        <div className="w-full" style={{ maxWidth: `calc((100vh - 8vmin) * ${pl.colonnes} / ${Math.ceil(nb / pl.colonnes)})` }}>
          <Plateau colonnes={pl.colonnes} cases={pl.cases} pions={pl.pions} actif={pl.actif}
            onCase={controles ? deplacer : undefined} onPion={controles ? (id) => socket.emit('hote:plateauActif', id) : undefined} />
        </div>
      </div>

      <div className="defile flex w-[34vmin] min-w-[260px] shrink-0 flex-col gap-[1.5vmin] overflow-auto pb-20">
        {actif && (
          <motion.div key={actif.id} initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="rounded-xl p-3 text-center shadow-lg" style={{ background: actif.couleur }}>
            <div className="text-sm font-bold opacity-90">{T.plateau.tour('').replace(/ : $/, '')}</div>
            <div className="truncate text-[3.4vmin] font-black texte-ombre">{actif.nom}</div>
            <div className="text-sm font-bold">{T.plateau.caseN(actif.position + 1)} / {nb}</div>
          </motion.div>
        )}

        {pl.de.actif && (
          <div className="flex items-center gap-3 rounded-xl bg-black/25 p-3">
            <motion.div animate={roule ? { rotate: [0, 90, 180, 270, 360] } : { rotate: 0 }} transition={{ repeat: roule ? Infinity : 0, duration: 0.4 }}
              className="flex h-[9vmin] w-[9vmin] items-center justify-center rounded-xl bg-white text-[5vmin] font-black text-[#46178f] shadow-[0_5px_0_rgba(0,0,0,.3)]">
              {faceAff ?? '?'}
            </motion.div>
            {controles && (
              <div className="flex flex-1 flex-col gap-2">
                <button className="btn btn-blanc !py-2 text-sm" onClick={() => socket.emit('hote:plateauDe')} disabled={roule}>🎲 {T.plateau.lancerDe}</button>
                {pl.de.valeur && actif && !roule && (
                  <button className="btn btn-vert !py-2 text-sm" onClick={() => deplacer(actif.position + pl.de.valeur!)}>{T.plateau.avancer(pl.de.valeur)}</button>
                )}
              </div>
            )}
          </div>
        )}

        {controles && actif && (
          <div className="flex flex-col gap-2 rounded-xl bg-black/25 p-3">
            <div className="flex gap-2">
              <button className="btn btn-noir flex-1 !py-2" title={T.plateau.reculer} onClick={() => deplacer(actif.position - 1)}>−1</button>
              <button className="btn btn-noir flex-1 !py-2" title={T.plateau.avancer1} onClick={() => deplacer(actif.position + 1)}>+1</button>
            </div>
            {caseActive && (caseActive.type === 'bonus' || caseActive.type === 'malus') && caseActive.effet ? (
              <button className="btn btn-blanc !py-2 text-sm" onClick={() => deplacer(actif.position + caseActive.effet!)}>
                {caseActive.type === 'bonus' ? T.plateau.bonus(caseActive.effet) : T.plateau.malus(caseActive.effet)} · {T.plateau.appliquer}
              </button>
            ) : null}
            <button className="btn btn-blanc py-3 text-base" onClick={() => socket.emit('hote:plateauQuestion', {})}>❓ {caseActive?.aQuestion ? T.plateau.poserQuestion : T.plateau.questionHasard}</button>
            <button className="btn btn-violet !py-2 text-sm" onClick={() => socket.emit('hote:plateauTourSuivant')}>{T.plateau.tourSuivant} ➜</button>
            <p className="text-xs font-bold opacity-75">{T.plateau.deplacerAide}. {T.plateau.choisirPion}.</p>
          </div>
        )}

        <AnimatePresence>
          {arrives.map((p) => (
            <motion.div key={p.id} initial={{ scale: 0 }} animate={{ scale: 1 }} className="rounded-xl bg-[#ffcc1f] p-2 text-center font-black text-[#46178f]">🏆 {p.nom} {T.plateau.arrive}</motion.div>
          ))}
        </AnimatePresence>

        <div className="rounded-xl bg-black/25 p-3">
          <div className="mb-2 text-sm font-black opacity-80">{T.ecran.classement}</div>
          {classes.slice(0, 12).map((p, i) => (
            <motion.button layout key={p.id} disabled={!controles} onClick={() => socket.emit('hote:plateauActif', p.id)}
              className={'mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left font-bold ' + (p.id === pl.actif ? 'bg-white/25' : 'hover:bg-white/10') + (controles ? '' : ' !cursor-default')}>
              <span className="w-5 text-sm opacity-80">{i + 1}</span>
              <span className="h-4 w-4 shrink-0 rounded-full border-2 border-white" style={{ background: p.couleur }} />
              <span className="flex-1 truncate">{p.nom}{p.membres != null ? ` (${p.membres})` : ''}</span>
              <span className="text-xs opacity-80">{T.plateau.caseN(p.position + 1)}</span>
              <span className="w-12 text-right text-sm tabular-nums">{p.score}</span>
            </motion.button>
          ))}
          {!pl.pions.length && <p className="text-sm opacity-70">{T.ecran.personne}</p>}
        </div>
        <p className="text-center text-xs font-bold opacity-60">{pl.quiRepond === 'tous' ? T.plateau.tousRepondent : T.plateau.actifRepond}</p>
      </div>
    </div>
  );
}
