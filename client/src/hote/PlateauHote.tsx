// Mode jeu de plateau : le plateau, les pions, l'objectif, et (dans l'appli) les commandes du modérateur.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { caseApresDeplacement, estCaseQuestion } from '@kapout/shared';
import { useRestant } from '../lib/horloge';
import { T } from '../i18n';
import { Plateau, Losanges, geometriePlateau } from '../composants/Plateau';
import { Pion } from '../composants/Pion';
import * as sons from '../lib/sons';
import type { PropsEcran } from './Ecran';

// dé 3D (three.js) : chargé à part, seulement pour le plateau
const De3D = lazy(() => import('../composants/De3D'));

export function PlateauHote({ vue, socket, controles, son }: PropsEcran) {
  const pl = vue.plateau!;
  const actif = pl.pions.find((p) => p.id === pl.actif);
  const caseActive = actif ? pl.cases[actif.position] : null;
  const [roule, setRoule] = useState(false);
  const [faceAff, setFaceAff] = useState<number | null>(pl.de.valeur);
  const [gagnantVu, setGagnantVu] = useState<string | null>(null);
  const [valeurPhysique, setValeurPhysique] = useState('');

  // animation du dé à chaque nouveau lancer (quel que soit le déclencheur : bouton, Espace, règles automatiques)
  const dernierLancer = useRef(pl.de.lancement);
  useEffect(() => {
    if (!pl.de.lancement || pl.de.lancement === dernierLancer.current || pl.de.valeur == null) return;
    dernierLancer.current = pl.de.lancement;
    const valeur = pl.de.valeur, faces = pl.de.faces;
    if (pl.de.manuel) { setFaceAff(valeur); if (son) sons.revelation(); return; }   // dé physique : pas de roulement
    // le dé 3D roule sur le plateau : la valeur s'affiche quand il s'arrête (au plus tard après quelques secondes)
    setRoule(true);
    setFaceAff(null);
    void faces;
    const t = setTimeout(() => reveler(valeur), 4500);
    return () => clearTimeout(t);
  }, [pl.de.lancement]); // eslint-disable-line
  const reveler = (v: number) => { setRoule((r) => { if (r && son) sons.revelation(); return false; }); setFaceAff(v); };
  // bandeau de l'effet appliqué automatiquement (bonus, malus, récompense)
  const [bandeau, setBandeau] = useState<NonNullable<typeof pl.evenement> | null>(null);
  const dernierEvt = useRef(pl.evenement?.id || 0);
  useEffect(() => {
    const e = pl.evenement;
    if (!e || e.id === dernierEvt.current) return;
    dernierEvt.current = e.id;
    if (e.type === 'de') return;
    setBandeau(e);
    if (son) (e.type === 'malus' ? sons.incorrect() : e.type === 'aleatoire' ? sons.swoosh() : sons.correct());
    const t = setTimeout(() => setBandeau(null), 2300);
    return () => clearTimeout(t);
  }, [pl.evenement?.id]); // eslint-disable-line
  useEffect(() => { if (pl.de.valeur == null) { setFaceAff(null); setRoule(false); } }, [pl.de.valeur]);   // nouveau tour : dé à relancer
  useEffect(() => { if (pl.gagnant && son) sons.fanfare(); }, [pl.gagnant?.id]); // eslint-disable-line

  const nb = pl.cases.length;
  const o = pl.objectif;
  const boucle = o.type === 'tours';
  const circuit = pl.circuit;
  const geo = useMemo(() => geometriePlateau(nb, pl.colonnes, circuit), [nb, pl.colonnes, circuit]);
  const deplacer = (pos: number) => { if (controles && actif) socket.emit('hote:plateauDeplacer', { pionId: actif.id, position: pos }); };
  /** le pion va case par case jusqu'à la case (règles automatiques : la case décide ensuite) */
  const aller = (pos: number) => { if (controles && actif) socket.emit('hote:plateauAller', { pionId: actif.id, position: pos }); };
  /** circuit (pas de sens) : le serveur propose les cases possibles (n < 0 : vers le départ) ; de = valeur du dé */
  const avancerCircuit = (id: string, n: number, de = false) => { if (controles) socket.emit('hote:plateauAvancer', { pionId: id, cases: n, de }); };
  /** une case de plus ou de moins (circuit : une case voisine au choix, ou vers le départ) */
  const unPas = (sens: 1 | -1) => actif && (circuit ? avancerCircuit(actif.id, sens) : deplacer(actif.position + sens));
  const avancer = (n: number, de = false) => actif && (circuit ? avancerCircuit(actif.id, n, de) : aller(caseApresDeplacement(actif.position, n, nb, o.arriveeExacte, boucle)));
  const lancerPhysique = (e: React.FormEvent) => {
    e.preventDefault();
    const v = Math.round(Number(valeurPhysique));
    if (!(v >= 1 && v <= 99)) return;
    socket.emit('hote:plateauDe', { valeur: v });
    setValeurPhysique('');
  };
  const texteObjectif = o.type === 'arrivee' ? T.plateau.objectifs.arrivee : o.type === 'points' ? T.plateau.objectifs.points(o.points) : T.plateau.objectifs.tours(o.tours);
  const toursMax = Math.max(0, ...pl.pions.map((p) => p.tours));
  // les cases viennent de changer de place : bandeau quelques secondes (pas au chargement de l'écran)
  const [melangeVu, setMelangeVu] = useState(pl.melange?.id ?? 0);
  const melangeAff = pl.melange && pl.melange.id !== melangeVu ? pl.melange : null;
  useEffect(() => {
    if (!melangeAff) return;
    if (son) sons.swoosh();
    const t = setTimeout(() => setMelangeVu(melangeAff.id), 2600);
    return () => clearTimeout(t);
  }, [melangeAff?.id]); // eslint-disable-line
  const classes = [...pl.pions].sort((a, b) => (pl.gagnant ? (b.id === pl.gagnant.id ? 1 : 0) - (a.id === pl.gagnant.id ? 1 : 0) : 0)
    || (o.type === 'arrivee' ? b.position - a.position || b.score - a.score : b.score - a.score || b.position - a.position));
  const res = pl.dernierResultat && pl.dernierResultat.pion === pl.actif ? pl.dernierResultat : null;
  /** déplacement d'un pion quelconque (récompense, recul d'un duel) : en avant case par case, en arrière d'un coup */
  const bougerPion = (id: string, cases: number) => {
    const p = pl.pions.find((x) => x.id === id);
    if (!p || !controles) return;
    if (circuit) return avancerCircuit(id, cases);
    if (cases > 0) socket.emit('hote:plateauAller', { pionId: id, position: caseApresDeplacement(p.position, cases, nb, o.arriveeExacte, boucle) });
    else socket.emit('hote:plateauDeplacer', { pionId: id, position: Math.max(0, p.position + cases) });
  };
  // case cible / VS : le choix en attente (ou, sans règles automatiques, l'animateur choisit directement)
  const ch = pl.choix;
  const chemin = ch?.type === 'chemin' ? ch : null;
  const pionChemin = chemin ? pl.pions.find((p) => p.id === chemin.pion) : null;
  const restantChoix = useRestant(ch?.fin ?? null);
  const choixManuel = !ch && !pl.auto && controles && actif && caseActive && (caseActive.type === 'cible' || caseActive.type === 'vs')
    ? pl.pions.filter((p) => (caseActive.type === 'cible' && (caseActive.effet || 0) > 0) || p.id !== actif.id) : null;
  const pionsChoixTous = ch ? pl.pions.filter((p) => ch.cibles.includes(p.id)) : choixManuel;
  // clic sur une case du plateau : un seul pion visé dessus = choisi ; plusieurs = la liste se limite à eux
  const [caseVisee, setCaseVisee] = useState<number | null>(null);
  useEffect(() => setCaseVisee(null), [ch?.type, ch?.pion, ch?.fin]);
  const pionsChoix = caseVisee != null && pionsChoixTous?.some((p) => p.position === caseVisee) ? pionsChoixTous.filter((p) => p.position === caseVisee) : pionsChoixTous;
  const casesCibles = !chemin && pionsChoixTous?.length ? [...new Set(pionsChoixTous.map((p) => p.position))] : null;
  const cliquerCase = (i: number) => {
    if (chemin) return socket.emit('hote:plateauChemin', i);
    const ici = pionsChoixTous?.filter((p) => p.position === i) || [];
    if (ici.length === 1) socket.emit('hote:plateauCible', ici[0].id);
    else if (ici.length > 1) setCaseVisee(i);
  };
  const montrerGagnant = pl.gagnant && gagnantVu !== pl.gagnant.id;

  return (
    <div className="relative flex min-h-0 flex-1 gap-[2vmin] p-[2vmin]">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center">
        <div className="w-full" style={{ maxWidth: `calc((100vh - 8vmin) * ${geo.largeur} / ${geo.hauteur})` }}>
          <div className="plateau-socle p-[1.4vmin]">
            <Plateau colonnes={pl.colonnes} circuit={circuit} proposees={chemin?.destinations ?? casesCibles} onCase={controles && (chemin || casesCibles) ? cliquerCase : undefined} cases={pl.cases} pions={pl.pions} actif={pl.actif} boucle={boucle} dernierTour={pl.dernierTour} melange={pl.melange?.id}
              onCaseDouble={controles ? aller : undefined} onPion={controles && !casesCibles && !chemin ? (id) => socket.emit('hote:plateauActif', id) : undefined}>
              {pl.de.actif && (
                <Suspense fallback={null}>
                  <De3D largeur={geo.largeur} hauteur={geo.hauteur} lancement={pl.de.lancement} valeur={pl.de.valeur} faces={pl.de.faces} manuel={pl.de.manuel} son={son} onArret={reveler} />
                </Suspense>
              )}
            </Plateau>
          </div>
        </div>
      </div>

      <div className="defile flex w-[34vmin] min-w-[270px] shrink-0 flex-col gap-[1.4vmin] overflow-auto pb-20">
        <div className="panneau-sombre px-3 py-2">
          <div className="text-[1.5vmin] font-black uppercase tracking-widest opacity-70">{T.plateau.objectif}</div>
          <div className="text-[2.3vmin] font-black leading-tight">{texteObjectif}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[1.6vmin] font-bold opacity-80">
            <span>{boucle ? T.plateau.toursPlateau(toursMax, o.tours) : T.plateau.tourN(pl.tour)}</span>
            {o.arriveeExacte && <span>{T.plateau.exacte}</span>}
          </div>
        </div>

        {actif && (
          <motion.div key={actif.id} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="panneau-couleur flex items-center gap-3 p-3" style={{ ['--c' as any]: actif.couleur }}>
            <Pion couleur={actif.couleur} forme={actif.forme} className="h-[8vmin] w-auto shrink-0" />
            <div className="min-w-0">
              <div className="text-[1.5vmin] font-black uppercase tracking-widest opacity-85">{T.plateau.tour('').replace(/ : $/, '')}</div>
              <div className="truncate text-[3.2vmin] font-black leading-none texte-ombre">{actif.nom}</div>
              <div className="mt-1 flex items-center gap-2 text-[1.7vmin] font-bold">
                {T.plateau.caseN(actif.position + 1)} / {nb}{boucle ? ` · ${T.plateau.toursFaits(actif.tours)}` : ''}
                {estCaseQuestion(caseActive?.type) && caseActive!.difficulte && <span className="bg-white/90 px-1.5 py-0.5"><Losanges d={caseActive!.difficulte!} taille="0.65em" /></span>}
              </div>
            </div>
          </motion.div>
        )}

        {chemin && (
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="panneau-couleur flex flex-col gap-2 p-3" style={{ ['--c' as any]: '#d89e00' }}>
            <div className="text-[2.2vmin] font-black leading-tight texte-ombre">
              {T.plateau.choixChemin(pionChemin?.nom || '', chemin.effet || 0, chemin.jusqua)}
              {restantChoix != null && <div className="text-[1.6vmin] font-bold opacity-90">{T.plateau.tirage(Math.ceil(restantChoix / 1000))}</div>}
            </div>
            {controles && (
              <>
                <div className="text-xs font-bold opacity-90">{T.plateau.choisirCase}</div>
                <div className="flex flex-wrap gap-1.5">
                  {(chemin.destinations || []).map((d) => (
                    <button key={d} className="btn btn-blanc min-w-[2.6rem] !px-2 !py-1.5 text-sm" title={T.plateau.destination(d + 1, T.plateauEditeur.types[pl.cases[d]?.type] || '')} onClick={() => socket.emit('hote:plateauChemin', d)}>
                      {d + 1}
                    </button>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        )}

        {!chemin && (ch || pionsChoix?.length) && actif ? (
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="panneau-couleur flex flex-col gap-2 p-3" style={{ ['--c' as any]: (ch?.type ?? caseActive?.type) === 'vs' ? '#ef7a1a' : '#8e3fd6' }}>
            {ch && (
              <div className="text-[2.2vmin] font-black leading-tight texte-ombre">
                {ch.type === 'vs' ? T.plateau.choixVs(actif.nom) : T.plateau.choixCible(actif.nom, ch.effet || 0)}
                {restantChoix != null && <div className="text-[1.6vmin] font-bold opacity-90">{T.plateau.tirage(Math.ceil(restantChoix / 1000))}</div>}
              </div>
            )}
            {controles && pionsChoix && pionsChoix.length > 0 && (
              <>
                <div className="text-xs font-bold opacity-90">
                  {ch ? T.plateau.choisirPlace : caseActive?.type === 'vs' ? T.plateau.choisirAdversaire : T.plateau.donnerCible(caseActive?.effet || 0)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pionsChoix.map((p) => (
                    <button key={p.id} className="btn btn-blanc flex items-center gap-1.5 !px-2 !py-1.5 text-sm" onClick={() => socket.emit('hote:plateauCible', p.id)}>
                      <Pion couleur={p.couleur} forme={p.forme} className="h-5 w-auto" /> {p.nom}
                    </button>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        ) : null}

        {pl.de.actif && (
          <div className="panneau-sombre flex items-center gap-3 p-3">
            <motion.div key={faceAff ?? 'x'} initial={{ scale: roule ? 1 : 0.6 }} animate={roule ? { opacity: [0.4, 1, 0.4] } : { scale: 1, opacity: 1 }} transition={roule ? { repeat: Infinity, duration: 0.8 } : { type: 'spring', stiffness: 320, damping: 14 }}
              className="de flex h-[9vmin] w-[9vmin] shrink-0 items-center justify-center text-[5vmin] font-black">
              {roule ? '…' : faceAff ?? '?'}
            </motion.div>
            {controles && (
              <div className="flex flex-1 flex-col gap-2">
                <button className={'btn !py-2 text-sm ' + (pl.auto ? 'btn-vert !py-3 text-base' : 'btn-blanc')} onClick={() => socket.emit('hote:plateauDe')} disabled={roule || (pl.auto && pl.de.valeur != null)}>{T.plateau.lancerDe}{pl.auto ? ' · ' + T.plateau.espace : ''}</button>
                {!pl.auto && pl.de.valeur && actif && !roule && (
                  <button className="btn btn-vert !py-2 text-sm" onClick={() => avancer(pl.de.valeur!, true)}>{T.plateau.avancer(pl.de.valeur)}</button>
                )}
                {/* dé physique : la valeur tapée remplace le jet */}
                <form className="flex gap-1.5" onSubmit={lancerPhysique} title={T.plateau.dePhysiqueAide}>
                  <input type="number" min={1} max={99} inputMode="numeric" placeholder={T.plateau.dePhysique} value={valeurPhysique}
                    onChange={(e) => setValeurPhysique(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
                    className="champ min-w-0 flex-1 !px-2 !py-1.5 text-center text-sm font-black" />
                  <button type="submit" className="btn btn-blanc !px-3 !py-1.5 text-sm" disabled={!valeurPhysique || roule || (pl.auto && pl.de.valeur != null)}>OK</button>
                </form>
              </div>
            )}
          </div>
        )}

        {controles && actif && (
          <div className="panneau-sombre flex flex-col gap-2 p-3">
            {!pl.auto && res && res.mouvements.map((m, k) => {
              const p = pl.pions.find((x) => x.id === m.pion);
              return p && (
                <motion.button key={k} initial={{ scale: 0.9 }} animate={{ scale: 1 }} className={'btn !py-2.5 text-sm ' + (m.cases > 0 ? 'btn-vert' : 'btn-rouge')} onClick={() => bougerPion(m.pion, m.cases)}>
                  <Losanges d={res.difficulte} taille="0.6em" plein="#fff" vide="rgba(255,255,255,.3)" /> {T.plateau.deplacerPion(p.nom, m.cases)}
                </motion.button>
              );
            })}
            <div className="flex gap-2">
              <button className="btn btn-noir flex-1 !py-2" title={T.plateau.reculer} onClick={() => unPas(-1)}>−1</button>
              <button className="btn btn-noir flex-1 !py-2" title={T.plateau.avancer1} onClick={() => unPas(1)}>+1</button>
            </div>
            {pl.auto && <p className="text-xs font-bold opacity-80">{T.plateau.reglesAuto}</p>}
            {!pl.auto && caseActive && (caseActive.type === 'bonus' || caseActive.type === 'malus') && caseActive.effet ? (
              <button className="btn btn-blanc !py-2 text-sm" onClick={() => (caseActive.effet! > 0 || circuit ? avancer(caseActive.effet!) : deplacer(actif.position + caseActive.effet!))}>
                {caseActive.type === 'bonus' ? T.plateau.bonus(caseActive.effet) : T.plateau.malus(caseActive.effet)} · {T.plateau.appliquer}
              </button>
            ) : null}
            <button className="btn btn-blanc py-3 text-base" onClick={() => socket.emit('hote:plateauQuestion', {})}>{caseActive?.aQuestion ? T.plateau.poserQuestion : T.plateau.questionHasard}</button>
            <button className="btn btn-violet !py-2 text-sm" onClick={() => socket.emit('hote:plateauTourSuivant')}>{T.plateau.tourSuivant} →</button>
            <p className="text-xs font-bold opacity-75">{T.plateau.deplacerAide}. {T.plateau.choisirPion}.</p>
          </div>
        )}

        <div className="panneau-sombre p-3">
          <div className="mb-2 text-[1.5vmin] font-black uppercase tracking-widest opacity-70">{T.ecran.classement}</div>
          {classes.slice(0, 12).map((p, i) => (
            <motion.button layout key={p.id} disabled={!controles} onClick={() => socket.emit('hote:plateauActif', p.id)}
              className={'mb-1 flex w-full items-center gap-2 px-2 py-1 text-left font-bold ' + (p.id === pl.actif ? 'bg-white/20' : 'hover:bg-white/10') + (controles ? '' : ' !cursor-default')}>
              <span className="w-5 text-sm opacity-80">{i + 1}</span>
              <Pion couleur={p.couleur} forme={p.forme} className="h-6 w-auto shrink-0" />
              <span className="flex-1 truncate">{p.nom}{p.membres != null ? ` (${p.membres})` : ''}</span>
              <span className="text-xs opacity-80">{boucle && p.tours ? `${T.plateau.toursCourt(p.tours)} · ` : ''}{T.plateau.caseN(p.position + 1)}</span>
              <span className="w-14 text-right text-sm tabular-nums">{p.score}</span>
            </motion.button>
          ))}
          {!pl.pions.length && <p className="text-sm opacity-70">{T.ecran.personne}</p>}
        </div>
        {caseActive && T.plateauEditeur.typesAide[caseActive.type] && <p className="text-center text-xs font-bold opacity-60">{T.plateauEditeur.types[caseActive.type]} : {T.plateauEditeur.typesAide[caseActive.type]}</p>}
      </div>

      <AnimatePresence>
        {melangeAff && (
          <motion.div key={'m' + melangeAff.id} initial={{ scale: 0.4, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ opacity: 0, y: -20 }}
            className="pointer-events-none absolute left-1/2 top-[30%] z-30 -translate-x-1/2 panneau-couleur px-[4vmin] py-[2vmin] text-center" style={{ ['--c' as any]: '#2d9cdb' }}>
            <div className="text-[4.5vmin] font-black leading-tight texte-ombre">{T.plateau.melangeCases}</div>
            <div className="text-[2.2vmin] font-bold opacity-90">{circuit ? T.plateau.melangeDepart : T.plateau.melangeTour(melangeAff.tour)}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* objectif atteint */}
      <AnimatePresence>
        {montrerGagnant && pl.gagnant && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-30 flex items-center justify-center bg-black/55">
            <motion.div initial={{ scale: 0.6, rotate: -3 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }}
              className="panneau-couleur flex flex-col items-center gap-3 px-[6vmin] py-[4vmin] text-center" style={{ ['--c' as any]: pl.gagnant.couleur }}>
              <motion.div animate={{ y: [0, -14, 0] }} transition={{ repeat: Infinity, duration: 0.9 }}><Pion couleur={pl.gagnant.couleur} forme={pl.pions.find((x) => x.id === pl.gagnant!.id)?.forme} className="h-[22vmin] w-auto" /></motion.div>
              <div className="text-[6vmin] font-black leading-none texte-ombre">{pl.gagnant.nom}</div>
              <div className="text-[3vmin] font-black">{T.plateau.gagne}</div>
              {controles && (
                <div className="mt-2 flex gap-3">
                  <button className="btn btn-blanc text-lg" onClick={() => socket.emit('hote:terminer')}>{T.plateau.voirPodium}</button>
                  <button className="btn btn-noir text-lg" onClick={() => setGagnantVu(pl.gagnant!.id)}>{T.plateau.continuer}</button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {bandeau && (() => {
          const p = pl.pions.find((x) => x.id === bandeau.pion);
          const couleur = bandeau.type === 'malus' ? '#e21b3c' : bandeau.type === 'bonus' ? '#1368ce' : bandeau.type === 'aleatoire' ? '#3d4fc4' : '#26890c';
          const texte = bandeau.type === 'malus' ? T.plateau.malus(bandeau.cases) : bandeau.type === 'bonus' ? T.plateau.bonus(bandeau.cases) : bandeau.type === 'aleatoire' ? T.plateau.aleatoire : T.plateau.recompense(bandeau.cases);
          return (
            <motion.div key={bandeau.id} initial={{ scaleX: 0, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }} exit={{ opacity: 0, y: -20 }}
              className="pointer-events-none absolute left-1/2 top-[38%] z-30 -translate-x-1/2 panneau-couleur px-[4vmin] py-[2vmin] text-center" style={{ ['--c' as any]: couleur }}>
              {p && <div className="text-[2vmin] font-black uppercase tracking-widest opacity-90">{p.nom}</div>}
              <div className="text-[5vmin] font-black leading-none texte-ombre">{texte}</div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
