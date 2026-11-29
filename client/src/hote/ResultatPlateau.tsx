// Mode plateau : qui répond (duel, tout le monde) pendant la question, et ce que la question change sur le plateau.
import { motion } from 'framer-motion';
import type { VueHote } from '@kapout/shared';
import { T } from '../i18n';
import { Pion } from '../composants/Pion';

/** bandeau en haut de l'écran pendant une question de case spéciale (duel, tout le monde répond) */
export function BandeauModePlateau({ vue }: { vue: VueHote }) {
  const pl = vue.plateau;
  if (!pl?.modeQuestion || pl.modeQuestion === 'actif' || !['annonce', 'video', 'reponses'].includes(vue.phase)) return null;
  const a = pl.pions.find((p) => p.id === pl.actif), b = pl.pions.find((p) => p.id === pl.adversaire);
  const duel = pl.modeQuestion === 'vs' && a && b;
  return (
    <motion.div initial={{ y: -40 }} animate={{ y: 0 }}
      className={'flex shrink-0 items-center justify-center gap-[2vmin] px-4 py-[1vmin] text-[2.6vmin] font-black text-white ' + (duel ? 'bg-[#ef7a1a]' : 'bg-[#12a39a]')}>
      {duel ? (
        <>
          <Pion couleur={a.couleur} forme={a.forme} className="h-[4vmin] w-auto" />
          <span className="texte-ombre">{T.plateau.duel(a.nom, b.nom)}</span>
          <Pion couleur={b.couleur} forme={b.forme} className="h-[4vmin] w-auto" />
        </>
      ) : <span className="texte-ombre">{T.plateau.modes[pl.modeQuestion]}</span>}
    </motion.div>
  );
}

/** résultat de la question sur le plateau (écran des résultats) */
export function BandeauResultatPlateau({ vue }: { vue: VueHote }) {
  const pl = vue.plateau;
  const r = pl?.dernierResultat;
  if (!pl || !r) return null;
  const pion = (id?: string | null) => (id ? pl.pions.find((p) => p.id === id) : undefined);
  let texte = '', ok: boolean | null = null, sous = '';
  let p = pion(r.pion);
  if (r.mode === 'actif') {
    if (r.correcte == null || !p) return null;
    ok = r.correcte;
    texte = `${p.nom} : ${r.correcte ? T.plateau.bonne : T.plateau.mauvaise}`;
    if (r.correcte && r.cases > 0) sous = T.plateau.recompense(r.cases);
  } else if (r.mode === 'tousBonnes') {
    texte = T.plateau.tousBonnesRes; p = undefined;
  } else {
    const g = pion(r.gagnant);
    p = g;
    ok = !!g;
    if (r.mode === 'tousRapide') {
      texte = g ? T.plateau.plusRapide(g.nom) : T.plateau.personneRapide;
      if (g && r.cases > 0) sous = T.plateau.recompense(r.cases);
    } else {
      texte = g ? T.plateau.gagneDuel(g.nom) : T.plateau.personneDuel;
      const perdant = pion(r.perdant);
      sous = [g && r.cases > 0 ? T.plateau.recompense(r.cases) : '', perdant && (r.recul || r.perte) ? T.plateau.penalite(perdant.nom, r.recul || 0, r.perte || 0) : ''].filter(Boolean).join(' · ');
    }
  }
  return (
    <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.4 }}
      className={'mx-auto mt-[2vmin] flex shrink-0 items-center gap-3 px-6 py-2 font-black text-white shadow-lg ' + (ok == null ? 'bg-[#1368ce]' : ok ? 'bg-[#66bf39]' : 'bg-[#ff3355]')}>
      {p && <Pion couleur={p.couleur} forme={p.forme} className="h-[5vmin] w-auto" />}
      <span className="flex flex-col">
        <span className="text-[3.4vmin] leading-tight">{texte}</span>
        {sous && <span className="text-[2.2vmin] opacity-90">{sous}</span>}
      </span>
    </motion.div>
  );
}
