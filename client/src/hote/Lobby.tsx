import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api';
import { T } from '../i18n';
import { QR } from '../composants/QR';
import { Logo } from '../composants/Logo';
import type { PropsEcran } from './Ecran';

interface Reseau { cartes: { nom: string; adresse: string }[]; choisie: string; port: number; url: string; publique: string | null }

export function Lobby({ vue, socket, controles }: PropsEcran) {
  const url = vue.urlJoueur || location.origin;
  const lien = `${url}/?pin=${vue.pin}`;
  const affiche = url.replace(/^https?:\/\//, '');
  const [reseau, setReseau] = useState<Reseau | null>(null);
  useEffect(() => { if (controles) api<Reseau>('/reseau').then(setReseau).catch(() => {}); }, [controles, vue.urlJoueur]);
  const changerCarte = async (adresse: string) => {
    await api('/params', { methode: 'PUT', corps: { adresseIP: adresse } });
    setReseau(await api<Reseau>('/reseau'));
  };
  const equipes = vue.equipes;
  const exclure = (id: string) => { if (controles) socket.emit('hote:exclure', id); };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* bandeau PIN */}
      <div className="flex justify-center px-4 pt-4">
        <div className="flex items-stretch overflow-hidden rounded-xl bg-white text-[#333] shadow-[0_8px_0_rgba(0,0,0,.25)]">
          <div className="flex flex-col justify-center px-[2.5vmin] py-[1.5vmin]">
            <div className="text-[2.6vmin] font-bold">{T.ecran.rejoindre} <span className="font-black">{affiche}</span></div>
            <div className="text-[2.6vmin] font-bold">{T.ecran.avecPin}</div>
            {controles && reseau && reseau.cartes.length > 1 && !reseau.publique && (
              <label className="mt-1 flex items-center gap-2 text-xs font-bold text-gray-500">
                {T.ecran.plusieursCartes}
                <select className="rounded border px-1 py-0.5 text-xs" value={reseau.choisie} onChange={(e) => changerCarte(e.target.value)}>
                  {reseau.cartes.map((c) => <option key={c.adresse} value={c.adresse}>{c.adresse} ({c.nom})</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="flex items-center border-l-4 border-gray-100 px-[3vmin]">
            <span className="text-[11vmin] font-black leading-none tracking-wide">{vue.pin.slice(0, 3)} {vue.pin.slice(3)}</span>
          </div>
          <div className="flex items-center bg-white p-[1vmin]"><QR texte={lien} taille={Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.17)} /></div>
        </div>
      </div>

      <div className="flex items-center justify-between px-[3vmin] py-[2vmin]">
        <div className="flex items-center gap-2 rounded-lg bg-black/30 px-4 py-2 text-[3vmin] font-black">
          <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-5 0-9 2.5-9 5.5V22h18v-2.5c0-3-4-5.5-9-5.5z" /></svg>
          {vue.joueurs.length}
        </div>
        <Logo taille={Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.07)} />
        <div className="w-[12vmin]" />
      </div>

      <div className="defile min-h-0 flex-1 overflow-auto px-[3vmin] pb-24">
        {vue.joueurs.length === 0 && (
          <motion.p animate={{ opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 2.2 }} className="mt-[6vmin] text-center text-[4vmin] font-black">{T.ecran.attenteJoueurs}</motion.p>
        )}
        {equipes ? (
          <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(equipes.length, 4)}, minmax(0, 1fr))` }}>
            {equipes.map((e) => (
              <div key={e.id} className="rounded-xl bg-black/20 p-3">
                <div className="mb-3 rounded-lg px-3 py-2 text-center text-[2.6vmin] font-black" style={{ background: e.couleur }}>
                  {e.nom} · {vue.joueurs.filter((j) => j.equipe === e.id).length}
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <AnimatePresence>
                    {vue.joueurs.filter((j) => j.equipe === e.id).map((j) => (
                      <Pseudo key={j.id} pseudo={j.pseudo} connecte={j.connecte} onClick={controles ? () => exclure(j.id) : undefined}
                        equipes={controles ? equipes.filter((x) => x.id !== e.id) : undefined} onEquipe={(eq) => socket.emit('hote:changerEquipe', { joueurId: j.id, equipe: eq })} />
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-[1.5vmin]">
            <AnimatePresence>
              {vue.joueurs.map((j) => <Pseudo key={j.id} pseudo={j.pseudo} connecte={j.connecte} onClick={controles ? () => exclure(j.id) : undefined} />)}
            </AnimatePresence>
          </div>
        )}
        {controles && vue.joueurs.length > 0 && <p className="mt-6 text-center text-sm font-bold opacity-70">{T.ecran.cliquerExclure}</p>}
      </div>
    </div>
  );
}

function Pseudo({ pseudo, connecte, onClick, equipes, onEquipe }: { pseudo: string; connecte: boolean; onClick?: () => void; equipes?: { id: string; nom: string; couleur: string }[]; onEquipe?: (id: string) => void }) {
  const [survol, setSurvol] = useState(false);
  return (
    <motion.div layout initial={{ scale: 0, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 500, damping: 18 }} className="relative" onMouseEnter={() => setSurvol(true)} onMouseLeave={() => setSurvol(false)}>
      <button type="button" onClick={onClick} disabled={!onClick}
        className={'rounded-lg bg-white px-[2vmin] py-[1vmin] text-[2.8vmin] font-black text-[#333] shadow-[0_4px_0_rgba(0,0,0,.25)] ' + (onClick ? 'hover:bg-[#ffe0e5] hover:line-through' : '!cursor-default') + (connecte ? '' : ' opacity-50')}>
        {pseudo}
      </button>
      {survol && equipes && equipes.length > 0 && (
        <div className="absolute left-1/2 top-full z-10 flex -translate-x-1/2 gap-1 pt-1">
          {equipes.map((e) => <button key={e.id} title={e.nom} onClick={() => onEquipe?.(e.id)} className="h-6 w-6 rounded-full border-2 border-white" style={{ background: e.couleur }} />)}
        </div>
      )}
    </motion.div>
  );
}
