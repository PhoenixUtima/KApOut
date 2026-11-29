// Contrôles de l'animateur (fenêtre de l'appli) : pause, suivant/passer, son, plein écran, écran projeté, terminer.
import { useEffect, useState } from 'react';
import { T } from '../i18n';
import { appli } from '../lib/appli';
import { couperSon, sonCoupe } from '../lib/sons';
import { BoutonPleinEcran } from '../composants/PleinEcran';
import { Confirmation } from '../composants/Modale';
import type { PropsEcran } from './Ecran';
import { Icone } from '../composants/Icone';
import { PLAYLISTS, DUREES_AUTO } from '@kapout/shared';
import { useRestant } from '../lib/horloge';

export function Controles({ vue, socket, projectionOuverte, onAccueil }: PropsEcran) {
  const [muet, setMuet] = useState(sonCoupe());
  const [confirmer, setConfirmer] = useState(false);
  const p = vue.phase;
  const auto = (p === 'resultats' || p === 'classement') && !vue.pause ? vue.finPhase : null;
  const restantAuto = useRestant(auto);

  // raccourcis clavier : Espace / Entrée = suivant, P = pause
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); principal()?.(); }
      else if (e.key.toLowerCase() === 'p') socket.emit('hote:pause', !vue.pause);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const principalTexte = (): string | null => {
    switch (p) {
      case 'lobby': return T.ecran.demarrer;
      case 'annonce': return vue.question?.type === 'diapo' ? T.ecran.suivant : T.ecran.passer;
      case 'video': return T.ecran.passerVideo;
      case 'reponses': return T.ecran.passer;
      case 'resultats': return vue.mode === 'plateau' ? T.plateau.titre : vue.derniereQuestion ? T.ecran.podium : T.ecran.classement;
      case 'classement': return T.ecran.suivant;
      default: return null;
    }
  };
  function principal(): (() => void) | null {
    if (p === 'lobby') return vue.joueurs.length ? () => socket.emit('hote:demarrer') : null;
    if (p === 'annonce' && vue.question?.type === 'diapo') return () => socket.emit('hote:suivant');
    if (p === 'annonce' || p === 'video' || p === 'reponses') return () => socket.emit('hote:passer');
    if (p === 'resultats' || p === 'classement') return () => socket.emit('hote:suivant');
    return null;
  }
  const texte = principalTexte();
  const action = principal();
  const pausable = ['annonce', 'reponses', 'resultats', 'classement'].includes(p);
  const enCours = p !== 'lobby' && p !== 'podium' && p !== 'fin';

  return (
    <>
      <div className="relative z-40 flex h-[60px] shrink-0 items-center gap-2 bg-black/40 px-3">
        <button className="btn btn-noir !px-3 !py-2 text-sm" onClick={onAccueil} title={T.commun.retour}><Icone nom="maison" /></button>
        {appli() && (
          <button className={'btn !px-3 !py-2 text-sm ' + (projectionOuverte ? 'btn-blanc' : 'btn-noir')} onClick={() => (projectionOuverte ? appli()!.projection.fermer() : appli()!.projection.ouvrir())}
            title={projectionOuverte ? T.ecran.fermerProjection : T.ecran.projection}>
            <Icone nom="ecran" /> {T.ecran.projection}
          </button>
        )}
        <button className="btn btn-noir !px-3 !py-2 text-sm" onClick={() => { couperSon(!muet); setMuet(!muet); }} title={muet ? T.ecran.remettreSon : T.ecran.couperSon}>{muet ? <Icone nom="muet" /> : <Icone nom="son" />}</button>
        {p === 'lobby' && (
          <>
            <button className={'btn !px-3 !py-2 text-sm ' + (vue.options.musique ? 'btn-noir' : 'btn-gris')} onClick={() => socket.emit('hote:options', { musique: !vue.options.musique })}><Icone nom="musique" /> {T.ecran.musique}</button>
            {vue.options.musique && (
              <div className="flex items-stretch bg-black/40 p-1" role="group" aria-label={T.ecran.playlist}>
                {PLAYLISTS.map((l) => (
                  <button key={l} className={'px-2.5 py-1 text-xs font-black uppercase tracking-wide ' + ((vue.options.playlist || 'melange') === l ? 'bg-white text-k-violet' : 'text-white/80 hover:bg-white/10')}
                    title={T.ecran.playlistAide} onClick={() => { socket.emit('hote:options', { playlist: l }); }}>
                    {T.ecran.playlists[l]}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <BoutonPleinEcran />
        <div className="flex-1" />
        {p === 'lobby' && (
          <>
            {vue.mode === 'classique' && (
              <label className="flex items-center gap-2 rounded-lg bg-black/40 px-3 py-2 text-sm font-bold">
                <input type="checkbox" checked={vue.options.questionsAleatoires} onChange={(e) => socket.emit('hote:options', { questionsAleatoires: e.target.checked })} /> {T.ecran.questionsAleatoires}
              </label>
            )}
            <label className="flex items-center gap-2 rounded-lg bg-black/40 px-3 py-2 text-sm font-bold" title={T.ecran.reponsesAleatoiresAide}>
              <input type="checkbox" checked={vue.options.reponsesAleatoires} onChange={(e) => socket.emit('hote:options', { reponsesAleatoires: e.target.checked })} /> {T.ecran.reponsesAleatoires}
            </label>
            {vue.equipes && <button className="btn btn-noir !py-2 text-sm" onClick={() => socket.emit('hote:melangerEquipes')}>{T.ecran.melangerEquipes}</button>}
          </>
        )}
        {p !== 'podium' && p !== 'fin' && (
          <div className="flex items-center gap-1 rounded-lg bg-black/40 px-2 py-1.5 text-sm font-bold" title={T.ecran.enchainementAide}>
            <label className="flex items-center gap-2 px-1">
              <input type="checkbox" checked={vue.options.enchainementAuto} onChange={(e) => socket.emit('hote:options', { enchainementAuto: e.target.checked })} /> {T.ecran.enchainementAuto}
            </label>
            {vue.options.enchainementAuto && (
              <select className="bg-black/40 px-1 py-0.5 text-sm font-black text-white" value={vue.options.dureeAuto}
                onChange={(e) => socket.emit('hote:options', { dureeAuto: Number(e.target.value) })} aria-label={T.ecran.dureeAuto}>
                {DUREES_AUTO.map((d) => <option key={d} value={d} className="text-black">{T.ecran.secondes(d)}</option>)}
              </select>
            )}
          </div>
        )}
        {vue.question?.type === 'blindtest' && (p === 'reponses' || p === 'resultats') && (
          <button className="btn btn-noir !py-2 text-sm" onClick={() => socket.emit('hote:rejouerExtrait')} title={T.blindtest.rejouer}><Icone nom="rejouer" /> {T.blindtest.rejouer}</button>
        )}
        {pausable && <button className="btn btn-noir !py-2" onClick={() => socket.emit('hote:pause', !vue.pause)}>{vue.pause ? <><Icone nom="lecture" /> {T.ecran.reprendre}</> : <><Icone nom="pause" /> {T.ecran.pause}</>}</button>}
        {enCours && <button className="btn btn-noir !py-2 text-sm" onClick={() => setConfirmer(true)}>{T.ecran.terminer}</button>}
        {texte && (
          <button className="btn btn-blanc !py-2 px-8 text-lg" disabled={!action} onClick={() => action?.()} title={p === 'lobby' && !vue.joueurs.length ? T.ecran.pasDeJoueur : undefined}>
            {texte}{restantAuto != null ? ` (${Math.ceil(restantAuto / 1000)})` : ''}
          </button>
        )}
      </div>
      <Confirmation ouverte={confirmer} texte={T.ecran.confirmerTerminer} onNon={() => setConfirmer(false)} onOui={() => { setConfirmer(false); socket.emit('hote:terminer'); }} />
    </>
  );
}
