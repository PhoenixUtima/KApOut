// Génération de questions avec Gemini (clé gratuite saisie dans Paramètres).
import { useEffect, useState } from 'react';
import type { Question, TypeQuestion } from '@kapout/shared';
import { api } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Modale } from '../composants/Modale';
import { Icone } from '../composants/Icone';

interface Props { ouverte: boolean; onFermer: () => void; onAjouter: (q: Question[]) => void; onParametres: () => void }
const TYPES_IA: TypeQuestion[] = ['quiz', 'vraifaux', 'texte', 'curseur', 'puzzle'];

export function ModaleIA({ ouverte, onFermer, onAjouter, onParametres }: Props) {
  const [aCle, setACle] = useState<boolean | null>(null);
  const [theme, setTheme] = useState('');
  const [nombre, setNombre] = useState(8);
  const [difficulte, setDifficulte] = useState<'facile' | 'moyen' | 'difficile'>('moyen');
  const [types, setTypes] = useState<TypeQuestion[]>(['quiz', 'vraifaux']);
  const [pub, setPub] = useState('');
  const [temps, setTemps] = useState(20);
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  const [resultat, setResultat] = useState<Question[] | null>(null);
  const [gardees, setGardees] = useState<Set<string>>(new Set());

  useEffect(() => { if (ouverte) api('/params').then((p) => setACle(!!p.aCleGemini)).catch(() => setACle(false)); }, [ouverte]);

  async function generer() {
    setOccupe(true); setErr(''); setResultat(null);
    try {
      const r = await api<{ questions: Question[] }>('/ia/generer', { corps: { theme, nombre, difficulte, types, public: pub, temps } });
      setResultat(r.questions); setGardees(new Set(r.questions.map((q) => q.id)));
    } catch (e: any) { setErr(texteErreur(e?.message)); }
    finally { setOccupe(false); }
  }
  const fermer = () => { setResultat(null); setErr(''); onFermer(); };

  return (
    <Modale ouverte={ouverte} onFermer={fermer} largeur={680} titre={T.ia.titre}>
      {aCle === false ? (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <p className="font-bold">{T.ia.pasDeCle}</p>
          <button className="btn btn-violet" onClick={() => { fermer(); onParametres(); }}>{T.ia.allerParametres}</button>
        </div>
      ) : resultat ? (
        <div className="flex flex-col gap-3">
          <p className="rounded-lg bg-[#fff4d1] px-3 py-2 text-sm font-bold text-[#7a5a00]"><Icone nom="alerte" className="mr-1.5 align-[-0.15em]" />{T.ia.verifier}</p>
          <div className="defile flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
            {resultat.map((q, i) => (
              <label key={q.id} className={'flex cursor-pointer gap-3 rounded-lg border-2 p-3 ' + (gardees.has(q.id) ? 'border-k-violet bg-k-violet/5' : 'border-gray-200 opacity-60')}>
                <input type="checkbox" checked={gardees.has(q.id)} onChange={() => setGardees((s) => { const n = new Set(s); n.has(q.id) ? n.delete(q.id) : n.add(q.id); return n; })} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-black text-gray-500">{i + 1} · {T.types[q.type]}</div>
                  <div className="font-black">{q.texte}</div>
                  <div className="text-sm text-gray-600">
                    {q.reponses?.map((r, k) => <span key={k} className={'mr-3 ' + (r.correcte ? 'font-black text-[#26890c]' : '')}>{r.correcte ? '✓ ' : ''}{r.texte}</span>)}
                    {q.acceptees && <span className="font-black text-[#26890c]">✓ {q.acceptees.join(' / ')}</span>}
                    {q.curseur && <span className="font-black text-[#26890c]">✓ {q.curseur.bonne} {q.curseur.unite} ({q.curseur.min}–{q.curseur.max})</span>}
                    {q.elements && <span>{q.elements.join(' → ')}</span>}
                  </div>
                </div>
              </label>
            ))}
          </div>
          <div className="flex justify-between gap-2">
            <button className="btn btn-gris" onClick={() => setResultat(null)}>{T.commun.retour}</button>
            <button className="btn btn-vert" disabled={!gardees.size} onClick={() => { onAjouter(resultat.filter((q) => gardees.has(q.id))); fermer(); }}>{T.ia.ajouter(gardees.size)}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <label className="mb-1 block text-sm font-black text-gray-600">{T.ia.theme}</label>
            <input className="champ" maxLength={200} placeholder={T.ia.themePlaceholder} value={theme} onChange={(e) => setTheme(e.target.value)} autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="text-sm font-black text-gray-600">{T.ia.nombre}
              <input type="number" min={1} max={30} className="champ mt-1" value={nombre} onChange={(e) => setNombre(Math.max(1, Math.min(30, +e.target.value || 1)))} /></label>
            <label className="text-sm font-black text-gray-600">{T.ia.difficulte}
              <select className="champ mt-1" value={difficulte} onChange={(e) => setDifficulte(e.target.value as any)}>
                <option value="facile">{T.ia.facile}</option><option value="moyen">{T.ia.moyen}</option><option value="difficile">{T.ia.difficile}</option>
              </select></label>
            <label className="text-sm font-black text-gray-600">{T.editeur.temps}
              <select className="champ mt-1" value={temps} onChange={(e) => setTemps(+e.target.value)}>
                {[10, 20, 30, 60].map((t) => <option key={t} value={t}>{t} s</option>)}
              </select></label>
          </div>
          <div>
            <div className="mb-1 text-sm font-black text-gray-600">{T.ia.types}</div>
            <div className="flex flex-wrap gap-2">
              {TYPES_IA.map((t) => (
                <button key={t} onClick={() => setTypes((l) => (l.includes(t) ? (l.length > 1 ? l.filter((x) => x !== t) : l) : [...l, t]))}
                  className={'rounded-full border-2 px-3 py-1 text-sm font-black ' + (types.includes(t) ? 'border-k-violet bg-k-violet text-white' : 'border-gray-300 text-gray-500')}>{T.types[t]}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-black text-gray-600">{T.ia.public}</label>
            <input className="champ" maxLength={100} placeholder={T.ia.publicPlaceholder} value={pub} onChange={(e) => setPub(e.target.value)} />
          </div>
          {err && <p className="rounded-lg bg-[#ffe0e5] px-3 py-2 text-sm font-bold text-[#b0102a]">{err}</p>}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400">{T.ia.internet}</span>
            <button className="btn btn-violet" disabled={occupe || !theme.trim()} onClick={generer}>{occupe ? <span className="animate-pulse">{T.ia.generation}</span> : <><Icone nom="etincelle" /> {T.ia.generer}</>}</button>
          </div>
        </div>
      )}
    </Modale>
  );
}
