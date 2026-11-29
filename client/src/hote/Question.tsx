import { motion } from 'framer-motion';
import type { QuestionPublique } from '@kapout/shared';
import { useRestant } from '../lib/horloge';
import { T } from '../i18n';
import type { Difficulte } from '@kapout/shared';
import { Losanges, COULEUR_DIFFICULTE } from '../composants/Plateau';
import { MediaVue } from '../composants/MediaVue';
import { IconeForme, bloc } from '../composants/Formes';
import { CompteARebours, type PropsEcran } from './Ecran';
import { Icone } from '../composants/Icone';
import { ReponsesBlindTest } from './BlindTest';

export function BandeauQuestion({ q, petit = false }: { q: QuestionPublique; petit?: boolean }) {
  return (
    <div className="mx-[3vmin] mt-[2.5vmin] rounded-lg bg-white px-[3vmin] py-[1.8vmin] text-center text-[#333] shadow-[0_6px_0_rgba(0,0,0,.2)]">
      <h1 className={'font-black leading-tight ' + (petit ? 'text-[3.6vmin]' : 'text-[4.4vmin]')}>{q.texte}</h1>
    </div>
  );
}

function Badges({ q, difficulte }: { q: QuestionPublique; difficulte?: Difficulte | null }) {
  return (
    <div className="flex justify-center gap-3">
      {difficulte && <span className="badge-angle flex items-center gap-2 bg-white px-4 py-1 text-[2.2vmin] font-black" style={{ color: COULEUR_DIFFICULTE[difficulte] }}><Losanges d={difficulte} taille="0.7em" />{T.difficultes[difficulte]}</span>}
      <span className="rounded-full bg-black/30 px-4 py-1 text-[2.2vmin] font-black">{T.types[q.type]}</span>
      {q.points === 'double' && <motion.span initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} className="rounded-full bg-[#ffcc1f] px-4 py-1 text-[2.2vmin] font-black text-[#46178f]">×2 {T.ecran.pointsDoubles}</motion.span>}
      {q.points === 'aucun' && q.type !== 'diapo' && <span className="rounded-full bg-black/30 px-4 py-1 text-[2.2vmin] font-black">{T.ecran.sansPoints}</span>}
    </div>
  );
}

