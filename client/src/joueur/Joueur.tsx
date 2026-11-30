// KApOut — interface joueur (navigateur du téléphone, rien à installer).
// Le téléphone n'affiche que les blocs couleur + forme ; la question reste sur l'écran projeté.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FORMES_PION, type VueJoueur, type Equipe, type FormePion, type ReponseJoueur } from '@kapout/shared';
import { socketJoueur } from '../lib/socket';
import { synchroniser, useRestant } from '../lib/horloge';
import { T, erreur as texteErreur } from '../i18n';
import { Logo } from '../composants/Logo';
import { IconeForme, bloc, Coche, Croix } from '../composants/Formes';
import { debloquerSon, correct as sonCorrect, incorrect as sonIncorrect } from '../lib/sons';
import { SaisieTexte, SaisieCurseur, SaisiePuzzle, SaisieBlindTest, BoutonBuzz } from './Saisies';
import { Icone } from '../composants/Icone';
import { Plateau, geometriePlateau } from '../composants/Plateau';

// dé 3D (three.js) : chargé à part, seulement pour le plateau
const De3D = lazy(() => import('../composants/De3D'));
import { Pion } from '../composants/Pion';

const CLE_SESSION = 'kapout.session';
type Session = { pin: string; token: string };
const lireSession = (): Session | null => { try { return JSON.parse(localStorage.getItem(CLE_SESSION) || 'null'); } catch { return null; } };
const ecrireSession = (s: Session | null) => { if (s) localStorage.setItem(CLE_SESSION, JSON.stringify(s)); else localStorage.removeItem(CLE_SESSION); };

type Etape = 'pin' | 'pseudo' | 'jeu' | 'exclu' | 'fermee' | 'reprise';

