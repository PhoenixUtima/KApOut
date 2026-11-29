// KApOut — espace modérateur (dans la fenêtre de l'appli) : quiz, éditeur, partie, rapports, paramètres.
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { VueHote } from '@kapout/shared';
import { socketHote } from '../lib/socket';
import { synchroniser } from '../lib/horloge';
import { appli } from '../lib/appli';
import { api } from '../lib/api';
import { reglerVolume, debloquerSon } from '../lib/sons';
import { T, erreur as texteErreur } from '../i18n';
import { Logo } from '../composants/Logo';
import { BoutonPleinEcran } from '../composants/PleinEcran';
import { Ecran } from '../hote/Ecran';
import { Intro } from './Intro';
import { TableauBord } from './TableauBord';
import { Editeur } from './Editeur';
import { Rapports } from './Rapports';
import { Parametres } from './Parametres';
import { Icone } from '../composants/Icone';
import { BandeauMaj } from '../composants/MiseAJour';

export type Page = { nom: 'accueil' } | { nom: 'editeur'; id: string } | { nom: 'rapports'; fichier?: string } | { nom: 'parametres' } | { nom: 'jeu' };

export interface Notif { texte: string; type?: 'ok' | 'erreur' }

export default function Modo() {
  const socket = socketHote();
  const [intro, setIntro] = useState(() => new URLSearchParams(location.search).get('intro') === '1' && !sessionStorage.getItem('kapout.introVue'));
  const [page, setPage] = useState<Page>({ nom: 'accueil' });
  const [partie, setPartie] = useState<VueHote | null>(null);
  const [projection, setProjection] = useState(false);
  const [notif, setNotif] = useState<Notif | null>(null);

  const notifier = useCallback((texte: string, type: Notif['type'] = 'ok') => {
    setNotif({ texte, type });
    setTimeout(() => setNotif((n) => (n?.texte === texte ? null : n)), 3500);
  }, []);

  useEffect(() => {
    document.body.addEventListener('pointerdown', debloquerSon, { once: true });
    api('/params').then((p) => reglerVolume(p.volume ?? 0.8)).catch(() => {});
    const surEtat = (v: VueHote) => { synchroniser(v.maintenant); setPartie(v); };
    const fermee = () => setPartie(null);
    // fenêtre rechargée : on retrouve la partie en cours s'il y en a une
    const reprendre = () => socket.emit('hote:suivre', null, () => {});
    socket.on('hote:etat', surEtat);
    socket.on('partie:fermee', fermee);
    socket.on('connect', reprendre);
    if (socket.connected) reprendre();
    const a = appli();
    if (a) { a.projection.etat().then(setProjection); a.projection.surEtat(setProjection); }
    return () => { socket.off('hote:etat', surEtat); socket.off('partie:fermee', fermee); socket.off('connect', reprendre); };
  }, [socket]);

  const jouer = useCallback((quizId: string) => {
    socket.emit('hote:creer', { quizId }, (r) => {
      if (!r.ok) return notifier(texteErreur(r.erreur), 'erreur');
      setPage({ nom: 'jeu' });
    });
  }, [socket, notifier]);

  const quitterJeu = () => {
    if (partie && (partie.phase === 'fin' || partie.phase === 'podium')) socket.emit('hote:fermer');
    setPage({ nom: 'accueil' });
  };

  if (intro) return <Intro onFin={() => { sessionStorage.setItem('kapout.introVue', '1'); setIntro(false); }} />;

  if (page.nom === 'jeu' && partie) {
    return (
      <div className="h-full">
        <Ecran vue={partie} socket={socket} controles son={!projection} projectionOuverte={projection}
          onAccueil={quitterJeu}
          onRapport={(f) => { socket.emit('hote:fermer'); setPage({ nom: 'rapports', fichier: f }); }}
          onRejouer={() => { const id = partie.quizId; socket.emit('hote:fermer'); jouer(id); }} />
      </div>
    );
  }

  const enCours = partie && partie.phase !== 'fin';
  const onglet = (p: Page['nom'], texte: string) => (
    <button onClick={() => setPage(p === 'rapports' ? { nom: 'rapports' } : ({ nom: p } as Page))}
      className={'rounded-lg px-4 py-2 font-black transition-colors ' + (page.nom === p || (p === 'accueil' && page.nom === 'editeur') ? 'bg-white/20' : 'hover:bg-white/10')}>{texte}</button>
  );

  return (
    <div className="fond-modo flex h-full flex-col">
      {page.nom !== 'editeur' && (
        <header className="flex items-center gap-4 bg-k-violet px-5 py-3 text-white shadow-lg">
          <Logo taille={38} />
          <nav className="ml-6 flex gap-1">
            {onglet('accueil', T.modo.mesQuiz)}
            {onglet('rapports', T.modo.rapports)}
            {onglet('parametres', T.modo.parametres)}
          </nav>
          <div className="flex-1" />
          {appli() && <button className="btn btn-noir !py-2 text-sm" onClick={() => appli()!.projection[projection ? 'fermer' : 'ouvrir']()}><Icone nom="ecran" /> {projection ? T.ecran.fermerProjection : T.ecran.projection}</button>}
          <BoutonPleinEcran />
          {appli() && <button className="btn btn-noir !py-2 text-sm" onClick={() => appli()!.quitter()}>{T.modo.quitter}</button>}
        </header>
      )}
      {page.nom !== 'editeur' && <BandeauMaj />}
      {enCours && page.nom !== 'editeur' && (
        <div className="flex items-center gap-3 bg-[#ffcc1f] px-5 py-2 font-bold text-[#46178f]">
          <span className="h-3 w-3 animate-pulse rounded-full bg-[#e21b3c]" />
          {T.modo.partieEnCours} : {partie!.titre} · PIN {partie!.pin} · {T.ecran.joueurs(partie!.joueurs.length)}
          <div className="flex-1" />
          <button className="btn btn-violet !py-1.5 text-sm" onClick={() => setPage({ nom: 'jeu' })}>{T.modo.revenirPartie}</button>
          <button className="btn btn-blanc !py-1.5 text-sm" onClick={() => socket.emit('hote:fermer')}>{T.modo.fermerPartie}</button>
        </div>
      )}
      <main className="min-h-0 flex-1 overflow-hidden">
        {page.nom === 'accueil' && <TableauBord onModifier={(id) => setPage({ nom: 'editeur', id })} onJouer={jouer} notifier={notifier} />}
        {page.nom === 'editeur' && <Editeur id={page.id} onRetour={() => setPage({ nom: 'accueil' })} onJouer={jouer} notifier={notifier} onParametres={() => setPage({ nom: 'parametres' })} />}
        {page.nom === 'rapports' && <Rapports fichier={page.fichier} notifier={notifier} />}
        {page.nom === 'parametres' && <Parametres notifier={notifier} />}
      </main>
      <AnimatePresence>
        {notif && (
          <motion.div initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }}
            className={'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-6 py-3 font-bold text-white shadow-2xl ' + (notif.type === 'erreur' ? 'bg-[#e21b3c]' : 'bg-[#26890c]')}>
            {notif.texte}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
