// Vérification d'un quiz existant par l'IA : doublons + faits / bonne réponse / orthographe / niveau.
// Rien n'est changé tant que l'animateur n'a pas choisi les corrections et suppressions à appliquer.
import { useMemo, useState } from 'react';
import { trouverDoublons, type Question, type Quiz } from '@kapout/shared';
import { api } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Modale } from '../composants/Modale';
import { Icone } from '../composants/Icone';

type Statut = 'ok' | 'corrigee' | 'douteuse' | 'echec';
interface Resultat { id: string; statut: Statut; remarque: string; correction: Question | null }
interface Props { ouverte: boolean; onFermer: () => void; quiz: Quiz; modifier: (f: (q: Quiz) => Quiz) => void; onParametres: () => void; notifier: (t: string, type?: 'ok' | 'erreur') => void }

/** réponses d'une question, la bonne en vert */
function Reponses({ q }: { q: Question }) {
  return (
    <div className="text-sm text-gray-600">
      {q.reponses?.map((r, k) => <span key={k} className={'mr-3 ' + (r.correcte ? 'font-black text-[#26890c]' : '')}>{r.correcte ? '✓ ' : ''}{r.texte}</span>)}
      {q.acceptees && <span className="font-black text-[#26890c]">✓ {q.acceptees.join(' / ')}</span>}
      {q.curseur && <span className="font-black text-[#26890c]">✓ {q.curseur.bonne} {q.curseur.unite} ({q.curseur.min}–{q.curseur.max})</span>}
      {q.elements && <span>{q.elements.join(' → ')}</span>}
    </div>
  );
}

