// Génération de questions avec Gemini : plusieurs IA se partagent le travail (rédaction, vérification, images, sons, musiques).
import { useEffect, useState } from 'react';
import { DIFFICULTES, trouverDoublons, type Question, type TypeQuestion, type Difficulte, type RoleIA } from '@kapout/shared';
import { api } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Modale } from '../composants/Modale';
import { Icone } from '../composants/Icone';
import { COULEUR_DIFFICULTE } from '../composants/Plateau';

interface Props { ouverte: boolean; onFermer: () => void; onAjouter: (q: Question[]) => void; onParametres: () => void; existantes: Question[] }
const TYPES_IA: TypeQuestion[] = ['quiz', 'vraifaux', 'texte', 'curseur', 'puzzle'];

export function ModaleIA({ ouverte, onFermer, onAjouter, onParametres, existantes }: Props) {
  const [aCle, setACle] = useState<boolean | null>(null);
  const [theme, setTheme] = useState('');
  const [niveaux, setNiveaux] = useState<Record<Difficulte, number>>({ facile: 3, moyen: 4, difficile: 1 });
  const [opts, setOpts] = useState({ verifier: true, images: false, sons: false, musiques: true });
  const [etapes, setEtapes] = useState<{ role: RoleIA; instance: string | null; ok: boolean; detail: string }[]>([]);
  const [verifs, setVerifs] = useState<Record<string, { statut: string; remarque: string }>>({});
  const [avance, setAvance] = useState(0);
  const total = niveaux.facile + niveaux.moyen + niveaux.difficile;
  const [types, setTypes] = useState<TypeQuestion[]>(['quiz', 'vraifaux']);
  const [pub, setPub] = useState('');
  const [temps, setTemps] = useState(20);
  const [occupe, setOccupe] = useState(false);
  const [err, setErr] = useState('');
  const [resultat, setResultat] = useState<Question[] | null>(null);
  const [gardees, setGardees] = useState<Set<string>>(new Set());

  useEffect(() => { if (ouverte) api('/params').then((p) => setACle(!!p.aCleGemini)).catch(() => setACle(false)); }, [ouverte]);

  async function generer() {
    setOccupe(true); setErr(''); setResultat(null); setAvance(0);
    const t = setInterval(() => setAvance((x) => x + 1), 9000);
    try {
      const r = await api<{ questions: Question[]; verifs: { id: string; statut: string; remarque: string }[]; etapes: typeof etapes }>('/ia/generer', {
        corps: { theme, repartition: niveaux, types, public: pub, temps, ...opts, existantes: existantes.map((q) => q.texte).filter((t) => t.trim()) }
      });
      const v = Object.fromEntries((r.verifs || []).map((x) => [x.id, x]));
      setVerifs(v); setEtapes(r.etapes || []);
      // les questions jugées douteuses, et les doublons qui auraient échappé au serveur, sont décochés
      const dbl = trouverDoublons(r.questions, existantes);
      setResultat(r.questions); setGardees(new Set(r.questions.filter((q, i) => v[q.id]?.statut !== 'douteuse' && !dbl.has(i)).map((q) => q.id)));
    } catch (e: any) { setErr(texteErreur(e?.message)); }
    finally { setOccupe(false); clearInterval(t); }
  }
  const fermer = () => { setResultat(null); setErr(''); onFermer(); };
  // doublons de la liste affichée (entre elles ou avec le quiz)
  const doublons = resultat ? trouverDoublons(resultat, existantes) : new Map<number, number | 'existante'>();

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
          {etapes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span className="font-black text-gray-500">{T.ia.etapes} :</span>
              {etapes.map((e, k) => (
                <span key={k} className={'border-2 px-2 py-0.5 ' + (e.ok ? 'border-gray-200' : 'border-[#e21b3c] text-[#b0102a]')} title={e.ok ? e.detail : texteErreur(e.detail)}>
                  {T.instancesIA.role[e.role]} · {e.ok ? `${e.instance} (${e.detail})` : T.ia.etapeEchec}
                </span>
              ))}
            </div>
          )}
          <div className="defile flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
            {resultat.map((q, i) => { const dbl = doublons.get(i); return (
              <label key={q.id} className={'flex cursor-pointer gap-3 rounded-lg border-2 p-3 ' + (gardees.has(q.id) ? 'border-k-violet bg-k-violet/5' : 'border-gray-200 opacity-60')}>
                <input type="checkbox" checked={gardees.has(q.id)} onChange={() => setGardees((s) => { const n = new Set(s); n.has(q.id) ? n.delete(q.id) : n.add(q.id); return n; })} />
                {q.media?.type === 'image' && <img src={'/' + q.media.src} alt="" className="h-16 w-24 shrink-0 object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-black text-gray-500">
                    <span>{i + 1} · {T.types[q.type]}</span>
                    {q.difficulte && <span style={{ color: COULEUR_DIFFICULTE[q.difficulte] }}>{T.difficultes[q.difficulte]}</span>}
                    {verifs[q.id] && <span className={verifs[q.id].statut === 'douteuse' ? 'text-[#b0102a]' : verifs[q.id].statut === 'corrigee' ? 'text-[#7a5a00]' : 'text-[#26890c]'}>{T.ia.statut[verifs[q.id].statut]}</span>}
                    {q.musique && <span className="flex items-center gap-1"><Icone nom="musique" taille="0.9em" />{q.musique}</span>}
                    {q.son && <span className="flex items-center gap-1"><Icone nom="son" taille="0.9em" />{T.ia.bruitage}</span>}
                    {dbl != null && <span className="bg-[#e21b3c] px-1.5 text-white">{dbl === 'existante' ? T.ia.doublonQuiz : T.ia.doublonDe(dbl + 1)}</span>}
                  </div>
                  {verifs[q.id]?.remarque && verifs[q.id].statut !== 'ok' && <div className="text-xs font-bold italic text-gray-500">{verifs[q.id].remarque}</div>}
                  <div className="font-black">{q.texte}</div>
                  <div className="text-sm text-gray-600">
                    {q.reponses?.map((r, k) => <span key={k} className={'mr-3 ' + (r.correcte ? 'font-black text-[#26890c]' : '')}>{r.correcte ? '✓ ' : ''}{r.texte}</span>)}
                    {q.acceptees && <span className="font-black text-[#26890c]">✓ {q.acceptees.join(' / ')}</span>}
                    {q.curseur && <span className="font-black text-[#26890c]">✓ {q.curseur.bonne} {q.curseur.unite} ({q.curseur.min}–{q.curseur.max})</span>}
                    {q.elements && <span>{q.elements.join(' → ')}</span>}
                  </div>
                </div>
              </label>
            ); })}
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
          <div>
            <div className="mb-1 flex items-baseline justify-between text-sm font-black text-gray-600">
              <span>{T.ia.parNiveau}</span>
              <span className={total > 30 || total < 1 ? 'text-[#b0102a]' : 'text-gray-400'}>{T.ia.total(total)}</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {DIFFICULTES.map((d) => (
                <label key={d} className="flex items-center gap-2 border-2 border-gray-200 px-2 py-1 text-sm font-black" style={{ color: COULEUR_DIFFICULTE[d] }}>
                  <span className="flex-1">{T.difficultes[d]}</span>
                  <input type="number" min={0} max={30} className="champ !w-16 !px-2 !py-1 text-gray-800" value={niveaux[d]}
                    onChange={(e) => setNiveaux((n) => ({ ...n, [d]: Math.max(0, Math.min(30, Math.round(+e.target.value) || 0)) }))} />
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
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
          <div>
            <div className="mb-1 text-sm font-black text-gray-600">{T.ia.equipe}</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm font-bold">
              {(['verifier', 'images', 'sons', 'musiques'] as const).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts((o) => ({ ...o, [k]: e.target.checked }))} />
                  {T.ia[(k === 'verifier' ? 'verifierOpt' : k + 'Opt') as 'verifierOpt' | 'imagesOpt' | 'sonsOpt' | 'musiquesOpt']}
                </label>
              ))}
            </div>
          </div>
          {err && <p className="rounded-lg bg-[#ffe0e5] px-3 py-2 text-sm font-bold text-[#b0102a]">{err}</p>}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400">{T.ia.internet}</span>
            <button className="btn btn-violet" disabled={occupe || !theme.trim() || total < 1 || total > 30} onClick={generer}>{occupe ? <span className="animate-pulse">{T.ia.progression[Math.min(avance, 3)]}</span> : <><Icone nom="etincelle" /> {T.ia.generer}</>}</button>
          </div>
        </div>
      )}
    </Modale>
  );
}