export function Annonce({ vue, son }: PropsEcran) {
  const q = vue.question!;
  const restant = useRestant(vue.finPhase);
  if (q.type === 'diapo') {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[3vmin] p-[4vmin] text-center">
        <motion.h1 initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="text-[7vmin] font-black leading-tight texte-ombre">{q.texte}</motion.h1>
        {q.description && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="max-w-[80%] whitespace-pre-line text-[3.4vmin] font-bold opacity-95">{q.description}</motion.p>}
        {q.media && <MediaVue media={q.media} muet={!son} className="max-h-[48vh] w-[min(80vw,85vh)]" />}
      </div>
    );
  }
  const duree = vue.dureePhase || 5000;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[4vmin] px-[5vmin]">
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[3vmin] font-black opacity-90">
        {q.total ? `${q.index + 1} / ${q.total}` : T.plateau.titre}
      </motion.p>
      <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="w-full max-w-[90vw] rounded-xl bg-white px-[4vmin] py-[4vmin] text-center text-[#333] shadow-[0_10px_0_rgba(0,0,0,.25)]">
        <h1 className="text-[6vmin] font-black leading-tight">{q.texte}</h1>
      </motion.div>
      <Badges q={q} difficulte={vue.plateau?.difficulteEnCours} />
      <div className="h-[1.6vmin] w-[60vw] overflow-hidden rounded-full bg-black/30">
        <div className="h-full rounded-full bg-white transition-[width] duration-100 ease-linear" style={{ width: `${restant != null ? (restant / duree) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

export function Reponses(p: PropsEcran) {
  if (p.vue.question?.type === 'blindtest' && p.vue.question.blindtest) return <ReponsesBlindTest {...p} />;
  return <ReponsesClassiques {...p} />;
}

function ReponsesClassiques({ vue, socket, son }: PropsEcran) {
  const q = vue.question!;
  const enVideo = vue.phase === 'video';
  const aMedia = !!q.media;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BandeauQuestion q={q} petit={aMedia} />
      <div className="flex min-h-0 flex-1 items-center gap-[2vmin] px-[3vmin] py-[2vmin]">
        <div className="flex w-[18vmin] shrink-0 justify-center">
          {enVideo ? <span className="text-center text-[2.2vmin] font-black opacity-90">{T.ecran.chronoApresVideo}</span>
            : <CompteARebours fin={vue.finPhase} duree={vue.dureePhase} pause={vue.pause} restantPause={vue.restantPause} />}
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center self-stretch">
          {aMedia ? (
            <MediaVue media={q.media} muet={!son} lecture onFin={() => { if (enVideo) socket.emit('hote:videoFinie', q.index); }}
              className={q.media!.type === 'youtube' ? 'h-full max-w-full' : 'h-full max-h-full w-full'} />
          ) : <InfoType q={q} />}
        </div>
        <div className="flex w-[18vmin] shrink-0 flex-col items-center">
          <motion.div key={vue.nbReponses} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="text-[7vmin] font-black leading-none texte-ombre">{vue.nbReponses}</motion.div>
          <div className="text-[2.4vmin] font-black">{T.ecran.reponses(vue.nbReponses).replace(/^\d+ /, '')}</div>
        </div>
      </div>
      {aMedia && q.type !== 'quiz' && q.type !== 'vraifaux' && q.type !== 'sondage' && <div className="px-[3vmin] pb-[1vmin]"><InfoType q={q} compact /></div>}
      <BlocsReponses q={q} attenuer={enVideo} />
    </div>
  );
}

/** Indication au centre pour les types sans blocs */
function InfoType({ q, compact = false }: { q: QuestionPublique; compact?: boolean }) {
  const cls = compact ? 'text-[2.6vmin]' : 'text-[3.6vmin]';
  if (q.type === 'texte') return <p className={'rounded-xl bg-black/25 px-6 py-4 text-center font-black ' + cls}><Icone nom="clavier" className="mr-2 align-[-0.15em]" />{T.ecran.tapezTel}</p>;
  if (q.type === 'nuage') return <p className={'rounded-xl bg-black/25 px-6 py-4 text-center font-black ' + cls}><Icone nom="nuage" className="mr-2 align-[-0.15em]" />{T.ecran.motsTel}</p>;
  if (q.type === 'curseur' && q.curseur) {
    const c = q.curseur;
    return (
      <div className="w-full max-w-[70vw] rounded-xl bg-black/25 px-8 py-6">
        <div className="h-[2vmin] rounded-full bg-white/40" />
        <div className={'mt-3 flex justify-between font-black ' + cls}><span>{c.min} {c.unite}</span><span>{c.max} {c.unite}</span></div>
      </div>
    );
  }
  if (q.type === 'puzzle' && q.elements) {
    return (
      <div className={'flex w-full max-w-[70vw] flex-col gap-[1vmin] ' + (compact ? 'flex-row flex-wrap justify-center' : '')}>
        {q.elements.map((e, k) => {
          const b = bloc('quiz', e.i);
          return (
            <motion.div key={e.i} initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: k * 0.08 }}
              className={'flex items-center gap-3 rounded-lg px-4 py-[1.2vmin] font-black ombre-relief ' + (compact ? 'text-[2.4vmin]' : 'text-[3.2vmin]')} style={{ background: b.couleur }}>
              <IconeForme forme={b.forme} taille={24} /> {e.texte}
            </motion.div>
          );
        })}
      </div>
    );
  }
  return null;
}

export function BlocsReponses({ q, attenuer = false, bonnes, repartition }: { q: QuestionPublique; attenuer?: boolean; bonnes?: number[]; repartition?: number[] }) {
  if (!q.reponses || !(q.type === 'quiz' || q.type === 'vraifaux' || q.type === 'sondage' || (q.type === 'blindtest' && q.blindtest?.mode === 'qcm'))) return null;
  return (
    <div className={'grid shrink-0 gap-[1.2vmin] px-[1.5vmin] pb-[1.5vmin] ' + (q.reponses.length === 2 ? 'grid-cols-2' : 'grid-cols-2')} style={{ opacity: attenuer ? 0.35 : 1 }}>
      {q.reponses.map((r, i) => {
        const b = bloc(q.type, i);
        const fausse = bonnes && !bonnes.includes(i);
        return (
          <motion.div key={i} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: fausse ? 0.35 : 1 }} transition={{ delay: i * 0.06, type: 'spring', stiffness: 300, damping: 24 }}
            className="flex min-h-[11vh] items-center gap-[2vmin] rounded-lg px-[2.5vmin] py-[1.5vmin] ombre-relief" style={{ background: b.couleur }}>
            <IconeForme forme={b.forme} taille={Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.06)} />
            <span className="flex-1 text-[3.4vmin] font-black leading-tight texte-ombre">{r}</span>
            {bonnes && bonnes.includes(i) && <span className="text-[5vmin] font-black">✓</span>}
            {repartition && <span className="text-[3vmin] font-black">{repartition[i]}</span>}
          </motion.div>
        );
      })}
    </div>
  );
}
