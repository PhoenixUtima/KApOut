// Zone centrale de l'éditeur : la question telle qu'elle apparaîtra, modifiable directement.
import { useState } from 'react';
import type { Question } from '@kapout/shared';
import { T } from '../i18n';
import { IconeForme, bloc } from '../composants/Formes';
import { MediaVue } from '../composants/MediaVue';
import { ModaleMedia } from './ModaleMedia';
import { Icone } from '../composants/Icone';
import { EditeurBlindTest } from './EditeurBlindTest';

interface Props { q: Question; onChange: (q: Question) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void }

export function EditeurQuestion({ q, onChange, notifier }: Props) {
  const [media, setMedia] = useState(false);
  const diapo = q.type === 'diapo';
  return (
    <section className="defile flex min-w-0 flex-1 flex-col items-center gap-4 overflow-y-auto bg-[#f2f0f7] p-6">
      <input className="w-full max-w-4xl rounded-lg bg-white px-5 py-4 text-center text-2xl font-black shadow-md outline-none placeholder:text-gray-300 focus:ring-4 focus:ring-k-violet/30"
        maxLength={300} placeholder={diapo ? T.editeur.titreDiapo : T.editeur.questionPlaceholder} value={q.texte} onChange={(e) => onChange({ ...q, texte: e.target.value })} />

      {q.type === 'blindtest' && <div className="w-full max-w-4xl"><EditeurBlindTest q={q} onChange={onChange} notifier={notifier} /></div>}

      {/* média (le blind test a son propre extrait) */}
      {q.type !== 'blindtest' && <div className="flex w-full max-w-4xl flex-1 items-center justify-center">
        {q.media ? (
          <div className="relative flex max-h-[38vh] min-h-40 w-full justify-center">
            <MediaVue media={q.media} lecture={false} className="max-h-[38vh] w-full max-w-2xl" />
            <div className="absolute right-2 top-2 flex gap-2">
              <button className="btn btn-blanc !px-3 !py-1.5 text-sm" onClick={() => setMedia(true)}>{T.editeur.changerMedia}</button>
              <button className="btn btn-blanc !px-3 !py-1.5 text-sm" onClick={() => onChange({ ...q, media: null })}>{T.editeur.retirerMedia}</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setMedia(true)} className="flex h-44 w-full max-w-md flex-col items-center justify-center gap-2 rounded-xl border-4 border-dashed border-gray-300 bg-white/60 font-black text-gray-500 hover:border-k-violet hover:text-k-violet">
            <span className="text-4xl">＋</span>{T.editeur.ajouterMedia}
          </button>
        )}
      </div>}
      {q.media?.type === 'youtube' && q.type !== 'blindtest' && (
        <div className="flex items-center gap-3 rounded-lg bg-white px-4 py-2 text-sm font-bold shadow">
          ▶️ YouTube
          <label className="flex items-center gap-1">{T.editeur.debut}
            <input type="number" min={0} className="champ !w-20 !py-1" value={q.media.debut ?? 0} onChange={(e) => onChange({ ...q, media: { ...(q.media as any), debut: Math.max(0, +e.target.value || 0) } })} /></label>
          <label className="flex items-center gap-1">{T.editeur.fin}
            <input type="number" min={0} className="champ !w-20 !py-1" value={q.media.fin ?? ''} placeholder="—" onChange={(e) => onChange({ ...q, media: { ...(q.media as any), fin: +e.target.value || undefined } })} /></label>
        </div>
      )}

      <div className="w-full max-w-5xl">
        {diapo && <textarea className="champ min-h-28 text-lg" maxLength={1000} placeholder={T.editeur.texteDiapo} value={q.description || ''} onChange={(e) => onChange({ ...q, description: e.target.value })} />}
        {(q.type === 'quiz' || q.type === 'sondage') && <Choix q={q} onChange={onChange} />}
        {q.type === 'vraifaux' && <VraiFaux q={q} onChange={onChange} />}
        {q.type === 'texte' && <Acceptees q={q} onChange={onChange} />}
        {q.type === 'curseur' && <Curseur q={q} onChange={onChange} />}
        {q.type === 'puzzle' && <Puzzle q={q} onChange={onChange} />}
        {q.type === 'nuage' && <p className="rounded-xl bg-white p-4 text-center font-bold text-gray-500 shadow"><Icone nom="nuage" className="mr-2 align-[-0.15em]" />{T.editeur.nuageAide}</p>}
      </div>

      <ModaleMedia ouverte={media} onFermer={() => setMedia(false)} notifier={notifier}
        onChoisir={(m) => { onChange({ ...q, media: m }); setMedia(false); }} />
    </section>
  );
}

