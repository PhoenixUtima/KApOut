// KApOut — blind test sur l'écran animateur : écoute (égaliseur, vidéo cachée), file du buzzer, révélation.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { aDeviner, miniatureYoutube, type EtatBlindTestHote, type LigneBuzz } from '@kapout/shared';
import { T } from '../i18n';
import { urlMedia } from '../lib/api';
import * as sons from '../lib/sons';
import { LecteurExtrait } from '../composants/LecteurExtrait';
import { Icone } from '../composants/Icone';
import { BandeauQuestion, BlocsReponses } from './Question';
import { CompteARebours, type PropsEcran } from './Ecran';
import { BandeauResultatPlateau } from './ResultatPlateau';

const VIDE: EtatBlindTestHote = { lecture: 0, file: [], refuses: [], gagnant: null, main: false, restant: null, pauseAudio: true };

/** phase réponses : l'extrait joue, les joueurs répondent sur leur téléphone (ou buzzent) */
export function ReponsesBlindTest({ vue, socket, son, controles }: PropsEcran) {
  const q = vue.question!;
  const b = q.blindtest!;
  const bt = vue.blindtest || VIDE;
  const buzzer = b.mode === 'buzzer';
  const joue = !vue.pause && !(buzzer && bt.main && bt.pauseAudio);

  // bruit de buzzer à chaque nouveau buzz
  const nbBuzz = bt.file.length + bt.refuses.length;
  const avant = useRef(nbBuzz);
  useEffect(() => {
    if (son && nbBuzz > avant.current) sons.buzz();
    avant.current = nbBuzz;
  }, [nbBuzz, son]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BandeauQuestion q={q} petit />
      <div className="flex min-h-0 flex-1 items-center gap-[2vmin] px-[3vmin] py-[2vmin]">
        <div className="flex w-[18vmin] shrink-0 justify-center">
          <CompteARebours fin={vue.finPhase} duree={vue.dureePhase} pause={vue.pause || bt.main} restantPause={bt.main ? bt.restant : vue.restantPause} />
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center self-stretch">
          <LecteurExtrait source={b.source} debut={b.debut} duree={b.duree} lecture={bt.lecture} joue={joue} son={son} cle={`${vue.pin}:${q.index}`}
            className="aspect-video h-full max-h-full max-w-full" />
        </div>
        {buzzer ? <FileBuzzer bt={bt} socket={socket} controles={controles} deviner={b.deviner} />
          : (
            <div className="flex w-[18vmin] shrink-0 flex-col items-center">
              <motion.div key={vue.nbReponses} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="text-[7vmin] font-black leading-none texte-ombre">{vue.nbReponses}</motion.div>
              <div className="text-[2.4vmin] font-black">{T.ecran.reponses(vue.nbReponses).replace(/^\d+ /, '')}</div>
            </div>
          )}
      </div>
      {b.mode === 'qcm' ? <BlocsReponses q={q} /> : (
        <p className="mx-auto mb-[2vmin] rounded-xl bg-black/25 px-6 py-3 text-center text-[3vmin] font-black">
          <Icone nom={buzzer ? 'eclair' : 'clavier'} className="mr-2 align-[-0.15em]" />{buzzer ? T.blindtest.buzzezTel : T.blindtest.tapezTel}
        </p>
      )}
    </div>
  );
}