export function Joueur() {
  const socket = useMemo(() => socketJoueur(), []);
  const [etape, setEtape] = useState<Etape>(() => (lireSession() ? 'reprise' : 'pin'));
  const [pin, setPin] = useState(() => new URLSearchParams(location.search).get('pin')?.replace(/\D/g, '').slice(0, 6) || '');
  const [pseudo, setPseudo] = useState(() => localStorage.getItem('kapout.pseudo') || '');
  const [equipes, setEquipes] = useState<Equipe[] | null>(null);
  const [equipe, setEquipe] = useState<string | null>(null);
  const [titre, setTitre] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [vue, setVue] = useState<VueJoueur | null>(null);
  const [connecte, setConnecte] = useState(socket.connected);
  const etapeRef = useRef(etape);
  etapeRef.current = etape;

  useEffect(() => {
    const reprendre = () => {
      const s = lireSession();
      if (!s) { if (etapeRef.current === 'reprise') setEtape('pin'); return; }
      socket.emit('joueur:reprendre', s, (r) => {
        if (!r.ok) { ecrireSession(null); setVue(null); if (etapeRef.current === 'reprise' || etapeRef.current === 'jeu') setEtape('pin'); }
      });
    };
    const surConnexion = () => { setConnecte(true); reprendre(); };
    const surEtat = (v: VueJoueur) => { synchroniser(v.maintenant); setVue(v); setEtape('jeu'); };
    const surExclu = () => { ecrireSession(null); setVue(null); setEtape('exclu'); };
    const surFermee = () => { ecrireSession(null); setVue(null); setEtape('fermee'); };
    const surDeconnexion = () => setConnecte(false);
    socket.on('connect', surConnexion);
    socket.on('disconnect', surDeconnexion);
    socket.on('joueur:etat', surEtat);
    socket.on('joueur:exclu', surExclu);
    socket.on('partie:fermee', surFermee);
    if (socket.connected) reprendre();
    // téléphone sorti de veille : on se reconnecte tout de suite
    const visible = () => { if (document.visibilityState === 'visible' && !socket.connected) socket.connect(); };
    document.addEventListener('visibilitychange', visible);
    return () => {
      socket.off('connect', surConnexion); socket.off('disconnect', surDeconnexion); socket.off('joueur:etat', surEtat);
      socket.off('joueur:exclu', surExclu); socket.off('partie:fermee', surFermee);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [socket]);

  // PIN dans l'adresse (QR code) : on passe directement au pseudo
  useEffect(() => { if (etape === 'pin' && pin.length === 6 && new URLSearchParams(location.search).get('pin')) verifierPin(); }, []); // eslint-disable-line

  function verifierPin(e?: React.FormEvent) {
    e?.preventDefault();
    debloquerSon();
    if (pin.length < 6 || occupe) return;
    setOccupe(true); setErreur('');
    socket.emit('joueur:verifierPin', pin, (r) => {
      setOccupe(false);
      if (!r.ok) return setErreur(texteErreur(r.erreur));
      setEquipes(r.equipes); setTitre(r.titre); setEtape('pseudo');
    });
  }

  function rejoindre(e?: React.FormEvent) {
    e?.preventDefault();
    debloquerSon();
    if (occupe) return;
    setOccupe(true); setErreur('');
    socket.emit('joueur:rejoindre', { pin, pseudo, equipe }, (r) => {
      setOccupe(false);
      if (!r.ok) return setErreur(texteErreur(r.erreur));
      localStorage.setItem('kapout.pseudo', pseudo);
      ecrireSession({ pin, token: r.token });
    });
  }

  function recommencer() {
    socket.emit('joueur:quitter');
    ecrireSession(null); setVue(null); setErreur(''); setPin(''); setEtape('pin');
    history.replaceState(null, '', '/');
  }

  if (etape === 'jeu' && vue) return <EnJeu vue={vue} connecte={connecte} onQuitter={recommencer} />;

  return (
    <div className="fond-jeu flex min-h-full flex-col items-center justify-center px-5 py-8">
      <Logo taille={56} className="mb-8" />
      <AnimatePresence mode="wait">
        {etape === 'reprise' && (
          <motion.div key="r" className="text-xl font-bold" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{T.joueur.reconnexion}</motion.div>
        )}
        {etape === 'pin' && (
          <motion.form key="pin" onSubmit={verifierPin} className="carte w-full max-w-xs p-4" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }}>
            <input className="champ mb-3 text-center text-2xl !font-black tracking-widest" inputMode="numeric" autoComplete="off" maxLength={6}
              placeholder={T.joueur.pinPlaceholder} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
            <button className="btn btn-noir w-full !bg-[#333] py-3 text-xl" disabled={pin.length < 6 || occupe}>{T.joueur.entrer}</button>
          </motion.form>
        )}
        {etape === 'pseudo' && (
          <motion.form key="ps" onSubmit={rejoindre} className="carte w-full max-w-xs p-4" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }}>
            {titre && <p className="mb-3 truncate text-center text-sm font-bold text-gray-500">{titre}</p>}
            <input className="champ mb-3 text-center text-2xl !font-black" maxLength={16} autoComplete="off" autoCapitalize="words"
              placeholder={T.joueur.pseudoPlaceholder} value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoFocus />
            {equipes && (
              <div className="mb-3">
                <p className="mb-2 text-center text-sm font-black text-gray-600">{T.joueur.choisirEquipe}</p>
                <div className="grid grid-cols-2 gap-2">
                  {equipes.map((eq) => (
                    <button type="button" key={eq.id} onClick={() => setEquipe(eq.id)} className={'btn !px-2 text-sm text-white ' + (equipe === eq.id ? 'ring-4 ring-black/40' : 'opacity-80')} style={{ background: eq.couleur }}>{eq.nom}</button>
                  ))}
                  <button type="button" onClick={() => setEquipe(null)} className={'btn btn-gris col-span-2 !py-2 text-sm ' + (equipe === null ? 'ring-4 ring-black/30' : '')}>{T.joueur.equipeAuto}</button>
                </div>
              </div>
            )}
            <button className="btn btn-noir w-full !bg-[#333] py-3 text-xl" disabled={pseudo.trim().length < 2 || occupe}>{T.joueur.cestParti}</button>
            <button type="button" className="btn btn-lien mt-2 w-full text-sm text-gray-500" onClick={() => { setEtape('pin'); setErreur(''); }}>{T.commun.retour}</button>
          </motion.form>
        )}
        {(etape === 'exclu' || etape === 'fermee') && (
          <motion.div key="fin" className="carte w-full max-w-xs p-6 text-center" initial={{ scale: 0.8 }} animate={{ scale: 1 }}>
            <p className="mb-5 text-lg font-black">{etape === 'exclu' ? T.joueur.exclu : T.joueur.fermee}</p>
            <button className="btn btn-violet w-full" onClick={recommencer}>{T.joueur.rejouer}</button>
          </motion.div>
        )}
      </AnimatePresence>
      {erreur && <motion.p initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-4 max-w-xs rounded-lg bg-black/40 px-4 py-2 text-center font-bold">{erreur}</motion.p>}
      {!connecte && etape !== 'reprise' && <p className="mt-4 text-sm font-bold opacity-80">{T.erreurs.deconnecte}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function EnJeu({ vue, connecte, onQuitter }: { vue: VueJoueur; connecte: boolean; onQuitter: () => void }) {
  const q = vue.question;
  const titre = q ? T.joueur.question(q.index + 1, q.total) : vue.phase === 'lobby' ? '' : vue.phase === 'plateau' ? T.plateau.titre : '';
  const resultat = (vue.phase === 'resultats' || vue.phase === 'classement') ? vue.resultat : null;
  const fondResultat = resultat ? (resultat.correcte === true ? 'bg-[#66bf39]' : resultat.correcte === false ? 'bg-[#ff3355]' : 'fond-jeu') : 'fond-jeu';
  return (
    <div className={'pas-de-selection flex h-full flex-col transition-colors duration-500 ' + fondResultat}>
      {/* barre du haut */}
      <div className="flex items-center justify-between bg-white px-3 py-2 text-sm font-black text-[#333] shadow">
        <span>PIN {vue.pin}</span>
        <span className="truncate px-2">{titre}</span>
        {vue.equipe ? <span className="rounded px-2 py-0.5 text-white" style={{ background: vue.equipe.couleur }}>{vue.equipe.nom}</span> : <span className="w-12" />}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ContenuPhase vue={vue} onQuitter={onQuitter} />
        {vue.pause && <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-3xl font-black">{T.joueur.pause}</div>}
        {!connecte && <div className="absolute inset-x-0 top-0 z-30 bg-black/80 py-2 text-center text-sm font-bold">{T.erreurs.deconnecte}</div>}
      </div>
      {/* barre du bas */}
      <div className="flex items-center justify-between bg-white px-4 py-2.5 font-black text-[#333] shadow-[0_-2px_8px_rgba(0,0,0,.15)]">
        <span className="truncate">{vue.pseudo}</span>
        <span className="rounded bg-[#333] px-3 py-1 text-white">{vue.score}</span>
      </div>
    </div>
  );
}

function ContenuPhase({ vue, onQuitter }: { vue: VueJoueur; onQuitter: () => void }) {
  const q = vue.question;
  switch (vue.phase) {
    case 'lobby':
      return (
        <Centre>
          <motion.h1 initial={{ scale: 0.5 }} animate={{ scale: 1 }} className="text-3xl font-black texte-ombre">{T.joueur.dansLaPartie}</motion.h1>
          <p className="mt-3 text-lg font-bold opacity-90">{T.joueur.pseudoAEcran}</p>
          {vue.plateau && <ChoixPion forme={vue.plateau.forme} />}
          <p className="mt-8 animate-pulse font-bold opacity-75">{T.joueur.attenteDebut}</p>
        </Centre>
      );
    case 'plateau':
      return <EcranPlateau vue={vue} />;
    case 'annonce':
      if (q?.type === 'diapo') return <Centre><p className="text-2xl font-black">{T.joueur.regardeEcran}</p></Centre>;
      return <Annonce vue={vue} />;
    case 'video':
      return <Centre><div className="mb-4 text-6xl"><Icone nom="tele" taille="1em" /></div><p className="text-2xl font-black">{T.joueur.regardeVideo}</p></Centre>;
    case 'reponses':
      if (!q) return null;
      if (!q.peutRepondre && !vue.aRepondu) return <Centre><p className="text-2xl font-black">{T.joueur.pasTonTour(q.pourQui)}</p><p className="mt-3 font-bold opacity-80">{T.joueur.regardeEcran}</p></Centre>;
      if (q.type === 'blindtest' && vue.buzz) return <><ChronoJoueur vue={vue} /><Buzz key={q.index} vue={vue} /></>;
      if (vue.aRepondu) return <Attente />;
      return <><BandeauDuel vue={vue} />{q.type === 'blindtest' && <ChronoJoueur vue={vue} />}<Saisie key={q.index} vue={vue} /></>;
    case 'resultats': case 'classement':
      return <Resultat vue={vue} />;
    case 'podium': case 'fin':
      return (
        <Centre>
          <p className="mb-2 text-xl font-bold opacity-90">{T.joueur.finale}</p>
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.3 }} className="mb-3 text-7xl"><span className="inline-block" style={{ color: vue.rang === 1 ? '#ffcc1f' : vue.rang === 2 ? '#d7dbe3' : vue.rang === 3 ? '#e0975a' : '#fff' }}><Icone nom="trophee" taille="1em" /></span></motion.div>
          <p className="text-4xl font-black texte-ombre">{T.joueur.rangFinal(vue.rang)}</p>
          <p className="mt-3 text-xl font-bold">{vue.score} {T.commun.pts}</p>
          {vue.phase === 'fin' && <button className="btn btn-blanc mt-8" onClick={onQuitter}>{T.joueur.rejouer}</button>}
        </Centre>
      );
    default: return null;
  }
}

const Centre = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">{children}</div>
);

