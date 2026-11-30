// KApOut — espace modérateur (dans la fenêtre de l'appli) : quiz, éditeur, partie, rapports, paramètres.
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { VueHote, ResumePartie } from '@kapout/shared';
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
import { Modale } from '../composants/Modale';

export type Page = { nom: 'accueil' } | { nom: 'editeur'; id: string } | { nom: 'rapports'; fichier?: string } | { nom: 'parametres' } | { nom: 'jeu' };

export interface Notif { texte: string; type?: 'ok' | 'erreur' }

export default function Modo() {
  const socket = socketHote();
  const [intro, setIntro] = useState(() => new URLSearchParams(location.search).get('intro') === '1' && !sessionStorage.getItem('kapout.introVue'));
  const [page, setPage] = useState<Page>({ nom: 'accueil' });
  const [partie, setPartie] = useState<VueHote | null>(null);
  const [projection, setProjection] = useState(false);
  const [notif, setNotif] = useState<Notif | null>(null);
  /** toutes les parties qui tournent (on peut en garder plusieurs et passer de l'une à l'autre) */
  const [parties, setParties] = useState<ResumePartie[]>([]);
  const [choixMenu, setChoixMenu] = useState(false);
  const [choixLancer, setChoixLancer] = useState<{ quizId: string; autres: ResumePartie[] } | null>(null);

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
    socket.on('hote:parties', setParties);
    socket.on('partie:fermee', fermee);
    socket.on('connect', reprendre);
    if (socket.connected) reprendre();
    const a = appli();
    if (a) { a.projection.etat().then(setProjection); a.projection.surEtat(setProjection); }
    return () => { socket.off('hote:etat', surEtat); socket.off('hote:parties', setParties); socket.off('partie:fermee', fermee); socket.off('connect', reprendre); };
  }, [socket]);

  const creer = useCallback((quizId: string) => {
    socket.emit('hote:creer', { quizId }, (r) => {
      if (!r.ok) return notifier(texteErreur(r.erreur), 'erreur');
      setPage({ nom: 'jeu' });
    });
  }, [socket, notifier]);
  /** lancer une partie : si d'autres tournent encore, on demande (les arrêter, ou garder les deux) ; sauf = partie qu'on vient de fermer */
  const jouer = useCallback((quizId: string, sauf?: string) => {
    const autres = parties.filter((p) => p.pin !== sauf);
    if (autres.length) setChoixLancer({ quizId, autres });
    else creer(quizId);
  }, [parties, creer]);

  const quitterJeu = () => {
    if (!partie || partie.phase === 'fin' || partie.phase === 'podium') {
      if (partie) socket.emit('hote:fermer');
      return setPage({ nom: 'accueil' });
    }
    setChoixMenu(true);   // partie pas finie : l'arrêter ou la laisser tourner
  };
  const revenir = (pin: string) => socket.emit('hote:suivre', pin, (r) => { if (r.ok) setPage({ nom: 'jeu' }); });

  const modales = (
    <>
      <Modale ouverte={choixMenu} onFermer={() => setChoixMenu(false)} titre={T.modo.menuTitre} largeur={480}>
        <p className="mb-4 font-bold text-gray-600">{T.modo.menuTexte}</p>
        <div className="flex flex-col gap-2">
          <ChoixGros couleur="btn-rouge" titre={T.modo.menuArreter} aide={T.modo.menuArreterAide} onClick={() => { setChoixMenu(false); socket.emit('hote:fermer'); setPage({ nom: 'accueil' }); }} />
          <ChoixGros couleur="btn-violet" titre={T.modo.menuLaisser} aide={T.modo.menuLaisserAide} onClick={() => { setChoixMenu(false); setPage({ nom: 'accueil' }); }} />
          <button className="btn btn-gris mt-1" onClick={() => setChoixMenu(false)}>{T.modo.annuler}</button>
        </div>
      </Modale>
      <Modale ouverte={!!choixLancer} onFermer={() => setChoixLancer(null)} titre={T.modo.lancerAutreTitre(choixLancer?.autres.length || 1)} largeur={520}>
        {choixLancer && (
          <>
            <p className="mb-2 font-bold text-gray-600">{T.modo.lancerAutreTexte(choixLancer.autres.length)}</p>
            <ul className="mb-4 flex flex-col gap-1">
              {choixLancer.autres.map((p) => <li key={p.pin} className="border-l-4 border-k-violet bg-k-violet/5 px-3 py-1.5 text-sm font-black">{p.titre} · PIN {p.pin} · {T.ecran.joueurs(p.joueurs)}</li>)}
            </ul>
            <div className="flex flex-col gap-2">
              <ChoixGros couleur="btn-rouge" titre={T.modo.lancerArreter(choixLancer.autres.length)} aide={T.modo.lancerArreterAide} onClick={() => {
                const c = choixLancer; setChoixLancer(null);
                for (const p of c.autres) socket.emit('hote:fermerPartie', p.pin);
                creer(c.quizId);
              }} />
              <ChoixGros couleur="btn-violet" titre={T.modo.lancerGarder} aide={T.modo.lancerGarderAide} onClick={() => { const c = choixLancer; setChoixLancer(null); creer(c.quizId); }} />
              <button className="btn btn-gris mt-1" onClick={() => setChoixLancer(null)}>{T.modo.annuler}</button>
            </div>
          </>
        )}
      </Modale>
    </>
  );

  if (intro) return <Intro onFin={() => { sessionStorage.setItem('kapout.introVue', '1'); setIntro(false); }} />;

  if (page.nom === 'jeu' && partie) {
    return (
      <div className="h-full">
        <Ecran vue={partie} socket={socket} controles son={!projection} projectionOuverte={projection}
          onAccueil={quitterJeu}
          onRapport={(f) => { socket.emit('hote:fermer'); setPage({ nom: 'rapports', fichier: f }); }}
          onRejouer={() => { const id = partie.quizId, pin = partie.pin; socket.emit('hote:fermer'); jouer(id, pin); }} />
        {modales}
      </div>
    );
  }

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
      {parties.length > 0 && page.nom !== 'editeur' && (
        <div className="flex flex-col gap-1 bg-[#ffcc1f] px-5 py-2 font-bold text-[#46178f]">
          {parties.length > 1 && <div className="text-xs font-black uppercase tracking-widest opacity-80">{T.modo.partiesEnCours(parties.length)}</div>}
          {parties.map((p) => (
            <div key={p.pin} className="flex items-center gap-3">
              <span className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-[#e21b3c]" />
              <span className="min-w-0 truncate">{T.modo.partieEnCours} : {p.titre} · PIN {p.pin} · {T.ecran.joueurs(p.joueurs)}</span>
              {parties.length > 1 && p.pin === partie?.pin && <span className="bg-[#46178f] px-1.5 py-0.5 text-[10px] font-black uppercase text-white">{T.modo.partieActuelle}</span>}
              <div className="flex-1" />
              <button className="btn btn-violet !py-1.5 text-sm" onClick={() => revenir(p.pin)}>{T.modo.revenirPartie}</button>
              <button className="btn btn-blanc !py-1.5 text-sm" onClick={() => socket.emit('hote:fermerPartie', p.pin)}>{T.modo.fermerPartie}</button>
            </div>
          ))}
        </div>
      )}
      <main className="min-h-0 flex-1 overflow-hidden">
        {page.nom === 'accueil' && <TableauBord onModifier={(id) => setPage({ nom: 'editeur', id })} onJouer={jouer} notifier={notifier} />}
        {page.nom === 'editeur' && <Editeur id={page.id} onRetour={() => setPage({ nom: 'accueil' })} onJouer={jouer} notifier={notifier} onParametres={() => setPage({ nom: 'parametres' })} />}
        {page.nom === 'rapports' && <Rapports fichier={page.fichier} notifier={notifier} />}
        {page.nom === 'parametres' && <Parametres notifier={notifier} />}
      </main>
      {modales}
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

/** gros bouton de choix avec une explication dessous */
function ChoixGros({ couleur, titre, aide, onClick }: { couleur: string; titre: string; aide: string; onClick: () => void }) {
  return (
    <button className={'btn ' + couleur + ' flex-col !items-start !py-2.5 text-left'} onClick={onClick}>
      <span className="text-base font-black">{titre}</span>
      <span className="text-xs font-bold normal-case opacity-90">{aide}</span>
    </button>
  );
}
