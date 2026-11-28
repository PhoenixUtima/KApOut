// Rapports des parties jouées : liste, détail par question / par joueur, CSV pour Excel.
import { useEffect, useState } from 'react';
import type { Rapport, RapportResume } from '@kapout/shared';
import { api } from '../lib/api';
import { appli } from '../lib/appli';
import { T, erreur as texteErreur } from '../i18n';
import { Confirmation } from '../composants/Modale';
import { Icone } from '../composants/Icone';

interface Props { fichier?: string; notifier: (t: string, type?: 'ok' | 'erreur') => void }

const date = (t: number) => new Date(t).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const pc = (x: number | null) => (x == null ? '—' : Math.round(x) + ' %');
function texteReponse(r: unknown): string {
  if (r == null) return '—';
  if (Array.isArray(r)) return r.join(', ');
  if (typeof r === 'object') return JSON.stringify(r);
  return String(r);
}

export function Rapports({ fichier, notifier }: Props) {
  const [liste, setListe] = useState<RapportResume[] | null>(null);
  const [choisi, setChoisi] = useState<string | undefined>(fichier);
  const [rapport, setRapport] = useState<Rapport | null>(null);
  const [vue, setVue] = useState<'questions' | 'joueurs'>('questions');
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [aSupprimer, setASupprimer] = useState(false);

  const charger = () => api<RapportResume[]>('/rapports').then((l) => { setListe(l); if (!choisi && l.length) setChoisi(l[0].fichier); }).catch(() => setListe([]));
  useEffect(() => { charger(); }, []); // eslint-disable-line
  useEffect(() => {
    setRapport(null); setOuverte(null);
    if (choisi) api<Rapport>(`/rapports/${encodeURIComponent(choisi)}`).then(setRapport).catch((e) => notifier(texteErreur(e.message), 'erreur'));
  }, [choisi]); // eslint-disable-line

  const csv = (ouvrir: boolean) => api(`/rapports/${encodeURIComponent(choisi!)}/csv`, { corps: { ouvrir } }).catch((e) => notifier(texteErreur(e.message), 'erreur'));
  const reussite = rapport ? (() => { const t = rapport.questions.filter((q) => q.tauxReussite != null); return t.length ? t.reduce((s, q) => s + q.tauxReussite!, 0) / t.length : null; })() : null;

  return (
    <div className="flex h-full">
      <aside className="defile w-80 shrink-0 overflow-y-auto border-r border-gray-200 bg-white p-3">
        <h2 className="mb-3 px-2 text-xl font-black text-k-violet">{T.rapports.titre}</h2>
        {liste && !liste.length && <p className="px-2 font-bold text-gray-500">{T.rapports.aucun}</p>}
        {liste?.map((r) => (
          <button key={r.fichier} onClick={() => setChoisi(r.fichier)} className={'mb-1 w-full rounded-lg p-3 text-left ' + (choisi === r.fichier ? 'bg-k-violet text-white' : 'hover:bg-gray-100')}>
            <div className="truncate font-black">{r.mode === 'plateau' ? <Icone nom="de" className="mr-1.5 align-[-0.15em]" /> : null}{r.quizTitre}</div>
            <div className="text-xs font-bold opacity-75">{date(r.debut)} · {T.rapports.joueurs(r.nbJoueurs)}</div>
          </button>
        ))}
      </aside>

      <section className="defile min-w-0 flex-1 overflow-y-auto p-6">
        {rapport && (
          <div className="mx-auto max-w-5xl">
            <div className="mb-5 flex flex-wrap items-start gap-3">
              <div className="mr-auto">
                <h1 className="text-3xl font-black">{rapport.quizTitre}</h1>
                <p className="font-bold text-gray-500">{date(rapport.debut)} · PIN {rapport.pin} · {T.rapports.joueurs(rapport.joueurs.length)}</p>
              </div>
              <button className="btn btn-vert !py-2" onClick={() => csv(true)}><Icone nom="stats" /> {T.rapports.exporterCsv}</button>
              {appli() && <button className="btn btn-gris !py-2" onClick={() => csv(false)}><Icone nom="dossier" /> {T.rapports.montrerCsv}</button>}
              <button className="btn btn-gris !py-2" onClick={() => setASupprimer(true)} title={T.commun.supprimer}><Icone nom="corbeille" /></button>
            </div>

            <div className="mb-5 grid grid-cols-3 gap-4">
              <Stat titre={T.rapports.reussite} valeur={pc(reussite)} />
              <Stat titre={T.rapports.joueur + 's'} valeur={String(rapport.joueurs.length)} />
              <Stat titre={T.modo.questions(rapport.questions.length).replace(/^\d+ /, '').replace(/^./, (c) => c.toUpperCase())} valeur={String(rapport.questions.length)} />
            </div>

            {rapport.equipes?.length ? (
              <div className="carte mb-5 p-4">
                <div className="mb-2 font-black">{T.rapports.equipe}s</div>
                <div className="flex flex-wrap gap-3">
                  {rapport.equipes.map((e, i) => <span key={i} className="rounded-lg bg-gray-100 px-3 py-1 font-bold">{i + 1}. {e.nom} · {e.score} {T.commun.pts}{e.position != null ? ` · ${T.plateau.caseN(e.position + 1)}` : ''}</span>)}
                </div>
              </div>
            ) : null}

            <div className="mb-3 flex rounded-lg bg-gray-200 p-1 w-fit">
              {(['questions', 'joueurs'] as const).map((v) => (
                <button key={v} onClick={() => setVue(v)} className={'rounded-md px-4 py-1.5 font-black ' + (vue === v ? 'bg-white text-k-violet shadow' : 'text-gray-600')}>{v === 'questions' ? T.rapports.parQuestion : T.rapports.parJoueur}</button>
              ))}
            </div>

            {vue === 'joueurs' ? (
              <table className="carte w-full overflow-hidden text-left">
                <thead className="bg-gray-100 text-sm"><tr><th className="p-3">{T.rapports.rang}</th><th>{T.rapports.joueur}</th>{rapport.equipes?.length ? <th>{T.rapports.equipe}</th> : null}<th>{T.rapports.score}</th><th className="pr-3">{T.rapports.bonnes}</th></tr></thead>
                <tbody>
                  {rapport.joueurs.map((j) => (
                    <tr key={j.pseudo} className="border-t border-gray-100 font-bold">
                      <td className="p-3">{j.rang}</td><td>{j.pseudo}</td>{rapport.equipes?.length ? <td>{j.equipe || '—'}</td> : null}<td>{j.score}</td><td className="pr-3">{j.bonnes} / {j.repondues}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex flex-col gap-2">
                {rapport.questions.map((q, i) => (
                  <div key={i} className="carte overflow-hidden">
                    <button className="flex w-full items-center gap-3 p-3 text-left" onClick={() => setOuverte(ouverte === i ? null : i)}>
                      <span className="w-8 font-black text-gray-400">{q.index}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-black">{q.texte}</span><span className="text-xs font-bold text-gray-500">{T.types[q.type]} · {T.rapports.nbReponses(q.nbReponses)}</span></span>
                      {q.tauxReussite != null && (
                        <span className="flex w-40 items-center gap-2">
                          <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-200"><span className="block h-full rounded-full" style={{ width: pc(q.tauxReussite), background: q.tauxReussite >= 50 ? '#26890c' : '#e21b3c' }} /></span>
                          <span className="w-12 text-right text-sm font-black">{pc(q.tauxReussite)}</span>
                        </span>
                      )}
                      <span className="text-gray-400">{ouverte === i ? '▲' : '▼'}</span>
                    </button>
                    {ouverte === i && (
                      <table className="w-full border-t border-gray-100 text-left text-sm">
                        <thead className="bg-gray-50"><tr><th className="p-2 pl-11">{T.rapports.joueur}</th><th>{T.rapports.reponse}</th><th>{T.rapports.temps}</th><th className="pr-3">{T.commun.pts}</th></tr></thead>
                        <tbody>
                          {q.reponses.map((r, k) => (
                            <tr key={k} className="border-t border-gray-50 font-bold">
                              <td className="p-2 pl-11">{r.correcte === true ? <Icone nom="coche" className="mr-1.5 text-[#26890c]" /> : r.correcte === false ? <Icone nom="croix" className="mr-1.5 text-[#e21b3c]" /> : null}{r.joueur}</td>
                              <td className="max-w-80 truncate">{texteReponse(r.reponse)}</td>
                              <td>{r.tempsMs != null ? (r.tempsMs / 1000).toFixed(1) + ' s' : '—'}</td>
                              <td className="pr-3">{r.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
      <Confirmation ouverte={aSupprimer} texte={T.rapports.supprimer} onNon={() => setASupprimer(false)}
        onOui={async () => { setASupprimer(false); await api(`/rapports/${encodeURIComponent(choisi!)}`, { methode: 'DELETE' }).catch(() => {}); setChoisi(undefined); setRapport(null); charger(); }} />
    </div>
  );
}

function Stat({ titre, valeur }: { titre: string; valeur: string }) {
  return <div className="carte p-4"><div className="text-sm font-black text-gray-500">{titre}</div><div className="text-3xl font-black text-k-violet">{valeur}</div></div>;
}
