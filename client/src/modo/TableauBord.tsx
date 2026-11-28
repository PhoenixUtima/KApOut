// Tableau de bord : liste des quiz (recherche, jouer, modifier, dupliquer, exporter, supprimer, importer)
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { QuizResume } from '@kapout/shared';
import { api, urlMedia } from '../lib/api';
import { appli } from '../lib/appli';
import { T, erreur as texteErreur } from '../i18n';
import { Confirmation } from '../composants/Modale';
import { Icone } from '../composants/Icone';

interface Props { onModifier: (id: string) => void; onJouer: (id: string) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void }

const DEGRADES = ['linear-gradient(135deg,#46178f,#864cbf)', 'linear-gradient(135deg,#1368ce,#46178f)', 'linear-gradient(135deg,#e21b3c,#864cbf)', 'linear-gradient(135deg,#26890c,#1368ce)', 'linear-gradient(135deg,#d89e00,#e21b3c)'];

export function TableauBord({ onModifier, onJouer, notifier }: Props) {
  const [liste, setListe] = useState<QuizResume[] | null>(null);
  const [recherche, setRecherche] = useState('');
  const [aSupprimer, setASupprimer] = useState<QuizResume | null>(null);
  const [survolDepot, setSurvolDepot] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  const charger = () => api<QuizResume[]>('/quiz').then(setListe).catch((e) => notifier(texteErreur(e.message), 'erreur'));
  useEffect(() => { charger(); }, []); // eslint-disable-line

  const filtres = useMemo(() => {
    const r = recherche.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!liste) return [];
    if (!r) return liste;
    return liste.filter((q) => (q.titre + ' ' + q.description).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(r));
  }, [liste, recherche]);

  async function creer(mode: 'classique' | 'plateau') {
    const q = await api('/quiz', { corps: { titre: mode === 'plateau' ? 'Nouveau jeu de plateau' : 'Nouveau quiz', mode } });
    onModifier(q.id);
  }
  async function importer(fichiers: FileList | File[]) {
    for (const f of Array.from(fichiers)) {
      try {
        const json = JSON.parse(await f.text());
        await api('/quiz/importer', { corps: json });
        notifier(T.modo.importe);
      } catch (e: any) { notifier(f.name + ' : ' + texteErreur(e?.message), 'erreur'); }
    }
    charger();
  }
  const action = async (fn: () => Promise<unknown>, msg?: string) => {
    try { await fn(); if (msg) notifier(msg); charger(); } catch (e: any) { notifier(texteErreur(e?.message), 'erreur'); }
  };

  return (
    <div className="defile relative h-full overflow-auto"
      onDragOver={(e) => { e.preventDefault(); setSurvolDepot(true); }} onDragLeave={() => setSurvolDepot(false)}
      onDrop={(e) => { e.preventDefault(); setSurvolDepot(false); if (e.dataTransfer.files.length) importer(e.dataTransfer.files); }}>
      <div className="mx-auto max-w-6xl px-6 py-6">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <h1 className="mr-auto whitespace-nowrap text-3xl font-black text-k-violet">{T.modo.mesQuiz}</h1>
          <input className="champ !w-56" placeholder={T.modo.rechercher} value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          <button className="btn btn-gris" onClick={() => fichier.current?.click()}><Icone nom="importer" /> {T.modo.importer}</button>
          {appli() && <button className="btn btn-gris" title={T.modo.ouvrirDossier} onClick={() => appli()!.donnees.ouvrir()}><Icone nom="dossier" /></button>}
          <button className="btn btn-violet" onClick={() => creer('plateau')}><Icone nom="de" /> {T.modo.nouveauPlateau}</button>
          <button className="btn btn-vert" onClick={() => creer('classique')}>＋ {T.modo.nouveauQuiz}</button>
          <input ref={fichier} type="file" accept=".json,application/json" multiple hidden onChange={(e) => { if (e.target.files) importer(e.target.files); e.target.value = ''; }} />
        </div>

        {liste && !liste.length && (
          <div className="carte flex flex-col items-center gap-4 p-12 text-center">
            <div className="text-6xl text-k-violet"><Icone nom="cible" taille="1em" /></div>
            <p className="text-xl font-black">{T.modo.aucunQuiz}</p>
            <p className="text-sm font-bold text-gray-500">{T.modo.importerAide}</p>
          </div>
        )}
        {liste && liste.length > 0 && !filtres.length && <p className="font-bold text-gray-500">{T.modo.aucunResultat}</p>}

        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
          {filtres.map((q, i) => (
            <motion.div key={q.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3) }}
              className="carte group flex flex-col overflow-hidden">
              <button className="relative aspect-video w-full overflow-hidden" onClick={() => onModifier(q.id)} style={{ background: DEGRADES[i % DEGRADES.length] }}>
                {q.couverture ? <img src={urlMedia(q.couverture)} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                  : <span className="flex h-full items-center justify-center p-4 text-2xl font-black text-white texte-ombre">{q.titre}</span>}
                <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs font-black text-white">{q.mode === 'plateau' ? <><Icone nom="de" className="mr-1 align-[-0.15em]" />{T.modo.modePlateau}</> : T.modo.modeClassique}</span>
                <span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs font-black text-white">{T.modo.questions(q.nbQuestions)}</span>
              </button>
              <div className="flex flex-1 flex-col p-3">
                <h3 className="truncate text-lg font-black" title={q.titre}>{q.titre}</h3>
                <p className="mb-3 line-clamp-2 min-h-[2.5em] text-sm text-gray-500">{q.description || ' '}</p>
                <div className="mt-auto flex items-center gap-1.5">
                  <button className="btn btn-violet min-w-0 flex-1 whitespace-nowrap !px-2 !py-2" onClick={() => onJouer(q.id)}>▶ {T.modo.jouer}</button>
                  <button className="btn btn-gris !px-2.5 !py-2" title={T.modo.modifier} onClick={() => onModifier(q.id)}><Icone nom="crayon" /></button>
                  <button className="btn btn-gris !px-2.5 !py-2" title={T.commun.dupliquer} onClick={() => action(() => api(`/quiz/${q.id}/dupliquer`, { corps: {} }))}>⧉</button>
                  <button className="btn btn-gris !px-2.5 !py-2" title={T.modo.exporter} onClick={() => action(() => api(`/quiz/${q.id}/exporter`, { corps: {} }), T.modo.exporte)}><Icone nom="exporter" /></button>
                  <button className="btn btn-gris !px-2.5 !py-2 hover:!bg-[#ffd6dd]" title={T.commun.supprimer} onClick={() => setASupprimer(q)}><Icone nom="corbeille" /></button>
                </div>
                <p className="mt-2 text-xs font-bold text-gray-400">{T.modo.modifie} {new Date(q.modifie).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
      {survolDepot && <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-8 border-dashed border-k-violet bg-k-violet/20 text-3xl font-black text-k-violet">{T.modo.importerAide}</div>}
      <Confirmation ouverte={!!aSupprimer} texte={aSupprimer ? T.modo.supprimerQuiz(aSupprimer.titre) : ''} onNon={() => setASupprimer(null)}
        onOui={() => { const q = aSupprimer!; setASupprimer(null); action(() => api(`/quiz/${q.id}`, { methode: 'DELETE' })); }} />
    </div>
  );
}