/** file des buzz : le premier a la main ; boutons Valider / Refuser dans la fenêtre de l'animateur */
function FileBuzzer({ bt, socket, controles, deviner }: { bt: EtatBlindTestHote; socket: PropsEcran['socket']; controles: boolean; deviner: 'titre' | 'artiste' | 'les2' }) {
  const [voir, setVoir] = useState(false);
  const valider = (titre: boolean, artiste: boolean) => socket.emit('hote:buzzValider', { titre, artiste });
  const dv = aDeviner(deviner);
  return (
    <div className="panneau-sombre flex max-h-full w-[34vmin] shrink-0 flex-col gap-[1vmin] self-stretch overflow-hidden p-[1.6vmin]">
      <div className="text-[2.2vmin] font-black uppercase tracking-wide opacity-80"><Icone nom="eclair" className="mr-1 align-[-0.1em]" />{T.blindtest.fileBuzz}</div>
      <div className="defile flex min-h-0 flex-1 flex-col gap-[0.8vmin] overflow-y-auto">
        {!bt.file.length && <p className="text-[2.2vmin] font-bold opacity-70">{T.blindtest.personne}</p>}
        <AnimatePresence initial={false}>
          {bt.file.map((l, i) => <Ligne key={l.id} l={l} premier={i === 0} />)}
        </AnimatePresence>
        {bt.refuses.length > 0 && (
          <>
            <div className="mt-[0.6vmin] text-[1.8vmin] font-black uppercase opacity-60">{T.blindtest.refuses}</div>
            {bt.refuses.map((l, i) => <div key={l.id + ':' + i} className="flex justify-between text-[2vmin] font-bold line-through opacity-50"><span className="truncate">{l.pseudo}</span><span>{T.blindtest.delai(l.delaiMs)}</span></div>)}
          </>
        )}
      </div>
      {controles && (
        <div className="flex shrink-0 flex-col gap-[0.8vmin]">
          {bt.main && (
            dv.titre && dv.artiste ? (
              <>
                <button className="btn btn-vert !py-1.5 text-sm" onClick={() => valider(true, true)}><Icone nom="coche" /> {T.blindtest.validerTout}</button>
                <div className="flex gap-[0.8vmin]">
                  <button className="btn btn-vert flex-1 !px-2 !py-1.5 text-xs" onClick={() => valider(true, false)}>{T.blindtest.validerTitre}</button>
                  <button className="btn btn-vert flex-1 !px-2 !py-1.5 text-xs" onClick={() => valider(false, true)}>{T.blindtest.validerArtiste}</button>
                </div>
              </>
            ) : <button className="btn btn-vert !py-1.5 text-sm" onClick={() => valider(true, true)}><Icone nom="coche" /> {T.blindtest.valider}</button>
          )}
          {bt.main && <button className="btn btn-rouge !py-1.5 text-sm" onClick={() => socket.emit('hote:buzzRefuser')}><Icone nom="croix" /> {T.blindtest.refuser}</button>}
          {bt.attendu && (
            <button className="btn btn-noir !py-1 text-xs" onClick={() => setVoir(!voir)}>{voir ? T.blindtest.cacherReponse : T.blindtest.voirReponse}</button>
          )}
          {voir && bt.attendu && (
            <p className="bg-white/90 px-2 py-1 text-center text-[1.9vmin] font-black text-k-violet">
              {[dv.titre && bt.attendu.titre, dv.artiste && bt.attendu.artiste].filter(Boolean).join(' — ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Ligne({ l, premier }: { l: LigneBuzz; premier: boolean }) {
  return (
    <motion.div layout initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }}
      className={'flex items-center gap-[1vmin] px-[1.2vmin] py-[0.8vmin] font-black ' + (premier ? 'bg-[#ffcc1f] text-[2.6vmin] text-k-violet ombre-relief' : 'bg-black/30 text-[2.1vmin]')}>
      <span className="w-[3.4vmin] shrink-0 text-center">{l.rang}</span>
      <span className="flex-1 truncate">{l.pseudo}</span>
      {premier && <span className="shrink-0 text-[1.6vmin] uppercase">{T.blindtest.aLaMain}</span>}
      <span className="shrink-0 text-[1.7vmin] opacity-80">{T.blindtest.delai(l.delaiMs)}</span>
    </motion.div>
  );
}

/** phase résultats : la vidéo apparaît (ou la pochette) et la musique continue de là où elle s'était arrêtée ; titre et artiste */
export function RevelationBlindTest({ vue, son }: PropsEcran) {
  const q = vue.question!;
  const b = q.blindtest!;
  const c = vue.correction?.blindtest;
  const s = vue.stats;
  const bt = vue.blindtest || VIDE;
  const image = c?.pochette ? urlMedia(c.pochette) : b.source.type === 'youtube' ? miniatureYoutube(b.source.id) : null;
  const dv = aDeviner(b.deviner);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BandeauResultatPlateau vue={vue} />
      <div className="flex min-h-0 flex-1 items-center justify-center gap-[4vmin] px-[4vmin] py-[3vmin]">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex h-full min-w-0 max-w-[60%] flex-[1.4] items-center justify-center">
          <LecteurExtrait source={b.source} debut={b.debut} duree={b.duree} lecture={bt.lecture} joue={!vue.pause} son={son} video image={image} cle={`${vue.pin}:${q.index}`} reprendre
            className="aspect-video max-h-full w-full shadow-[8px_8px_0_rgba(0,0,0,.35)]" />
        </motion.div>
        <div className="flex min-w-0 flex-1 flex-col gap-[2vmin]">
          <motion.div initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.25 }} className="flex items-center gap-[2vmin] bg-white px-[3vmin] py-[2.4vmin] text-[#2a1650] shadow-[6px_6px_0_rgba(0,0,0,.3)]">
            {c?.pochette && b.source.type === 'youtube' && <img src={urlMedia(c.pochette)} alt="" className="h-[12vmin] w-[12vmin] shrink-0 object-cover" />}
            <div className="min-w-0">
              <div className={'font-black leading-tight ' + (dv.titre ? 'text-[5vmin]' : 'text-[3.4vmin] opacity-70')}>{c?.titre}</div>
              <div className={'font-black leading-tight ' + (dv.artiste ? 'text-[4vmin] text-k-violet' : 'text-[3vmin] opacity-70')}>{c?.artiste}</div>
            </div>
          </motion.div>
          {b.mode === 'buzzer' && (
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.5, type: 'spring' }}
              className={'w-fit px-[3vmin] py-[1.4vmin] text-[3.2vmin] font-black ombre-relief ' + (bt.gagnant ? 'bg-[#66bf39]' : 'bg-black/35')}>
              {bt.gagnant ? <>{T.blindtest.trouvePar(bt.gagnant.pseudo)} <span className="opacity-90">+{bt.gagnant.points}</span>
                {dv.titre && dv.artiste && <span className="ml-2 text-[2.2vmin] opacity-90">({[bt.gagnant.titre && T.blindtest.detail.titre, bt.gagnant.artiste && T.blindtest.detail.artiste].filter(Boolean).join(' + ')})</span>}</>
                : T.blindtest.personneTrouve}
            </motion.div>
          )}
          {b.mode === 'libre' && s && (
            <>
              <p className="text-[2.8vmin] font-black">{T.ecran.ontTrouve(s.nbCorrectes, s.nbReponses)}</p>
              <div className="flex flex-wrap gap-[1vmin]">
                {(s.textes || []).slice(0, 12).map((t, i) => (
                  <motion.span key={t.texte + i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4 + i * 0.04 }}
                    className={'px-3 py-1 text-[2.4vmin] font-black shadow ' + (t.correcte ? 'bg-[#66bf39]' : 'bg-black/30')}>
                    {t.texte} <span className="opacity-80">×{t.n}</span>
                  </motion.span>
                ))}
                {!s.textes?.length && <span className="text-[2.6vmin] font-bold opacity-80">{T.ecran.aucuneReponse}</span>}
              </div>
            </>
          )}
        </div>
      </div>
      {b.mode === 'qcm' && <BlocsReponses q={q} bonnes={vue.correction?.bonnes} repartition={s?.repartition} />}
    </div>
  );
}