function Annonce({ vue }: { vue: VueJoueur }) {
  const restant = useRestant(vue.finPhase);
  const q = vue.question!;
  return (
    <Centre>
      <motion.p initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-3xl font-black texte-ombre">{T.joueur.question(q.index + 1, q.total)}</motion.p>
      <p className="mt-2 text-lg font-bold opacity-90">{T.types[q.type]}</p>
      <div className="mt-8 h-3 w-56 overflow-hidden rounded-full bg-black/25">
        <div className="h-full bg-white transition-[width] duration-100 ease-linear" style={{ width: `${restant != null ? (restant / 5000) * 100 : 0}%` }} />
      </div>
      <p className="mt-6 font-bold opacity-80">{T.joueur.prepare}</p>
    </Centre>
  );
}

function Attente() {
  const [msg] = useState(() => T.joueur.attente[Math.floor(Math.random() * T.joueur.attente.length)]);
  return (
    <Centre>
      <motion.div className="mb-6 h-16 w-16 rounded-full border-[6px] border-white/30 border-t-white" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.9, ease: 'linear' }} />
      <motion.p initial={{ scale: 0.7 }} animate={{ scale: 1 }} className="text-3xl font-black texte-ombre">{msg}</motion.p>
    </Centre>
  );
}

function Saisie({ vue }: { vue: VueJoueur }) {
  const q = vue.question!;
  const socket = socketJoueur();
  const [choix, setChoix] = useState<number[]>([]);
  const [envoye, setEnvoye] = useState(false);
  const [err, setErr] = useState('');
  const envoyer = (reponse: ReponseJoueur) => {
    if (envoye) return;
    setEnvoye(true);
    navigator.vibrate?.(30);
    socket.emit('joueur:repondre', { index: q.index, reponse }, (r) => { if (!r.ok) { setErr(texteErreur(r.erreur)); if (r.erreur !== 'dejaRepondu' && r.erreur !== 'tropTard') setEnvoye(false); } });
  };
  if (envoye && !err) return <Attente />;

  if (q.type === 'blindtest' && q.blindtest?.mode === 'libre') return <SaisieBlindTest deviner={q.blindtest.deviner} onEnvoyer={envoyer} erreur={err} />;
  if (q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage' || (q.type === 'blindtest' && q.blindtest?.mode === 'qcm')) {
    const n = q.nbChoix || 4;
    const multiple = !!q.multiple;
    return (
      <div className="flex flex-1 flex-col p-2">
        {multiple && <p className="py-2 text-center font-black">{q.nbAttendu ? T.joueur.choisisN(q.nbAttendu) : T.joueur.choixMultiples}</p>}
        <div className={'grid flex-1 gap-2 ' + (n <= 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2')}>
          {Array.from({ length: n }, (_, i) => {
            const b = bloc(q.type, i);
            const pris = choix.includes(i);
            return (
              <motion.button key={i} whileTap={{ scale: 0.95 }} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: i * 0.05, type: 'spring', stiffness: 400, damping: 22 }}
                className="relative flex items-center justify-center rounded-lg ombre-relief"
                style={{ background: b.couleur, opacity: multiple && choix.length && !pris ? 0.55 : 1 }}
                onClick={() => (multiple ? setChoix((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i])) : envoyer([i]))}
                aria-label={T.formes[b.forme]}>
                <IconeForme forme={b.forme} taille={72} />
                {multiple && <span className={'absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border-4 border-white ' + (pris ? 'bg-white text-[#333]' : '')}>{pris && <Coche taille={22} />}</span>}
              </motion.button>
            );
          })}
        </div>
        {multiple && <button className="btn btn-blanc mt-2 py-4 text-xl" disabled={!choix.length} onClick={() => envoyer(choix)}>{T.joueur.valider}</button>}
        {err && <p className="py-2 text-center font-bold">{err}</p>}
      </div>
    );
  }
  if (q.type === 'texte' || q.type === 'nuage') return <SaisieTexte nuage={q.type === 'nuage'} onEnvoyer={envoyer} erreur={err} />;
  if (q.type === 'curseur' && q.curseur) return <SaisieCurseur c={q.curseur} onEnvoyer={envoyer} erreur={err} />;
  if (q.type === 'puzzle' && q.elements) return <SaisiePuzzle elements={q.elements} onEnvoyer={envoyer} erreur={err} />;
  return <Centre><p className="text-2xl font-black">{T.joueur.regardeEcran}</p></Centre>;
}

