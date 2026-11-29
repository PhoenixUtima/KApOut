// Mises à jour en un clic : bandeau au démarrage (fenêtre de l'animateur) et section des Paramètres.
// L'état est partagé (une seule vérification, un seul téléchargement).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { appli, type InfoMaj, type EtatMaj } from '../lib/appli';
import { T } from '../i18n';
import { Icone } from './Icone';
import { Confirmation } from './Modale';

let info: InfoMaj | null = null;
let etat: EtatMaj = { etape: 'repos' };
let verification = false;
let ecoute = false;
const abonnes = new Set<() => void>();
const prevenir = () => { instantane = { info, etat, verification }; abonnes.forEach((f) => f()); };
let instantane: { info: InfoMaj | null; etat: EtatMaj; verification: boolean } = { info, etat, verification };

export async function verifierMaj() {
  const a = appli();
  if (!a?.majs || verification) return;
  verification = true; prevenir();
  try { info = await a.majs.verifier(); } catch { info = null; }
  verification = false; prevenir();
}

async function installer() {
  const a = appli();
  if (!a?.majs) return;
  if (!ecoute) { ecoute = true; a.majs.surEtat((e) => { etat = e; prevenir(); }); }
  etat = { etape: 'telechargement', progression: 0 }; prevenir();
  const ok = await a.majs.installer();
  if (!ok && etat.etape !== 'erreur') { etat = { etape: 'erreur', erreur: 'preparation' }; prevenir(); }
}

function useMaj() {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => { abonnes.delete(f); }; }, () => instantane);
}

const texteErreur = (e?: string) => T.majs.erreurs[e || ''] || e || '';

function Avancement({ e }: { e: EtatMaj }) {
  if (e.etape === 'repos') return null;
  if (e.etape === 'erreur') return <span className="font-bold text-[#e21b3c]">{T.majs.erreur(texteErreur(e.erreur))}</span>;
  const texte = e.etape === 'telechargement' ? T.majs.telechargement(e.progression ?? 0) : e.etape === 'pret' ? T.majs.pret : T.majs.verificationFichier;
  return (
    <span className="flex min-w-48 flex-col gap-1 font-bold">
      {texte}
      {e.etape === 'telechargement' && <span className="block h-2 w-full bg-black/15"><span className="block h-full bg-k-violet transition-[width]" style={{ width: `${e.progression ?? 0}%` }} /></span>}
    </span>
  );
}

/** bandeau en haut de l'accueil quand une nouvelle version existe (vérification automatique au démarrage) */
export function BandeauMaj() {
  const { info: i, etat: e } = useMaj();
  const [ignore, setIgnore] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  useEffect(() => {
    const a = appli();
    if (!a?.majs || info) return;
    a.params.get().then((p) => { if (p.majsAuto !== false && p.appli) verifierMaj(); }).catch(() => {});
  }, []);
  if (!i || i.etat !== 'disponible' || (ignore && e.etape === 'repos')) return null;
  const occupe = e.etape !== 'repos' && e.etape !== 'erreur';
  return (
    <div className="flex items-center gap-3 bg-[#1368ce] px-5 py-2 font-bold text-white">
      <Icone nom="importer" />
      <span>{T.majs.bandeau(i.version!)}</span>
      <div className="flex-1" />
      <Avancement e={e} />
      {!occupe && <button className="btn btn-blanc !py-1.5 text-sm" onClick={() => setConfirmer(true)}>{T.majs.installer}</button>}
      {!occupe && <button className="btn btn-noir !py-1.5 text-sm" onClick={() => setIgnore(true)}>{T.majs.plusTard}</button>}
      <Confirmation ouverte={confirmer} danger={false} texte={T.majs.confirmer(i.version!)} onNon={() => setConfirmer(false)} onOui={() => { setConfirmer(false); installer(); }} />
    </div>
  );
}

/** section « Mises à jour » des Paramètres */
export function PanneauMaj({ auto, onAuto }: { auto: boolean; onAuto: (v: boolean) => void }) {
  const { info: i, etat: e, verification: v } = useMaj();
  const [confirmer, setConfirmer] = useState(false);
  const [vu, setVu] = useState(false);
  const a = appli();
  if (!a?.majs) return <p className="text-sm font-bold text-gray-500">{T.majs.horsAppli}</p>;
  if (i?.etat === 'sources') return <p className="text-sm font-bold text-gray-500">{T.majs.sources}</p>;
  const occupe = e.etape !== 'repos' && e.etape !== 'erreur';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-gris !py-2 text-sm" disabled={v || occupe} onClick={() => { setVu(true); verifierMaj(); }}>
          <Icone nom="rejouer" /> {v ? T.majs.verification : T.majs.verifier}
        </button>
        {i?.etat === 'disponible' && !occupe && <button className="btn btn-violet !py-2 text-sm" onClick={() => setConfirmer(true)}><Icone nom="importer" /> {T.majs.installer}</button>}
        <Avancement e={e} />
      </div>
      {i && vu && !v && i.etat === 'aJour' && <p className="text-sm font-bold text-[#26890c]"><Icone nom="coche" className="mr-1 align-[-0.15em]" />{T.majs.aJour(i.actuelle)}</p>}
      {i && !v && i.etat === 'erreur' && <p className="text-sm font-bold text-[#e21b3c]">{T.majs.erreur(texteErreur(i.erreur))}</p>}
      {i?.etat === 'disponible' && (
        <div className="border-l-4 border-k-violet bg-k-violet/5 px-3 py-2">
          <p className="font-black">{T.majs.disponible(i.version!)}</p>
          {i.notes && <><p className="mt-1 text-xs font-black uppercase text-gray-500">{T.majs.notes}</p><p className="defile max-h-40 overflow-y-auto whitespace-pre-line text-sm font-medium">{i.notes}</p></>}
        </div>
      )}
      <label className="flex cursor-pointer items-center gap-2 text-sm font-bold"><input type="checkbox" checked={auto} onChange={(x) => onAuto(x.target.checked)} /> {T.majs.auto}</label>
      <p className="text-xs font-bold text-gray-400">{T.majs.sauvegarde}</p>
      {i?.etat === 'disponible' && <Confirmation ouverte={confirmer} danger={false} texte={T.majs.confirmer(i.version!)} onNon={() => setConfirmer(false)} onOui={() => { setConfirmer(false); installer(); }} />}
    </div>
  );
}