export function Choix({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  const rep = q.reponses || [];
  const sondage = q.type === 'sondage';
  const basculer = (i: number) => {
    const n = rep.map((r, k) => (q.multiple ? (k === i ? { ...r, correcte: !r.correcte } : r) : { ...r, correcte: k === i }));
    onChange({ ...q, reponses: n });
  };
  return (
    <>
      {sondage ? <p className="mb-2 text-center text-sm font-bold text-gray-500">{T.editeur.sondageAide}</p>
        : <p className="mb-2 text-center text-sm font-bold text-gray-500">{T.editeur.bonneReponseAide}{q.multiple ? ` (${T.editeur.choixMultiple.toLowerCase()})` : ''}</p>}
      <div className="grid grid-cols-2 gap-3">
        {rep.map((r, i) => {
          const b = bloc(q.type, i);
          const rempli = !!r.texte.trim();
          return (
            <div key={i} className="flex min-h-20 items-center gap-3 rounded-lg p-3 shadow-md transition-colors" style={{ background: rempli ? b.couleur : '#fff' }}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded" style={{ background: b.couleur }}><IconeForme forme={b.forme} taille={28} /></span>
              <input className={'min-w-0 flex-1 bg-transparent text-lg font-black outline-none ' + (rempli ? 'text-white placeholder:text-white/60' : 'text-gray-800 placeholder:text-gray-400')}
                maxLength={120} placeholder={T.editeur.reponse(i + 1)} value={r.texte} onChange={(e) => onChange({ ...q, reponses: rep.map((x, k) => (k === i ? { ...x, texte: e.target.value } : x)) })} />
              {!sondage && rempli && (
                <button onClick={() => basculer(i)} title={T.editeur.bonneReponseAide}
                  className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-4 border-white text-xl font-black ' + (r.correcte ? 'bg-[#66bf39] text-white' : 'bg-white/20 text-transparent hover:text-white/60')}>✓</button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function VraiFaux({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  const vrai = q.reponses?.[0]?.correcte ?? true;
  return (
    <>
      <p className="mb-2 text-center text-sm font-bold text-gray-500">{T.editeur.vraiEstJuste}</p>
      <div className="grid grid-cols-2 gap-3">
        {[true, false].map((v, i) => {
          const b = bloc('vraifaux', i);
          const choisi = vrai === v;
          return (
            <button key={i} onClick={() => onChange({ ...q, reponses: [{ texte: 'Vrai', correcte: v ? true : false }, { texte: 'Faux', correcte: v ? false : true }].map((r, k) => ({ ...r, correcte: k === 0 ? v : !v })) })}
              className="flex min-h-20 items-center gap-3 rounded-lg p-3 text-2xl font-black text-white shadow-md" style={{ background: b.couleur, opacity: choisi ? 1 : 0.45 }}>
              <IconeForme forme={b.forme} taille={32} />
              <span className="flex-1 text-left">{v ? T.vraiFaux.vrai : T.vraiFaux.faux}</span>
              {choisi && <span className="flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-[#66bf39]">✓</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Acceptees({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  const a = q.acceptees || [''];
  return (
    <div className="rounded-xl bg-white p-4 shadow">
      <p className="mb-1 font-black">{T.editeur.acceptees}</p>
      <p className="mb-3 text-xs font-bold text-gray-400">{T.editeur.accepteeAide}</p>
      <div className="flex flex-col gap-2">
        {a.map((x, i) => (
          <div key={i} className="flex gap-2">
            <input className="champ" maxLength={100} value={x} placeholder={T.editeur.acceptees} onChange={(e) => onChange({ ...q, acceptees: a.map((y, k) => (k === i ? e.target.value : y)) })} />
            {a.length > 1 && <button className="btn btn-gris !px-3" onClick={() => onChange({ ...q, acceptees: a.filter((_, k) => k !== i) })}>✕</button>}
          </div>
        ))}
      </div>
      {a.length < 20 && <button className="btn btn-lien mt-2 text-sm" onClick={() => onChange({ ...q, acceptees: [...a, ''] })}>＋ {T.editeur.ajouterAcceptee}</button>}
    </div>
  );
}

function Curseur({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  const c = q.curseur!;
  const maj = (p: Partial<typeof c>) => onChange({ ...q, curseur: { ...c, ...p } });
  const champ = (label: string, cle: keyof typeof c, type = 'number') => (
    <label className="flex flex-col text-sm font-black text-gray-600">{label}
      <input type={type} className="champ mt-1" value={c[cle] as any} step="any"
        onChange={(e) => maj({ [cle]: type === 'number' ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value.slice(0, 20) } as any)} /></label>
  );
  return (
    <div className="rounded-xl bg-white p-4 shadow">
      <div className="grid grid-cols-3 gap-3">
        {champ(T.editeur.min, 'min')}{champ(T.editeur.max, 'max')}{champ(T.editeur.pas, 'pas')}
        {champ(T.editeur.bonneValeur, 'bonne')}{champ(T.editeur.toleranceL, 'tolerance')}{champ(T.editeur.unite, 'unite', 'text')}
      </div>
      <input type="range" className="curseur-k clair mt-5 w-full" min={c.min} max={c.max} step={c.pas || 1} value={c.bonne} onChange={(e) => maj({ bonne: +e.target.value })} />
      <div className="flex justify-between text-sm font-black text-gray-500"><span>{c.min} {c.unite}</span><span className="text-[#26890c]">✓ {c.bonne} {c.unite}{c.tolerance ? ` ± ${c.tolerance}` : ''}</span><span>{c.max} {c.unite}</span></div>
    </div>
  );
}

function Puzzle({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  const el = q.elements || ['', '', '', ''];
  const deplacer = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= el.length) return;
    const n = [...el]; [n[i], n[j]] = [n[j], n[i]]; onChange({ ...q, elements: n });
  };
  return (
    <div>
      <p className="mb-2 text-center text-sm font-bold text-gray-500">{T.editeur.puzzleAide}</p>
      <div className="flex flex-col gap-2">
        {el.map((x, i) => {
          const b = bloc('quiz', i);
          return (
            <div key={i} className="flex items-center gap-3 rounded-lg p-2 shadow-md" style={{ background: b.couleur }}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/25 font-black text-white">{i + 1}</span>
              <input className="min-w-0 flex-1 rounded bg-white/95 px-3 py-2 font-bold outline-none" maxLength={80} placeholder={T.editeur.element(i + 1)} value={x}
                onChange={(e) => onChange({ ...q, elements: el.map((y, k) => (k === i ? e.target.value : y)) })} />
              <button className="rounded bg-black/20 px-2 font-black text-white disabled:opacity-30" disabled={i === 0} onClick={() => deplacer(i, -1)}>▲</button>
              <button className="rounded bg-black/20 px-2 font-black text-white disabled:opacity-30" disabled={i === el.length - 1} onClick={() => deplacer(i, 1)}>▼</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