/** blind test : temps restant (le son est sur l'écran, le téléphone reste muet) */
function ChronoJoueur({ vue }: { vue: VueJoueur }) {
  const restant = useRestant(vue.finPhase);
  const total = vue.question?.blindtest?.tempsMs || 1;
  return (
    <div className="flex items-center gap-3 px-3 pt-2">
      <Icone nom="musique" />
      <div className="h-3 flex-1 overflow-hidden bg-black/25">
        <div className="h-full bg-white transition-[width] duration-100 ease-linear" style={{ width: `${restant != null ? Math.min(100, (restant / total) * 100) : 100}%`, opacity: restant == null ? 0.4 : 1 }} />
      </div>
      <span className="w-10 text-right font-black">{restant != null ? Math.ceil(restant / 1000) : <Icone nom="pause" />}</span>
    </div>
  );
}

function Buzz({ vue }: { vue: VueJoueur }) {
  const q = vue.question!;
  const socket = socketJoueur();
  const [err, setErr] = useState('');
  const buzzer = () => {
    navigator.vibrate?.(60);
    socket.emit('joueur:buzz', { index: q.index }, (r) => setErr(r.ok ? '' : texteErreur(r.erreur)));
  };
  return <BoutonBuzz buzz={vue.buzz!} onBuzz={buzzer} erreur={err} />;
}

