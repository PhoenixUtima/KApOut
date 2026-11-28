// Onglet « Plateau » de l'éditeur : taille, cases (type, question attachée, bonus/malus), équipes, dé.
import { useState } from 'react';
import { type Quiz, type TypeCase, type ReglagePlateau, redimensionnerPlateau, COULEURS_EQUIPES, nouvelId } from '@kapout/shared';
import { T } from '../i18n';
import { Plateau } from '../composants/Plateau';

interface Props { quiz: Quiz; modifier: (f: (q: Quiz) => Quiz) => void }
const TYPES: TypeCase[] = ['depart', 'question', 'bonus', 'malus', 'vide', 'arrivee'];

export function EditeurPlateau({ quiz, modifier }: Props) {
  const pl = quiz.plateau!;
  const [sel, setSel] = useState<number | null>(null);
  const maj = (f: (p: ReglagePlateau) => ReglagePlateau) => modifier((z) => ({ ...z, plateau: f(z.plateau!) }));
  const majCase = (i: number, c: Partial<ReglagePlateau['cases'][number]>) => maj((p) => ({ ...p, cases: p.cases.map((x, k) => (k === i ? { ...x, ...c } : x)) }));
  const nb = pl.cases.length;
  const c = sel != null ? pl.cases[sel] : null;
  const fixe = sel === 0 || sel === nb - 1;
  const titreQ = (id?: string | null) => { const i = quiz.questions.findIndex((x) => x.id === id); return i < 0 ? null : `${i + 1}. ${quiz.questions[i].texte || '…'}`; };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="defile flex min-w-0 flex-1 flex-col items-center gap-3 overflow-auto bg-[#2a0f55] p-6 text-white">
        <p className="text-sm font-bold opacity-80">{T.plateauEditeur.cliquerCase}</p>
        <div className="w-full max-w-5xl">
          <Plateau colonnes={pl.colonnes} selection={sel} onCase={setSel}
            cases={pl.cases.map((x) => ({ type: x.type, effet: x.effet, libelle: x.libelle, aQuestion: !!x.questionId }))} />
        </div>
      </section>

      <aside className="defile w-80 shrink-0 overflow-y-auto bg-white p-4 shadow-[-2px_0_6px_rgba(0,0,0,.06)]">
        {c && sel != null ? (
          <div className="mb-5 rounded-xl border-2 border-k-violet p-3">
            <div className="mb-2 flex items-center justify-between font-black"><span>{T.plateau.caseN(sel + 1)}</span><button className="text-gray-400" onClick={() => setSel(null)}>✕</button></div>
            <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.typeCase}</label>
            <select className="champ mb-3" disabled={fixe} value={c.type}
              onChange={(e) => { const t = e.target.value as TypeCase; majCase(sel, { type: t, effet: t === 'bonus' ? Math.abs(c.effet || 2) : t === 'malus' ? -Math.abs(c.effet || 2) : undefined }); }}>
              {TYPES.filter((t) => fixe || (t !== 'depart' && t !== 'arrivee')).map((t) => <option key={t} value={t}>{T.plateauEditeur.types[t]}</option>)}
            </select>
            {(c.type === 'bonus' || c.type === 'malus') && (
              <>
                <label className="mb-1 block text-sm font-black text-gray-600">{T.plateauEditeur.effet}</label>
                <input type="number" min={1} max={20} className="champ mb-3" value={Math.abs(c.effet || 0)}
                  onChange={(e) => { const v = Math.max(1, Math.min(20, +e.target.value || 1)); majCase(sel, { effet: c.type === 'malus' ? -v : v }); }} />
              </>
            )}
            {c.type !== 'vide' && (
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
            {c.questionId && <p className="mt-2 truncate text-xs font-bold text-gray-500">❓ {titreQ(c.questionId)}</p>}
          </div>
        ) : null}

        <Bloc titre={T.plateauEditeur.taille}>
          <div className="flex items-center gap-2">
            <input type="range" min={6} max={100} value={nb} className="curseur-k clair flex-1" onChange={(e) => { maj((p) => redimensionnerPlateau(p, +e.target.value)); setSel(null); }} />
            <input type="number" min={6} max={100} className="champ !w-20" value={nb} onChange={(e) => maj((p) => redimensionnerPlateau(p, +e.target.value || 6))} />
          </div>
        </Bloc>
        <Bloc titre={T.plateauEditeur.colonnes}>
          <input type="number" min={3} max={14} className="champ" value={pl.colonnes} onChange={(e) => maj((p) => ({ ...p, colonnes: Math.max(3, Math.min(14, +e.target.value || 3)) }))} />
        </Bloc>
        <div className="mb-5 flex flex-col gap-2">
          <button className="btn btn-gris !py-2 text-sm" onClick={() => {
            let k = 0;
            maj((p) => ({ ...p, cases: p.cases.map((x) => (x.type === 'question' && k < quiz.questions.length ? { ...x, questionId: quiz.questions[k++].id } : x)) }));
          }}>{T.plateauEditeur.remplir}</button>
          <button className="btn btn-gris !py-2 text-sm" onClick={() => maj((p) => ({ ...p, cases: p.cases.map((x) => ({ ...x, questionId: null })) }))}>{T.plateauEditeur.vider}</button>
        </div>

        <Bloc titre={T.plateauEditeur.de}>
          <label className="mb-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={pl.de.actif} onChange={(e) => maj((p) => ({ ...p, de: { ...p.de, actif: e.target.checked } }))} /> {T.plateauEditeur.de}</label>
          {pl.de.actif && (
            <label className="flex items-center gap-2 text-sm font-bold">{T.plateauEditeur.faces}
              <input type="number" min={2} max={20} className="champ !w-20" value={pl.de.faces} onChange={(e) => maj((p) => ({ ...p, de: { ...p.de, faces: Math.max(2, Math.min(20, +e.target.value || 6)) } }))} /></label>
          )}
        </Bloc>
        <Bloc titre={T.plateauEditeur.quiRepond}>
          <select className="champ" value={pl.quiRepond} onChange={(e) => maj((p) => ({ ...p, quiRepond: e.target.value as 'actif' | 'tous' }))}>
            <option value="actif">{T.plateau.actifRepond}</option>
            <option value="tous">{T.plateau.tousRepondent}</option>
          </select>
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

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return <div className="mb-5"><div className="mb-2 text-sm font-black text-gray-600">{titre}</div>{children}</div>;
}
