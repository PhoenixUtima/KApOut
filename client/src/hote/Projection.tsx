// Fenêtre « Écran projeté » : suit la partie en cours, sans contrôles. À glisser sur le vidéoprojecteur.
import { useEffect, useRef, useState } from 'react';
import type { VueHote } from '@kapout/shared';
import { socketHote } from '../lib/socket';
import { synchroniser } from '../lib/horloge';
import { Ecran } from './Ecran';
import { Logo } from '../composants/Logo';
import { BoutonPleinEcran } from '../composants/PleinEcran';
import { basculerPleinEcran } from '../lib/appli';
import { T } from '../i18n';

export default function Projection() {
  const socket = socketHote();
  const [vue, setVue] = useState<VueHote | null>(null);
  const aVue = useRef(false);
  aVue.current = !!vue;
  useEffect(() => {
    const suivre = () => socket.emit('hote:suivre', null, () => {});
    const surEtat = (v: VueHote) => { synchroniser(v.maintenant); setVue(v); };
    const fermee = () => { setVue(null); setTimeout(suivre, 1500); };
    socket.on('connect', suivre);
    socket.on('hote:etat', surEtat);
    socket.on('partie:fermee', fermee);
    if (socket.connected) suivre();
    // pas encore de partie : on réessaie régulièrement
    const t = setInterval(() => { if (!aVue.current && socket.connected) suivre(); }, 3000);
    return () => { socket.off('connect', suivre); socket.off('hote:etat', surEtat); socket.off('partie:fermee', fermee); clearInterval(t); };
  }, [socket]);

  return (
    <div className="group relative h-full" onDoubleClick={() => basculerPleinEcran()}>
      {vue ? <Ecran vue={vue} socket={socket} controles={false} son /> : (
        <div className="fond-jeu flex h-full flex-col items-center justify-center gap-6">
          <Logo taille={120} />
          <p className="animate-pulse text-xl font-bold opacity-80">{T.ecran.attentePartie}</p>
        </div>
      )}
      <div className="absolute right-3 top-3 z-50 opacity-0 transition-opacity group-hover:opacity-100"><BoutonPleinEcran /></div>
    </div>
  );
}