function Resultat({ vue }: { vue: VueJoueur }) {
  const r = vue.resultat;
  const joue = useRef(false);
  useEffect(() => {
    if (joue.current || !r || vue.phase !== 'resultats') return;
    joue.current = true;
    if (r.correcte === true) { sonCorrect(); navigator.vibrate?.([40, 60, 40]); }
    else if (r.correcte === false) { sonIncorrect(); navigator.vibrate?.(250); }
  }, [r, vue.phase]);
  if (!r) {
    const nom = vue.question?.pourQui;
    return <Centre><p className="text-2xl font-black">{nom ? T.joueur.cetaitTour(nom) : T.joueur.regardeEcran}</p></Centre>;
  }
  const rangTexte = (
    <div className="mt-8 rounded-lg bg-black/25 px-5 py-3 text-lg font-black">
      {T.joueur.tuEs(vue.rang)}
      <div className="text-base font-bold opacity-90">{r.ecartAvecSuivant != null && r.rangSuivant ? T.joueur.aPtsDe(r.ecartAvecSuivant, r.rangSuivant) : vue.rang === 1 ? T.joueur.enTete : ''}</div>
    </div>
  );
  if (r.correcte === null) {
    return <Centre><motion.p initial={{ scale: 0.5 }} animate={{ scale: 1 }} className="text-3xl font-black texte-ombre">{r.repondu ? T.joueur.merci : T.joueur.tempsEcoule}</motion.p>{rangTexte}</Centre>;
  }
  return (
    <Centre>
      <motion.p initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} className="text-5xl font-black texte-ombre">
        {r.correcte ? T.joueur.correct : r.repondu ? T.joueur.incorrect : T.joueur.tempsEcoule}
      </motion.p>
      <motion.div initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.15, type: 'spring' }}
        className="my-6 flex h-24 w-24 items-center justify-center rounded-full border-[6px] border-white/80 bg-white/20">
        {r.correcte ? <Coche taille={56} /> : <Croix taille={56} />}
      </motion.div>
      {r.detail && (r.detail.titre != null || r.detail.artiste != null) && (
        <div className="mb-3 flex gap-2">
          {(['titre', 'artiste'] as const).filter((k) => r.detail![k] != null).map((k) => (
            <span key={k} className={'px-3 py-1 font-black ' + (r.detail![k] ? 'bg-white text-[#26890c]' : 'bg-black/30')}>{r.detail![k] ? '✓' : '✗'} {T.blindtest.detail[k]}</span>
          ))}
        </div>
      )}
      {r.correcte && r.serie > 1 && <p className="mb-2 rounded-full bg-black/25 px-4 py-1 font-black"><Icone nom="flamme" className="mr-1 align-[-0.15em]" />{T.joueur.serie(r.serie)}</p>}
      {(r.points > 0 || r.bonus > 0) && (
        <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }} className="rounded-lg bg-black/25 px-6 py-2 text-3xl font-black">+ {r.points + r.bonus}</motion.p>
      )}
      {r.bonus > 0 && <p className="mt-1 text-sm font-bold opacity-90">{T.joueur.bonusSerie(r.bonus)}</p>}
      {rangTexte}
    </Centre>
  );
}

