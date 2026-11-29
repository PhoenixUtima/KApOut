import { motion } from 'framer-motion';
import { useEffect } from 'react';
import { T } from '../i18n';
import { IconeForme, bloc, BLOCS } from '../composants/Formes';
import { BandeauQuestion, BlocsReponses } from './Question';
import { revelation } from '../lib/sons';
import type { PropsEcran } from './Ecran';
import { RevelationBlindTest } from './BlindTest';

export function Resultats(p: PropsEcran) {
  if (p.vue.question?.type === 'blindtest' && p.vue.question.blindtest) return <RevelationBlindTest {...p} />;
  return <ResultatsClassiques {...p} />;
}

function ResultatsClassiques({ vue, son }: PropsEcran) {
  const q = vue.question!;
  const s = vue.stats;
  const c = vue.correction;
  useEffect(() => { if (son) revelation(); }, [son]);
  const pl = vue.plateau;
  const pionRes = pl?.dernierResultat ? pl.pions.find((p) => p.id === pl.dernierResultat!.pion) : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BandeauQuestion q={q} petit />
      {pionRes && pl?.dernierResultat?.correcte != null && (
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.4 }}
          className={'mx-auto mt-[2vmin] rounded-xl px-6 py-2 text-[3.4vmin] font-black shadow-lg ' + (pl.dernierResultat.correcte ? 'bg-[#66bf39]' : 'bg-[#ff3355]')}>
          <span className="mr-3 inline-block h-[3vmin] w-[3vmin] rounded-full border-2 border-white align-middle" style={{ background: pionRes.couleur }} />
          {pionRes.nom} : {pl.dernierResultat.correcte ? T.plateau.bonne : T.plateau.mauvaise}
          {pl.dernierResultat.correcte && pl.dernierResultat.cases > 0 ? <span className="ml-3 text-[2.4vmin] opacity-90">· {T.plateau.recompense(pl.dernierResultat.cases)}</span> : null}
        </motion.div>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center px-[4vmin] py-[2vmin]">
        {s && (q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage') && s.repartition && (
          <Histogramme repartition={s.repartition} bonnes={c?.bonnes} type={q.type} />
        )}
        {s && (q.type === 'texte') && <ListeTextes textes={s.textes || []} acceptees={c?.acceptees || []} />}
        {s && q.type === 'nuage' && <Nuage textes={s.textes || []} />}
        {s && q.type === 'curseur' && q.curseur && c && <ResultatCurseur valeurs={s.valeurs || []} min={q.curseur.min} max={q.curseur.max} unite={q.curseur.unite} bonne={c.bonne!} tolerance={c.tolerance || 0} />}
        {s && q.type === 'puzzle' && <ResultatPuzzle ordre={c?.ordre || []} ok={s.nbCorrectes} total={s.nbReponses} />}
      </div>
      {(q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage') && <BlocsReponses q={q} bonnes={q.type === 'sondage' ? undefined : c?.bonnes} />}
    </div>
  );
}

function Histogramme({ repartition, bonnes, type }: { repartition: number[]; bonnes?: number[]; type: string }) {
  const max = Math.max(1, ...repartition);
  return (
    <div className="flex h-full max-h-[42vh] items-end justify-center gap-[3vmin]">
      {repartition.map((n, i) => {
        const b = bloc(type as any, i);
        const juste = !bonnes || bonnes.includes(i);
        return (
          <div key={i} className="flex h-full w-[14vmin] flex-col items-center justify-end" style={{ opacity: juste ? 1 : 0.4 }}>
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mb-1 text-[4vmin] font-black texte-ombre">
              {n}{bonnes && bonnes.includes(i) ? ' ✓' : ''}
            </motion.span>
            <motion.div className="w-full rounded-t-md ombre-relief" style={{ background: b.couleur }}
              initial={{ height: 0 }} animate={{ height: `${Math.max(3, (n / max) * 100)}%` }} transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 120, damping: 16 }} />
            <div className="flex w-full justify-center rounded-b-md py-[1vmin]" style={{ background: b.fonce }}><IconeForme forme={b.forme} taille={30} /></div>
          </div>
        );
      })}
    </div>
  );
}

function ListeTextes({ textes, acceptees }: { textes: { texte: string; n: number; correcte: boolean }[]; acceptees: string[] }) {
  return (
    <div className="flex w-full max-w-[80vw] flex-col items-center gap-[2vmin]">
      <div className="rounded-xl bg-[#66bf39] px-6 py-3 text-center shadow-lg">
        <div className="text-[2.2vmin] font-bold opacity-90">{T.ecran.bonnesReponses}</div>
        <div className="text-[4.4vmin] font-black">{acceptees.join(' · ')}</div>
      </div>
      <div className="flex flex-wrap justify-center gap-[1.5vmin]">
        {textes.slice(0, 16).map((t, i) => (
          <motion.span key={t.texte + i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.04 }}
            className={'rounded-lg px-4 py-2 text-[3vmin] font-black shadow ' + (t.correcte ? 'bg-[#66bf39]' : 'bg-black/30')}>
            {t.texte} <span className="opacity-80">×{t.n}</span>
          </motion.span>
        ))}
        {!textes.length && <span className="text-[3vmin] font-bold opacity-80">{T.ecran.aucuneReponse}</span>}
      </div>
    </div>
  );
}

