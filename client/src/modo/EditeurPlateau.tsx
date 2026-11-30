// Onglet « Plateau » de l'éditeur : taille (ou tracé du circuit pour l'objectif « points »), cases (type, question attachée,
// bonus/malus), cases au hasard, équipes, dé.
import { useEffect, useMemo, useState } from 'react';
import {
  type Quiz, type TypeCase, type ReglagePlateau, type Difficulte, DIFFICULTES, redimensionnerPlateau, COULEURS_EQUIPES, nouvelId, TYPES_CASE, estCaseQuestion,
  estCircuit, changerObjectif, QUI_REPOND_CASE, genererPlateauCircuit, casesAuHasardPlateau, conflitsEffets, corrigerConflits, CIRCUIT_MIN, CIRCUIT_MAX, TRAVERSES_MAX
} from '@kapout/shared';
import { T } from '../i18n';
import { Plateau, Losanges, COULEUR_DIFFICULTE } from '../composants/Plateau';
import { Icone } from '../composants/Icone';

interface Props { quiz: Quiz; modifier: (f: (q: Quiz) => Quiz) => void }
const TYPES: TypeCase[] = TYPES_CASE;

export function EditeurPlateau({ quiz, modifier }: Props) {
  const pl = quiz.plateau!;
  const [sel, setSel] = useState<number | null>(null);
  const maj = (f: (p: ReglagePlateau) => ReglagePlateau) => modifier((z) => ({ ...z, plateau: f(z.plateau!) }));
  const majCase = (i: number, c: Partial<ReglagePlateau['cases'][number]>) => maj((p) => ({ ...p, cases: p.cases.map((x, k) => (k === i ? { ...x, ...c } : x)) }));
  const nb = pl.cases.length;
  const c = sel != null ? pl.cases[sel] : null;
  const circuit = estCircuit(pl);
  const fixe = sel === 0 || (!circuit && sel === nb - 1);
  const tirage = { blindTest: quiz.questions.some((q) => q.type === 'blindtest') };
  const conflits = useMemo(() => conflitsEffets(pl), [pl]);
  const [cibleCases, setCibleCases] = useState(Math.max(CIRCUIT_MIN, nb));
  const [traverses, setTraverses] = useState(2);
  // quiz « points » enregistré avant les circuits : il passe en circuit (avec ses cases) à l'ouverture
  useEffect(() => { if (pl.objectif.type === 'points' && !circuit) maj((p) => changerObjectif(p, 'points', tirage)); }, [pl.objectif.type, circuit]); // eslint-disable-line
  const titreQ = (id?: string | null) => { const i = quiz.questions.findIndex((x) => x.id === id); return i < 0 ? null : `${i + 1}. ${quiz.questions[i].texte || '…'}`; };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="defile flex min-w-0 flex-1 flex-col items-center gap-3 overflow-auto bg-[#2a0f55] p-6 text-white">
        <p className="text-sm font-bold opacity-80">{T.plateauEditeur.cliquerCase}</p>
        <div className="w-full max-w-5xl">
          <Plateau colonnes={pl.colonnes} circuit={circuit ? pl.circuit : null} selection={sel} onCase={setSel} boucle={pl.objectif.type === 'tours'}
            cases={pl.cases.map((x) => ({ type: x.type, effet: x.effet, libelle: x.libelle, aQuestion: !!x.questionId, difficulte: estCaseQuestion(x.type) ? x.difficulte || 'moyen' : undefined }))} />
        </div>
      </section>

      <aside className="defile w-80 shrink-0 overflow-y-auto bg-white p-4 shadow-[-2px_0_6px_rgba(0,0,0,.06)]">
        {c && sel != null ? (
          <div className="mb-5 rounded-xl border-2 border-k-violet p-3">
            <div className="mb-2 flex items-center justify-between font-black"><span>{T.plateau.caseN(sel + 1)}</span><button className="text-gray-400" onClick={() => setSel(null)}>✕</button></div>
            <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.typeCase}</label>
            <select className="champ mb-3" disabled={fixe} value={c.type}
              onChange={(e) => { const t = e.target.value as TypeCase; majCase(sel, { type: t, effet: t === 'bonus' ? Math.abs(c.effet || 2) : t === 'malus' ? -Math.abs(c.effet || 2) : t === 'cible' ? (c.effet || -2) : undefined, qui: t === 'blindtest' ? c.qui : undefined }); }}>
              {TYPES.filter((t) => fixe || (t !== 'depart' && t !== 'arrivee')).map((t) => <option key={t} value={t}>{T.plateauEditeur.types[t]}</option>)}
            </select>
            {conflits.includes(sel) && <p className="-mt-2 mb-3 border-l-4 border-k-rouge bg-red-50 px-2 py-1 text-xs font-bold text-k-rouge">{T.plateauEditeur.conflitCase}</p>}
            {T.plateauEditeur.typesAide[c.type] && <p className="-mt-2 mb-3 text-xs font-bold text-gray-400">{T.plateauEditeur.typesAide[c.type]}</p>}
            {c.type === 'cible' && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.sens}</label>
                <div className="mb-3 grid grid-cols-2 gap-1">
                  {[1, -1].map((s) => (
                    <button key={s} type="button" onClick={() => majCase(sel, { effet: s * Math.abs(c.effet || 2) })}
                      className={'border-2 px-1 py-1.5 text-xs font-black ' + (Math.sign(c.effet || -1) === s ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 text-gray-600')}>
                      {s > 0 ? T.plateauEditeur.faitAvancer : T.plateauEditeur.faitReculer}
                    </button>
                  ))}
                </div>
              </>
            )}
            {(c.type === 'bonus' || c.type === 'malus' || c.type === 'cible') && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.effet}</label>
                <input type="number" min={1} max={20} className="champ mb-3" value={Math.abs(c.effet || 0)}
                  onChange={(e) => { const v = Math.max(1, Math.min(20, +e.target.value || 1)); majCase(sel, { effet: c.type === 'malus' || (c.type === 'cible' && (c.effet || -1) < 0) ? -v : v }); }} />
              </>
            )}
            {c.type === 'blindtest' && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.quiRepond}</label>
                <div className="mb-3 flex flex-col gap-1">
                  {QUI_REPOND_CASE.map((q) => (
                    <button key={q} type="button" onClick={() => majCase(sel, { qui: q === 'actif' ? undefined : q })}
                      className={'border-2 px-2 py-1.5 text-left text-xs font-black ' + ((c.qui || 'actif') === q ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 text-gray-600')}>
                      {T.plateauEditeur.qui[q]}
                    </button>
                  ))}
                </div>
              </>
            )}
            {c.type === 'aleatoire' && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.apparence}</label>
                <ChoixDifficulte valeur={c.difficulte || 'moyen'} onChange={(d) => majCase(sel, { difficulte: d })} />
                <p className="mb-3 mt-1 text-xs font-bold text-gray-400">{T.plateauEditeur.apparenceAide}</p>
              </>
            )}
            {estCaseQuestion(c.type) && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.difficulte}</label>
                <ChoixDifficulte valeur={c.difficulte || 'moyen'} onChange={(d) => majCase(sel, { difficulte: d })} />
                <p className="mb-3 mt-1 text-xs font-bold text-gray-400">{T.plateauEditeur.difficulteAide}</p>
              </>
            )}
            {c.type !== 'vide' && c.type !== 'cible' && c.type !== 'aleatoire' && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.question}</label>
                <select className="champ mb-3" value={c.questionId || ''} onChange={(e) => majCase(sel, { questionId: e.target.value || null })}>
                  <option value="">{T.plateauEditeur.hasard}</option>
                  {quiz.questions.map((q, i) => <option key={q.id} value={q.id}>{i + 1}. {(q.texte || '…').slice(0, 60)}</option>)}
                </select>
              </>
            )}
            <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.libelle}</label>
            <input className="champ" maxLength={40} value={c.libelle || ''} onChange={(e) => majCase(sel, { libelle: e.target.value || undefined })} />
            {c.questionId && <p className="mt-2 truncate text-xs font-bold text-gray-500"><Icone nom="question" className="mr-1 align-[-0.15em]" />{titreQ(c.questionId)}</p>}
          </div>
        ) : null}

        <Bloc titre={T.plateauEditeur.objectif}>
          <div className="flex flex-col gap-1.5">
            {(['arrivee', 'points', 'tours'] as const).map((t) => (
              <label key={t} className={'flex cursor-pointer items-center gap-2 border-2 px-2.5 py-2 text-sm font-bold ' + (pl.objectif.type === t ? 'border-k-violet bg-k-violet/5' : 'border-gray-200')}>
                <input type="radio" name="objectif" checked={pl.objectif.type === t} onChange={() => { maj((p) => changerObjectif(p, t, tirage)); setSel(null); }} />
                {T.plateauEditeur.objectifType[t]}
              </label>
            ))}
          </div>
          {pl.objectif.type === 'points' && (
            <label className="mt-2 flex items-center justify-between gap-2 text-sm font-bold">{T.plateauEditeur.pointsCible}
              <input type="number" min={100} step={500} className="champ !w-28" value={pl.objectif.points} onChange={(e) => maj((p) => ({ ...p, objectif: { ...p.objectif, points: Math.max(100, +e.target.value || 100) } }))} /></label>
          )}
          {pl.objectif.type === 'tours' && (
            <label className="mt-2 flex items-center justify-between gap-2 text-sm font-bold">{T.plateauEditeur.toursMax}
              <input type="number" min={1} max={200} className="champ !w-28" value={pl.objectif.tours} onChange={(e) => maj((p) => ({ ...p, objectif: { ...p.objectif, tours: Math.max(1, Math.min(200, +e.target.value || 1)) } }))} /></label>
          )}
          {(pl.objectif.type === 'tours' || circuit) && (
            <label className="mt-2 flex items-start gap-2 text-sm font-bold"><input type="checkbox" className="mt-0.5" checked={pl.melangerCases} onChange={(e) => maj((p) => ({ ...p, melangerCases: e.target.checked }))} />
              {circuit ? T.plateauEditeur.melangerCasesCircuit : T.plateauEditeur.melangerCases}</label>
          )}
          {!circuit && <label className="mt-2 flex items-start gap-2 text-sm font-bold"><input type="checkbox" className="mt-0.5" checked={pl.objectif.arriveeExacte} onChange={(e) => maj((p) => ({ ...p, objectif: { ...p.objectif, arriveeExacte: e.target.checked } }))} /> {T.plateauEditeur.exacte}</label>}
        </Bloc>

        {conflits.length > 0 && (
          <div className="mb-5 border-l-4 border-k-rouge bg-red-50 p-2 text-sm font-bold text-k-rouge">
            {T.plateauEditeur.conflits(conflits.length)}
            <button className="btn btn-gris mt-2 w-full !py-1.5 text-xs" onClick={() => maj((p) => ({ ...p, cases: corrigerConflits(p) }))}>{T.plateauEditeur.corriger}</button>
          </div>
        )}

        <Bloc titre={T.plateauEditeur.recompenses}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500"><th></th><th className="pb-1">{T.plateauEditeur.multiplicateur}</th><th className="pb-1">{T.plateauEditeur.casesGagnees}</th></tr></thead>
            <tbody>
              {DIFFICULTES.map((d) => (
                <tr key={d}>
                  <td className="py-1 pr-2 font-black" style={{ color: COULEUR_DIFFICULTE[d] }}><span className="mr-1.5"><Losanges d={d} taille="0.55em" /></span>{T.difficultes[d]}</td>
                  <td className="py-1 pr-2"><input type="number" min={0} max={10} step={0.5} className="champ !px-2 !py-1" value={pl.recompenses[d].points}
                    onChange={(e) => maj((p) => ({ ...p, recompenses: { ...p.recompenses, [d]: { ...p.recompenses[d], points: Math.max(0, Math.min(10, +e.target.value || 0)) } } }))} /></td>
                  <td className="py-1"><input type="number" min={0} max={20} className="champ !px-2 !py-1" value={pl.recompenses[d].cases}
                    onChange={(e) => maj((p) => ({ ...p, recompenses: { ...p.recompenses, [d]: { ...p.recompenses[d], cases: Math.max(0, Math.min(20, Math.round(+e.target.value || 0))) } } }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs font-bold text-gray-400">{T.plateauEditeur.recompensesAide}</p>
          <div className="mt-2 text-xs font-black text-gray-500">{T.plateauEditeur.toutesCases}</div>
          <div className="mt-1 flex gap-1.5">
            {DIFFICULTES.map((d) => (
              <button key={d} className="btn btn-gris flex-1 !px-1 !py-1 text-xs" onClick={() => maj((p) => ({ ...p, cases: p.cases.map((x) => (estCaseQuestion(x.type) || x.type === 'aleatoire' ? { ...x, difficulte: d } : x)) }))}>{T.difficultes[d]}</button>
            ))}
          </div>
        </Bloc>

        {circuit ? (
          <Bloc titre={T.plateauEditeur.circuit}>
            <p className="mb-2 text-xs font-bold text-gray-400">{T.plateauEditeur.circuitAide}</p>
            <label className="mb-1 block text-sm font-bold">{T.plateauEditeur.circuitCases(cibleCases)}</label>
            <input type="range" min={CIRCUIT_MIN} max={CIRCUIT_MAX} value={cibleCases} className="curseur-k clair mb-2 w-full" onChange={(e) => setCibleCases(+e.target.value)} />
            <label className="mb-1 block text-sm font-bold">{T.plateauEditeur.traverses(traverses)}</label>
            <input type="range" min={0} max={TRAVERSES_MAX} value={traverses} className="curseur-k clair mb-2 w-full" onChange={(e) => setTraverses(+e.target.value)} />
            <div className="flex flex-col gap-1.5">
              <button className="btn btn-violet !py-2 text-sm" onClick={() => { maj((p) => genererPlateauCircuit(p, { cases: cibleCases, traverses, garder: true, ...tirage })); setSel(null); }}>{T.plateauEditeur.nouveauTrace}</button>
              <button className="btn btn-gris !py-2 text-sm" onClick={() => { maj((p) => genererPlateauCircuit(p, { cases: cibleCases, traverses, garder: false, ...tirage })); setSel(null); }}>{T.plateauEditeur.toutHasard}</button>
            </div>
          </Bloc>
        ) : (
          <>
            <Bloc titre={T.plateauEditeur.taille}>
              <div className="flex items-center gap-2">
                <input type="range" min={6} max={100} value={nb} className="curseur-k clair flex-1" onChange={(e) => { maj((p) => redimensionnerPlateau(p, +e.target.value)); setSel(null); }} />
                <input type="number" min={6} max={100} className="champ !w-20" value={nb} onChange={(e) => maj((p) => redimensionnerPlateau(p, +e.target.value || 6))} />
              </div>
            </Bloc>
            <Bloc titre={T.plateauEditeur.colonnes}>
              <input type="number" min={3} max={14} className="champ" value={pl.colonnes} onChange={(e) => maj((p) => ({ ...p, colonnes: Math.max(3, Math.min(14, +e.target.value || 3)) }))} />
            </Bloc>
          </>
        )}
        <div className="mb-5 flex flex-col gap-2">
          <button className="btn btn-gris !py-2 text-sm" title={T.plateauEditeur.casesHasardAide} onClick={() => { maj((p) => casesAuHasardPlateau(p, tirage)); setSel(null); }}>{T.plateauEditeur.casesHasard}</button>
          <button className="btn btn-gris !py-2 text-sm" onClick={() => {
            let k = 0;
            maj((p) => ({ ...p, cases: p.cases.map((x) => (estCaseQuestion(x.type) && k < quiz.questions.length ? { ...x, questionId: quiz.questions[k++].id } : x)) }));
          }}>{T.plateauEditeur.remplir}</button>
          <button className="btn btn-gris !py-2 text-sm" onClick={() => maj((p) => ({ ...p, cases: p.cases.map((x) => ({ ...x, questionId: null })) }))}>{T.plateauEditeur.vider}</button>
        </div>

        <Bloc titre={T.plateauEditeur.regles}>
          <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={pl.auto} onChange={(e) => maj((p) => ({ ...p, auto: e.target.checked }))} /> {T.plateauEditeur.auto}</label>
          <p className="mt-1 text-xs font-bold text-gray-400">{T.plateauEditeur.autoAide}</p>
        </Bloc>
        <Bloc titre={T.plateauEditeur.de}>
          <label className="mb-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={pl.de.actif} onChange={(e) => maj((p) => ({ ...p, de: { ...p.de, actif: e.target.checked } }))} /> {T.plateauEditeur.de}</label>
          {pl.de.actif && (
            <label className="flex items-center gap-2 text-sm font-bold">{T.plateauEditeur.faces}
              <input type="number" min={2} max={20} className="champ !w-20" value={pl.de.faces} onChange={(e) => maj((p) => ({ ...p, de: { ...p.de, faces: Math.max(2, Math.min(20, +e.target.value || 6)) } }))} /></label>
          )}
        </Bloc>
        <Bloc titre={T.plateauEditeur.vsAdversaire}>
          <select className="champ" value={pl.vsAdversaire} onChange={(e) => maj((p) => ({ ...p, vsAdversaire: e.target.value as 'choix' | 'hasard' }))}>
            <option value="choix">{T.plateauEditeur.vsChoix}</option>
            <option value="hasard">{T.plateauEditeur.vsHasard}</option>
          </select>
          <p className="mt-1 text-xs font-bold text-gray-400">{T.plateauEditeur.vsRecul}</p>
        </Bloc>
        <Bloc titre={T.plateauEditeur.equipes}>
          <label className="mb-1 flex items-center gap-2 font-bold"><input type="checkbox" checked={pl.equipes.actif} onChange={(e) => maj((p) => ({ ...p, equipes: { ...p.equipes, actif: e.target.checked } }))} /> {T.plateauEditeur.equipes}</label>
          <p className="mb-2 text-xs font-bold text-gray-400">{T.plateauEditeur.equipesAide}</p>
          {pl.equipes.actif && (
            <div className="flex flex-col gap-2">
              {pl.equipes.liste.map((e, i) => (
                <div key={e.id} className="flex items-center gap-2">
                  <input type="color" value={e.couleur} className="h-9 w-10 cursor-pointer rounded border-0"
                    onChange={(ev) => maj((p) => ({ ...p, equipes: { ...p.equipes, liste: p.equipes.liste.map((x, k) => (k === i ? { ...x, couleur: ev.target.value } : x)) } }))} />
                  <input className="champ" maxLength={40} value={e.nom} onChange={(ev) => maj((p) => ({ ...p, equipes: { ...p.equipes, liste: p.equipes.liste.map((x, k) => (k === i ? { ...x, nom: ev.target.value } : x)) } }))} />
                  {pl.equipes.liste.length > 2 && <button className="btn btn-gris !px-2.5 !py-1.5" onClick={() => maj((p) => ({ ...p, equipes: { ...p.equipes, liste: p.equipes.liste.filter((_, k) => k !== i) } }))}>✕</button>}
                </div>
              ))}
              {pl.equipes.liste.length < 8 && (
                <button className="btn btn-lien text-sm" onClick={() => maj((p) => {
                  const n = p.equipes.liste.length;
                  return { ...p, equipes: { ...p.equipes, liste: [...p.equipes.liste, { id: 'e' + nouvelId(5), nom: 'Équipe ' + (n + 1), couleur: COULEURS_EQUIPES[n % 8] }] } };
                })}>＋ {T.plateauEditeur.ajouterEquipe}</button>
              )}
            </div>
          )}
        </Bloc>
      </aside>
    </div>
  );
}

export function ChoixDifficulte({ valeur, onChange }: { valeur: Difficulte; onChange: (d: Difficulte) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1">
      {DIFFICULTES.map((d) => (
        <button key={d} type="button" onClick={() => onChange(d)}
          className={'flex flex-col items-center gap-1 border-2 px-1 py-1.5 text-xs font-black ' + (valeur === d ? 'text-white' : 'border-gray-200 bg-white text-gray-600')}
          style={valeur === d ? { background: COULEUR_DIFFICULTE[d], borderColor: COULEUR_DIFFICULTE[d] } : undefined}>
          <Losanges d={d} taille="0.6em" plein={valeur === d ? '#fff' : undefined} vide={valeur === d ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.12)'} />
          {T.difficultes[d]}
        </button>
      ))}
    </div>
  );
}

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return <div className="mb-5"><div className="mb-2 text-sm font-black text-gray-600">{titre}</div>{children}</div>;
}