/** choix de la forme du pion (salon d'attente, ou quand ce n'est pas son tour) */
function ChoixPion({ forme }: { forme: FormePion }) {
  const socket = useMemo(() => socketJoueur(), []);
  return (
    <div className="mt-6 w-full max-w-sm">
      <p className="mb-2 font-black">{T.joueur.choisisPion}</p>
      <div className="grid grid-cols-4 gap-2">
        {FORMES_PION.map((f) => (
          <button key={f} type="button" onClick={() => socket.emit('joueur:pion', f)} title={T.joueur.formes[f]}
            className={'flex flex-col items-center gap-0.5 px-1 pb-1 pt-2 text-[11px] font-black ' + (f === forme ? 'bg-white text-[#2a0a5c] shadow-[0_4px_0_rgba(0,0,0,.3)]' : 'bg-black/20 hover:bg-black/30')}>
            <Pion couleur="#ffcc1f" forme={f} className="h-12 w-auto" />
            <span className="truncate">{T.joueur.formes[f]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** duel : rappel de l'adversaire au-dessus de la saisie */
function BandeauDuel({ vue }: { vue: VueJoueur }) {
  const p = vue.plateau;
  const d = p?.duel;
  if (!p || !d || !p.monPion || (p.monPion !== d.a && p.monPion !== d.b)) return null;
  const adv = p.pions.find((x) => x.id === (p.monPion === d.a ? d.b : d.a));
  return adv ? <p className="shrink-0 bg-[#ef7a1a] px-3 py-1.5 text-center text-sm font-black text-white">{T.plateau.tonDuel(adv.nom)}</p> : null;
}

/**
 * choix en attente (case où aller, pion visé, adversaire du duel) : le joueur concerné touche directement le plateau ;
 * plusieurs pions visés sur la case touchée = il choisit lequel ici. Les autres voient qu'il choisit.
 */
function ChoixCible({ vue, caseTouchee, annuler }: { vue: VueJoueur; caseTouchee: number | null; annuler: () => void }) {
  const socket = useMemo(() => socketJoueur(), []);
  const p = vue.plateau!;
  const ch = p.choix!;
  const restant = useRestant(ch.fin);
  if (!ch.moi) return <p className="mt-3 bg-black/25 px-4 py-2 font-black">{T.plateau.attenteChoix(ch.nomPion)}</p>;
  const ici = caseTouchee != null && ch.type !== 'chemin' ? p.pions.filter((x) => ch.cibles.includes(x.id) && x.position === caseTouchee) : [];
  const couleur = ch.type === 'chemin' ? '#d89e00' : ch.type === 'vs' ? '#ef7a1a' : '#8e3fd6';
  return (
    <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="mb-2 w-full max-w-xl p-3" style={{ background: couleur }}>
      <p className="text-xl font-black leading-tight texte-ombre">
        {ch.type === 'chemin' ? T.plateau.aToiChemin(ch.effet || 0, ch.jusqua) : ch.type === 'vs' ? T.plateau.aToiVs : T.plateau.aToiCible(ch.effet || 0)}
      </p>
      {ch.type !== 'chemin' && <p className="text-sm font-bold opacity-90">{T.plateau.touchePion}</p>}
      {restant != null && <p className="text-sm font-bold opacity-90">{T.plateau.tirage(Math.ceil(restant / 1000))}</p>}
      {ici.length > 1 && (
        <div className="mt-3">
          <p className="mb-2 text-sm font-black">{T.plateau.plusieursIci}</p>
          <div className="grid grid-cols-2 gap-2">
            {ici.map((x) => (
              <button key={x.id} type="button" onClick={() => { socket.emit('joueur:plateauCible', x.id); annuler(); }}
                className="flex items-center gap-2 bg-white px-2 py-2 text-left text-sm font-black text-[#2a0a5c] shadow-[0_4px_0_rgba(0,0,0,.3)] active:translate-y-[2px]">
                <Pion couleur={x.couleur} forme={x.forme} className="h-7 w-auto shrink-0" />
                <span className="truncate">{x.nom}{x.id === p.monPion ? ` (${T.plateau.toi})` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

function EcranPlateau({ vue }: { vue: VueJoueur }) {
  const socket = useMemo(() => socketJoueur(), []);
  const p = vue.plateau;
  const ch = p?.choix?.moi ? p.choix : null;
  const r = vue.resultat;
  const [choix, setChoix] = useState(false);
  const [caseTouchee, setCaseTouchee] = useState<number | null>(null);
  useEffect(() => setCaseTouchee(null), [ch?.type, ch?.pion, ch?.fin]);
  const geo = useMemo(() => (p ? geometriePlateau(p.cases.length, p.colonnes, p.circuit) : null), [p?.cases.length, p?.colonnes, p?.circuit]); // eslint-disable-line
  // cases à toucher : celles où aller, ou celles des pions visables
  const proposees = !ch ? null : ch.type === 'chemin' ? ch.destinations || [] : [...new Set(p!.pions.filter((x) => ch.cibles.includes(x.id)).map((x) => x.position))];
  const toucher = (i: number) => {
    if (!ch || !proposees?.includes(i)) return;
    if (ch.type === 'chemin') return socket.emit('joueur:plateauChemin', i);
    const ici = p!.pions.filter((x) => ch.cibles.includes(x.id) && x.position === i);
    if (ici.length === 1) socket.emit('joueur:plateauCible', ici[0].id);
    else setCaseTouchee(i);
  };
  const [lance, setLance] = useState(false);
  useEffect(() => { if (!p?.peutLancer) setLance(false); }, [p?.peutLancer]);
  return (
    <div className="defile flex flex-1 flex-col items-center overflow-auto px-3 py-4 text-center">
      {p?.gagnant && <p className="mb-4 bg-[#ffcc1f] px-4 py-2 text-2xl font-black text-[#2a0a5c]">{T.plateau.gagnant(p.gagnant)}</p>}
      {p?.choix && <ChoixCible vue={vue} caseTouchee={caseTouchee} annuler={() => setCaseTouchee(null)} />}
      {!ch && (p?.actif ? (
        <motion.p initial={{ scale: 0.5 }} animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} className="text-4xl font-black texte-ombre">{T.joueur.tonTour}</motion.p>
      ) : (
        <p className="text-2xl font-black">{T.joueur.pasTonTour(p?.nomActif)}</p>
      ))}
      {p?.peutLancer && (
        <motion.button type="button" disabled={lance} initial={{ scale: 0.6 }} animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}
          onClick={() => { debloquerSon(); setLance(true); socket.emit('joueur:plateauDe'); }}
          className="mt-3 flex items-center gap-3 bg-[#2f9e12] px-8 py-4 text-2xl font-black text-white shadow-[0_6px_0_#1b6508] active:translate-y-[3px] disabled:opacity-60">
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor"><path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2.5 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-4.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" /></svg>
          {T.plateau.lancerMonDe}
        </motion.button>
      )}
      {!ch && p?.pions.find((x) => x.id === p.monPion)?.aleatoire && <p className="mt-3 bg-[#3d4fc4] px-4 py-2 font-black text-white">{T.plateau.pionAleatoire}</p>}
      {p && geo && (
        <>
          {!ch && <p className="mt-2 font-black opacity-90">{T.joueur.caseActuelle(p.position + 1, p.nbCases)}</p>}
          {/* le plateau : où en est tout le monde (son pion est repéré par une flèche) ; on y touche la case choisie */}
          <div className={'plateau-socle mt-2 w-full p-1.5 ' + (ch ? 'max-w-xl' : 'max-w-md')}>
            <Plateau colonnes={p.colonnes} circuit={p.circuit} cases={p.cases} pions={p.pions} actif={p.actifId} moi={p.monPion} boucle={p.boucle} dernierTour={p.dernierTour} melange={p.melange}
              proposees={proposees} onCase={ch ? toucher : undefined} suivre={p.monPion} zoom={2.5}>
              {p.de.actif && (
                <Suspense fallback={null}>
                  <De3D largeur={geo.largeur} hauteur={geo.hauteur} lancement={p.de.lancement} valeur={p.de.valeur} faces={p.de.faces} manuel={p.de.manuel} son={p.actif} taille={1} />
                </Suspense>
              )}
            </Plateau>
          </div>
        </>
      )}
      {r && r.correcte !== null && <p className="mt-4 rounded-lg bg-black/25 px-4 py-2 font-black">{r.correcte ? '✓ ' + T.joueur.correct : '✗ ' + T.joueur.incorrect}{r.points ? ` (+${r.points + r.bonus})` : ''}</p>}
      <p className="mt-4 font-bold opacity-80">{T.joueur.tuEs(vue.rang)} · {vue.score} {T.commun.pts}</p>
      {p && !p.actif && (choix
        ? <ChoixPion forme={p.forme} />
        : <button className="btn btn-blanc mt-4 !py-2 text-sm" onClick={() => setChoix(true)}>{T.joueur.changerPion}</button>)}
    </div>
  );
}