export function Nuage({ textes }: { textes: { texte: string; n: number }[] }) {
  if (!textes.length) return <span className="text-[3vmin] font-bold opacity-80">{T.ecran.aucuneReponse}</span>;
  const max = Math.max(...textes.map((t) => t.n));
  const melange = textes.slice(0, 50).map((t, i) => ({ ...t, ordre: (i * 7919) % 50 })).sort((a, b) => a.ordre - b.ordre);
  const couleurs = ['#fff', '#ffcc1f', '#7fd4ff', '#a5ec80', '#ffb3c1'];
  return (
    <div className="flex max-w-[86vw] flex-wrap items-center justify-center gap-x-[3vmin] gap-y-[1vmin]">
      {melange.map((t, i) => (
        <motion.span key={t.texte} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.1 + i * 0.03, type: 'spring' }}
          className="font-black leading-none texte-ombre" style={{ fontSize: `${2.4 + (t.n / max) * 7}vmin`, color: couleurs[i % couleurs.length], transform: `rotate(${i % 5 === 0 ? -6 : 0}deg)` }}>
          {t.texte}
        </motion.span>
      ))}
    </div>
  );
}

function ResultatCurseur({ valeurs, min, max, unite, bonne, tolerance }: { valeurs: { v: number; n: number }[]; min: number; max: number; unite: string; bonne: number; tolerance: number }) {
  const pc = (v: number) => ((v - min) / (max - min || 1)) * 100;
  const nmax = Math.max(1, ...valeurs.map((x) => x.n));
  return (
    <div className="w-full max-w-[80vw]">
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="mx-auto mb-[4vmin] w-fit rounded-xl bg-[#66bf39] px-8 py-3 text-center shadow-lg">
        <div className="text-[2.2vmin] font-bold">{T.ecran.bonneReponse}</div>
        <div className="text-[6vmin] font-black leading-none">{bonne} {unite}</div>
        {tolerance > 0 && <div className="text-[2.2vmin] font-bold">{T.ecran.tolerance(tolerance, unite)}</div>}
      </motion.div>
      <div className="relative h-[16vmin]">
        <div className="absolute bottom-0 h-[1.6vmin] w-full rounded-full bg-white/40" />
        <div className="absolute bottom-0 h-[1.6vmin] rounded-full bg-[#66bf39]" style={{ left: `${pc(Math.max(min, bonne - tolerance))}%`, width: `${Math.max(1, pc(Math.min(max, bonne + tolerance)) - pc(Math.max(min, bonne - tolerance)))}%` }} />
        {valeurs.map((x) => {
          const ok = Math.abs(x.v - bonne) <= tolerance + 1e-9;
          return (
            <motion.div key={x.v} initial={{ height: 0 }} animate={{ height: `${(x.n / nmax) * 12}vmin` }} transition={{ delay: 0.3, type: 'spring' }}
              className={'absolute bottom-[1.6vmin] w-[1.4vmin] -translate-x-1/2 rounded-t ' + (ok ? 'bg-[#66bf39]' : 'bg-white/80')} style={{ left: `${pc(x.v)}%` }} title={`${x.v} : ${x.n}`} />
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[2.6vmin] font-black"><span>{min} {unite}</span><span>{max} {unite}</span></div>
    </div>
  );
}

function ResultatPuzzle({ ordre, ok, total }: { ordre: string[]; ok: number; total: number }) {
  return (
    <div className="flex w-full max-w-[70vw] flex-col gap-[1.2vmin]">
      <p className="mb-2 text-center text-[3vmin] font-black">{T.ecran.bonOrdre} · {T.ecran.ontTrouve(ok, total)}</p>
      {ordre.map((e, i) => {
        const b = BLOCS[i % 4];
        return (
          <motion.div key={i} initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.2 + i * 0.15 }}
            className="flex items-center gap-4 rounded-lg px-5 py-[1.5vmin] text-[3.4vmin] font-black ombre-relief" style={{ background: b.couleur }}>
            <span className="flex h-[5vmin] w-[5vmin] items-center justify-center rounded-full bg-black/25">{i + 1}</span>
            <IconeForme forme={b.forme} taille={28} /> {e}
          </motion.div>
        );
      })}
    </div>
  );
}