export function ModaleVerif({ ouverte, onFermer, quiz, modifier, onParametres, notifier }: Props) {
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  const [resultats, setResultats] = useState<Resultat[] | null>(null);
  const [instances, setInstances] = useState<string[]>([]);
  const [appliquer, setAppliquer] = useState<Set<string>>(new Set());   // corrections acceptées
  const [supprimer, setSupprimer] = useState<Set<string>>(new Set());   // questions à retirer

  const qs = quiz.questions;
  const aVerifier = qs.filter((q) => q.texte.trim() && q.type !== 'diapo' && q.type !== 'nuage').length;
  const numero = useMemo(() => new Map(qs.map((q, i) => [q.id, i + 1])), [qs]);
  const doublons = useMemo(() => {
    const d = trouverDoublons(qs);
    return new Map([...d.entries()].map(([i, k]) => [qs[i].id, typeof k === 'number' ? k + 1 : 0]));
  }, [qs]);

  async function lancer() {
    setOccupe(true); setErr(''); setResultats(null);
    try {
      const r = await api<{ resultats: Resultat[]; instances: string[] }>('/ia/verifier', { corps: quiz });
      setResultats(r.resultats); setInstances(r.instances || []);
      setAppliquer(new Set(r.resultats.filter((x) => x.correction && x.statut === 'corrigee').map((x) => x.id)));
      setSupprimer(new Set());
    } catch (e: any) { setErr(texteErreur(e?.message)); }
    finally { setOccupe(false); }
  }
  const fermer = () => { setResultats(null); setErr(''); onFermer(); };
  const basculer = (s: Set<string>, set: (s: Set<string>) => void, id: string) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); set(n); };

  function valider() {
    const corr = new Map((resultats || []).filter((r) => r.correction && appliquer.has(r.id) && !supprimer.has(r.id)).map((r) => [r.id, r.correction!]));
    const nbC = corr.size, nbS = supprimer.size;
    modifier((z) => {
      let questions = z.questions.filter((q) => !supprimer.has(q.id)).map((q) => corr.get(q.id) || q);
      if (!questions.length) questions = z.questions.slice(0, 1);
      // une case de plateau attachée à une question supprimée repasse « au hasard »
      const plateau = z.plateau && { ...z.plateau, cases: z.plateau.cases.map((c) => (c.questionId && supprimer.has(c.questionId) ? { ...c, questionId: null } : c)) };
      return { ...z, questions, plateau };
    });
    notifier(T.verif.applique(nbC, nbS));
    fermer();
  }

  // à afficher : ce qui a une remarque (corrigée, douteuse, doublon, non vérifiée) ; les questions sans souci sont juste comptées
  const parId = new Map((resultats || []).map((r) => [r.id, r]));
  const aVoir = resultats ? qs.filter((q) => { const r = parId.get(q.id); return doublons.has(q.id) || (r && r.statut !== 'ok'); }) : [];
  const sansSouci = resultats ? resultats.filter((r) => r.statut === 'ok' && !doublons.has(r.id)).length : 0;
  const couleur: Record<Statut, string> = { ok: 'text-[#26890c]', corrigee: 'text-[#7a5a00]', douteuse: 'text-[#b0102a]', echec: 'text-gray-500' };

  return (
    <Modale ouverte={ouverte} onFermer={fermer} largeur={760} titre={T.verif.titre}>
      {!resultats ? (
        <div className="flex flex-col gap-4">
          <p className="font-bold text-gray-600">{T.verif.intro(aVerifier)}</p>
          {doublons.size > 0 && <p className="rounded-lg bg-[#ffe3e7] px-3 py-2 text-sm font-bold text-[#b0102a]"><Icone nom="alerte" className="mr-1.5 align-[-0.15em]" />{T.verif.doublonsTrouves(doublons.size)}</p>}
          <p className="text-sm font-bold text-gray-400">{T.verif.quota(Math.ceil(aVerifier / 20))}</p>
          {err && (
            <div className="rounded-lg bg-[#ffe3e7] px-3 py-2 text-sm font-bold text-[#b0102a]">
              {err}{' '}
              {/cl[ée]/i.test(err) && <button className="underline" onClick={() => { fermer(); onParametres(); }}>{T.ia.allerParametres}</button>}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn btn-gris" onClick={fermer}>{T.commun.annuler}</button>
            <button className="btn btn-violet" disabled={occupe || !aVerifier} onClick={lancer}>
              {occupe ? <><span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white align-[-0.15em]" /> {T.verif.enCours}</> : <><Icone nom="bouclier" /> {T.verif.lancer}</>}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-bold text-gray-500">
            {T.verif.bilan(resultats.filter((r) => r.statut === 'corrigee').length, resultats.filter((r) => r.statut === 'douteuse').length, doublons.size, sansSouci)}
            {instances.length > 0 && ` · ${instances.join(', ')}`}
          </p>
          {!aVoir.length && <p className="rounded-lg bg-[#e3f6dc] px-3 py-3 text-center font-black text-[#26890c]">✓ {T.verif.toutBon}</p>}
          <div className="defile flex max-h-[55vh] flex-col gap-2 overflow-y-auto pr-1">
            {aVoir.map((q) => {
              const r = parId.get(q.id);
              const dbl = doublons.get(q.id);
              const sup = supprimer.has(q.id);
              return (
                <div key={q.id} className={'rounded-lg border-2 p-3 ' + (sup ? 'border-gray-200 opacity-50' : 'border-gray-200')}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-black text-gray-500">
                    <span>{T.verif.questionN(numero.get(q.id) || 0)} · {T.types[q.type]}</span>
                    {r && r.statut !== 'ok' && <span className={couleur[r.statut]}>{T.verif.statut[r.statut]}</span>}
                    {dbl != null && <span className="bg-[#e21b3c] px-1.5 text-white">{T.ia.doublonDe(dbl)}</span>}
                  </div>
                  {r?.remarque && <div className="mb-1 text-xs font-bold italic text-gray-500">{r.remarque}</div>}
                  {r?.correction ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="bg-gray-50 p-2"><div className="text-[11px] font-black uppercase text-gray-400">{T.verif.avant}</div><div className="font-black">{q.texte}</div><Reponses q={q} /></div>
                      <div className="bg-[#fff8e0] p-2"><div className="text-[11px] font-black uppercase text-[#7a5a00]">{T.verif.apres}</div><div className="font-black">{r.correction.texte}</div><Reponses q={r.correction} /></div>
                    </div>
                  ) : (
                    <><div className="font-black">{q.texte}</div><Reponses q={q} /></>
                  )}
                  <div className="mt-2 flex flex-wrap gap-4 text-sm font-bold">
                    {r?.correction && (
                      <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" disabled={sup} checked={appliquer.has(q.id) && !sup} onChange={() => basculer(appliquer, setAppliquer, q.id)} /> {T.verif.appliquer}</label>
                    )}
                    <label className="flex cursor-pointer items-center gap-1.5 text-[#b0102a]"><input type="checkbox" checked={sup} onChange={() => basculer(supprimer, setSupprimer, q.id)} /> {T.verif.supprimer}</label>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between gap-2">
            <button className="btn btn-gris" onClick={() => setResultats(null)}>{T.commun.retour}</button>
            <button className="btn btn-vert" disabled={!appliquer.size && !supprimer.size} onClick={valider}>
              {T.verif.valider([...appliquer].filter((id) => !supprimer.has(id)).length, supprimer.size)}
            </button>
          </div>
        </div>
      )}
    </Modale>
  );
}
