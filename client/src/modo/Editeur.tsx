// Éditeur de quiz : vignettes à gauche (glisser pour réordonner), aperçu au centre, réglages à droite.
// Enregistrement automatique (1 s après la dernière modification).
import { useCallback, useEffect, useRef, useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  type Quiz, type Question, type TypeQuestion, TYPES_QUESTION, TEMPS_POSSIBLES,
  nouvelleQuestion, adapterType, problemesQuestion, nouvelId, plateauParDefaut, normaliserQuiz,
  MUSIQUES, PLAYLISTS, ficheMusique, type Playlist, aDesChoix, miniatureYoutube
} from '@kapout/shared';
import { api, urlMedia } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Logo } from '../composants/Logo';
import { Modale } from '../composants/Modale';
import { bloc } from "../composants/Formes";
import { EditeurQuestion } from './EditeurQuestion';
import { EditeurPlateau, ChoixDifficulte } from './EditeurPlateau';
import { ModaleIA } from './ModaleIA';
import { ModaleVerif } from './ModaleVerif';
import { ModaleMedia } from './ModaleMedia';
import { Icone } from '../composants/Icone';

interface Props { id: string; onRetour: () => void; onJouer: (id: string) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void; onParametres: () => void }

const ICONES: Record<TypeQuestion, string> = { quiz: '◆', vraifaux: '✓✗', texte: '⌨', curseur: '⟷', puzzle: '⇅', sondage: '▥', nuage: '☁', diapo: '▭', blindtest: '♫' };

export function Editeur({ id, onRetour, onJouer, notifier, onParametres }: Props) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [sel, setSel] = useState(0);
  const [onglet, setOnglet] = useState<'questions' | 'plateau'>('questions');
  const [etat, setEtat] = useState<'ok' | 'attente' | 'enreg' | 'erreur'>('ok');
  const [reglages, setReglages] = useState(false);
  const [ia, setIa] = useState(false);
  const [verif, setVerif] = useState(false);
  const [ajout, setAjout] = useState(false);
  const [iaMusique, setIaMusique] = useState(false);
  /** l'IA lit les fiches des musiques et choisit la bande originale + la musique de chaque question */
  const choisirMusiquesIA = async () => {
    if (!quiz) return;
    setIaMusique(true);
    try {
      const r = await api<{ bandeOriginale: Playlist; questions: { id: string; musique: string }[]; raison: string }>('/ia/musiques', { methode: 'POST', corps: quiz });
      const m = new Map(r.questions.map((x) => [x.id, x.musique]));
      modifier((z) => ({ ...z, bandeOriginale: r.bandeOriginale, questions: z.questions.map((x) => (m.has(x.id) ? { ...x, musique: m.get(x.id) } : x)) }));
      notifier(T.musiques.choisies(T.ecran.playlists[r.bandeOriginale], r.questions.length) + (r.raison ? ' ' + r.raison : ''), 'ok');
    } catch (e: any) { notifier(texteErreur(e.message), 'erreur'); }
    finally { setIaMusique(false); }
  };
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dernier = useRef<Quiz | null>(null);

  useEffect(() => {
    api<Quiz>(`/quiz/${id}`).then((q) => setQuiz(normaliserQuiz(q))).catch((e) => { notifier(texteErreur(e.message), 'erreur'); onRetour(); });
  }, [id]); // eslint-disable-line

  const enregistrer = useCallback(async (q: Quiz) => {
    setEtat('enreg');
    try { await api(`/quiz/${q.id}`, { methode: 'PUT', corps: q }); setEtat((e) => (dernier.current === q ? 'ok' : e)); }
    catch { setEtat('erreur'); }
  }, []);

  const modifier = useCallback((f: (q: Quiz) => Quiz) => {
    setQuiz((q) => {
      if (!q) return q;
      const n = { ...f(q), modifie: Date.now() };
      dernier.current = n;
      setEtat('attente');
      clearTimeout(minuteur.current);
      minuteur.current = setTimeout(() => enregistrer(n), 900);
      return n;
    });
  }, [enregistrer]);

  // enregistrer tout de suite en quittant
  const sortir = async (puis: () => void) => {
    clearTimeout(minuteur.current);
    if (dernier.current && etat !== 'ok') await enregistrer(dernier.current);
    puis();
  };
  useEffect(() => () => { clearTimeout(minuteur.current); if (dernier.current) api(`/quiz/${dernier.current.id}`, { methode: 'PUT', corps: dernier.current }).catch(() => {}); }, []);

  const capteurs = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  if (!quiz) return <div className="flex h-full items-center justify-center font-bold text-gray-500">{T.commun.chargement}</div>;

  const qs = quiz.questions;
  const q = qs[Math.min(sel, qs.length - 1)];
  const majQuestion = (n: Question) => modifier((z) => ({ ...z, questions: z.questions.map((x) => (x.id === n.id ? n : x)) }));
  const ajouter = (type: TypeQuestion) => {
    const n = nouvelleQuestion(type);
    modifier((z) => { const l = [...z.questions]; l.splice(sel + 1, 0, n); return { ...z, questions: l }; });
    setSel(sel + 1); setAjout(false);
  };
  const dupliquer = (i: number) => {
    const n = { ...structuredClone(qs[i]), id: nouvelId() };
    modifier((z) => { const l = [...z.questions]; l.splice(i + 1, 0, n); return { ...z, questions: l }; });
    setSel(i + 1);
  };
  const supprimer = (i: number) => {
    if (qs.length <= 1) return;
    const idq = qs[i].id;
    modifier((z) => ({
      ...z, questions: z.questions.filter((_, k) => k !== i),
      plateau: z.plateau ? { ...z.plateau, cases: z.plateau.cases.map((c) => (c.questionId === idq ? { ...c, questionId: null } : c)) } : z.plateau
    }));
    setSel(Math.max(0, i - (i >= qs.length - 1 ? 1 : 0)));
  };
  const finGlisser = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const a = qs.findIndex((x) => x.id === e.active.id), b = qs.findIndex((x) => x.id === e.over!.id);
    modifier((z) => ({ ...z, questions: arrayMove(z.questions, a, b) }));
    if (sel === a) setSel(b);
  };
  const incompletes = qs.filter((x) => problemesQuestion(x).length).length;

  return (
    <div className="flex h-full flex-col">
      {/* barre du haut */}
      <header className="flex items-center gap-3 bg-white px-4 py-2 shadow-md [&_.btn]:whitespace-nowrap">
        <button className="shrink-0" onClick={() => sortir(onRetour)} title={T.commun.retour}><Logo taille={34} clair={false} /></button>
        <button className="flex min-w-0 items-center gap-2 rounded-lg border-2 border-gray-200 px-3 py-1.5 text-left hover:border-k-violet" onClick={() => setReglages(true)}>
          <span className="max-w-[28vw] truncate font-black">{quiz.titre || T.editeur.titrePlaceholder}</span>
          <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-black text-gray-600">{T.editeur.reglages}</span>
        </button>
        {quiz.mode === 'plateau' && (
          <div className="ml-2 flex rounded-lg bg-gray-100 p-1">
            {(['questions', 'plateau'] as const).map((o) => (
              <button key={o} onClick={() => setOnglet(o)} className={'rounded-md px-4 py-1 text-sm font-black ' + (onglet === o ? 'bg-white text-k-violet shadow' : 'text-gray-500')}>
                {o === 'questions' ? T.editeur.questionsOnglet : <><Icone nom="de" className="mr-1.5 align-[-0.15em]" />{T.editeur.plateau}</>}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1" />
        <span className={'text-sm font-bold ' + (etat === 'erreur' ? 'text-[#e21b3c]' : 'text-gray-400')}>
          {etat === 'ok' ? '✓ ' + T.commun.enregistre : etat === 'erreur' ? T.commun.erreur : T.commun.enregistrement}
        </span>
        <button className="btn btn-gris !py-2" onClick={() => setVerif(true)} title={T.verif.aide}><Icone nom="bouclier" /> {T.verif.bouton}</button>
        <button className="btn btn-gris !py-2" onClick={() => setIa(true)}><Icone nom="etincelle" /> {T.editeur.ia}</button>
        <button className="btn btn-violet !py-2" onClick={() => sortir(() => onJouer(quiz.id))} title={incompletes ? T.modo.incompletes(incompletes) : undefined}>▶ {T.editeur.tester}</button>
        <button className="btn btn-vert !py-2" onClick={() => sortir(onRetour)}>{T.commun.enregistrer}</button>
      </header>

      {onglet === 'plateau' && quiz.plateau ? (
        <EditeurPlateau quiz={quiz} modifier={modifier} />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* vignettes */}
          <aside className="defile flex w-56 shrink-0 flex-col gap-2 overflow-y-auto bg-white p-3 shadow-[2px_0_6px_rgba(0,0,0,.06)]">
            <DndContext sensors={capteurs} collisionDetection={closestCenter} onDragEnd={finGlisser}>
              <SortableContext items={qs.map((x) => x.id)} strategy={verticalListSortingStrategy}>
                {qs.map((x, i) => (
                  <Vignette key={x.id} q={x} i={i} actif={i === sel} onClick={() => setSel(i)} onDupliquer={() => dupliquer(i)} onSupprimer={qs.length > 1 ? () => supprimer(i) : undefined} />
                ))}
              </SortableContext>
            </DndContext>
            <button className="btn btn-violet mt-1 w-full !py-2" onClick={() => setAjout(true)}>＋ {T.editeur.ajouter}</button>
          </aside>
          {/* question */}
          <EditeurQuestion key={q.id} q={q} onChange={majQuestion} notifier={notifier} />
          {/* réglages de la question */}
          <aside className="defile w-72 shrink-0 overflow-y-auto bg-white p-4 shadow-[-2px_0_6px_rgba(0,0,0,.06)]">
            <Reglage titre={T.editeur.type}>
              <select className="champ" value={q.type} onChange={(e) => majQuestion(adapterType(q, e.target.value as TypeQuestion))}>
                {TYPES_QUESTION.map((t) => <option key={t} value={t}>{T.types[t]}</option>)}
              </select>
              <p className="mt-1 text-xs font-bold text-gray-400">{T.typesAide[q.type]}</p>
            </Reglage>
            {q.type !== 'diapo' && (
              <Reglage titre={T.editeur.temps}>
                <select className="champ" value={q.temps} onChange={(e) => majQuestion({ ...q, temps: +e.target.value })}>
                  {TEMPS_POSSIBLES.map((t) => <option key={t} value={t}>{t < 60 ? `${t} s` : `${t / 60} min`}</option>)}
                </select>
              </Reglage>
            )}
            {!['sondage', 'nuage', 'diapo'].includes(q.type) && (
              <Reglage titre={T.editeur.points}>
                <select className="champ" value={q.points} onChange={(e) => majQuestion({ ...q, points: e.target.value as Question['points'] })}>
                  {(['standard', 'double', 'aucun'] as const).map((p) => <option key={p} value={p}>{T.points[p]}</option>)}
                </select>
              </Reglage>
            )}
            {quiz.mode === 'plateau' && q.type !== 'diapo' && (
              <Reglage titre={T.plateauEditeur.difficulteQuestion}>
                <ChoixDifficulte valeur={q.difficulte || 'moyen'} onChange={(d) => majQuestion({ ...q, difficulte: d })} />
              </Reglage>
            )}
            {q.type !== 'diapo' && q.type !== 'blindtest' && (
              <Reglage titre={T.musiques.musiqueQuestion}>
                <select className="champ" value={q.musique || ''} onChange={(e) => majQuestion({ ...q, musique: e.target.value || undefined })}>
                  <option value="">{T.musiques.selonPartie}</option>
                  {PLAYLISTS.filter((l) => l !== 'melange').map((l) => (
                    <optgroup key={l} label={T.ecran.playlists[l]}>
                      {MUSIQUES.filter((m) => m.playlist === l && m.ambiances.includes('question')).map((m) => <option key={m.id} value={m.id}>{m.titre} · {m.style}</option>)}
                    </optgroup>
                  ))}
                </select>
                {ficheMusique(q.musique) && <p className="mt-1 text-xs font-bold text-gray-400">{T.musiques.fiche(ficheMusique(q.musique)!)}</p>}
                {q.son && (
                  <div className="mt-2 flex items-center gap-2 text-sm font-bold">
                    <Icone nom="son" /> <span className="flex-1">{T.ia.bruitage}</span>
                    <button className="btn btn-gris !px-2 !py-1 text-xs" onClick={() => { new Audio('/' + q.son).play().catch(() => {}); }}><Icone nom="lecture" /></button>
                    <button className="btn btn-gris !px-2 !py-1 text-xs" onClick={() => majQuestion({ ...q, son: undefined })}><Icone nom="croix" /></button>
                  </div>
                )}
                <button className="btn btn-gris mt-2 w-full !py-1.5 text-xs" disabled={iaMusique} onClick={() => choisirMusiquesIA()}><Icone nom="etincelle" /> {iaMusique ? T.musiques.enCours : T.musiques.iaToutes}</button>
              </Reglage>
            )}
            {q.type === 'quiz' && (
              <Reglage titre={T.editeur.choix}>
                <select className="champ" value={q.multiple ? '1' : '0'} onChange={(e) => majQuestion({ ...q, multiple: e.target.value === '1' })}>
                  <option value="0">{T.editeur.choixUnique}</option>
                  <option value="1">{T.editeur.choixMultiple}</option>
                </select>
              </Reglage>
            )}
            {q.media?.type === 'youtube' && q.type !== 'diapo' && q.type !== 'blindtest' && (
              <Reglage titre={T.editeur.chrono}>
                <select className="champ" value={q.chronoApresVideo ? '1' : '0'} onChange={(e) => majQuestion({ ...q, chronoApresVideo: e.target.value === '1' })}>
                  <option value="0">{T.editeur.chronoPendant}</option>
                  <option value="1">{T.editeur.chronoApres}</option>
                </select>
              </Reglage>
            )}
            <div className="mt-6 flex gap-2">
              <button className="btn btn-gris flex-1 !py-2 text-sm" onClick={() => dupliquer(sel)}>⧉ {T.commun.dupliquer}</button>
              <button className="btn btn-gris flex-1 !py-2 text-sm" disabled={qs.length <= 1} onClick={() => supprimer(sel)}><Icone nom="corbeille" /> {T.commun.supprimer}</button>
            </div>
          </aside>
        </div>
      )}

      {/* choix du type de question */}
      <Modale ouverte={ajout} onFermer={() => setAjout(false)} largeur={640} titre={T.editeur.ajouterQuestion}>
        <div className="grid grid-cols-2 gap-3">
          {TYPES_QUESTION.map((t) => (
            <button key={t} onClick={() => ajouter(t)} className="flex items-center gap-3 rounded-xl border-2 border-gray-200 p-3 text-left hover:border-k-violet hover:bg-k-violet/5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-k-violet text-lg font-black text-white">{ICONES[t]}</span>
              <span><span className="block font-black">{T.types[t]}</span><span className="text-xs font-bold text-gray-500">{T.typesAide[t]}</span></span>
            </button>
          ))}
        </div>
      </Modale>

      <ModaleReglages ouverte={reglages} onFermer={() => setReglages(false)} quiz={quiz} modifier={modifier} notifier={notifier} iaMusique={iaMusique} onIaMusique={choisirMusiquesIA} />
      <ModaleVerif ouverte={verif} onFermer={() => setVerif(false)} quiz={quiz} modifier={modifier} notifier={notifier} onParametres={() => sortir(onParametres)} />
      <ModaleIA ouverte={ia} onFermer={() => setIa(false)} onParametres={() => sortir(onParametres)} existantes={quiz.questions}
        onAjouter={(nouvelles) => {
          // remplace la question vide du nouveau quiz plutôt que de la garder
          modifier((z) => {
            const vide = z.questions.length === 1 && !z.questions[0].texte.trim();
            return { ...z, questions: vide ? nouvelles : [...z.questions, ...nouvelles] };
          });
          setSel(qs.length === 1 && !qs[0].texte.trim() ? 0 : qs.length);
          notifier(T.ia.ajouter(nouvelles.length).replace('Ajouter', '✓'));
        }} />
    </div>
  );
}

function Reglage({ titre, children }: { titre: string; children: React.ReactNode }) {
  return <div className="mb-4"><label className="mb-1 block text-sm font-black text-gray-600">{titre}</label>{children}</div>;
}

function Vignette({ q, i, actif, onClick, onDupliquer, onSupprimer }: { q: Question; i: number; actif: boolean; onClick: () => void; onDupliquer: () => void; onSupprimer?: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const pb = problemesQuestion(q);
  // blind test : pochette ou miniature YouTube ; cases de réponses seulement en QCM (en libre / buzzer elles restent vides)
  const bt = q.type === 'blindtest' ? q.blindtest : undefined;
  const imageBt = bt ? (bt.pochette ? urlMedia(bt.pochette) : bt.source?.type === 'youtube' ? miniatureYoutube(bt.source.id) : null) : null;
  const morceau = bt ? [bt.titre, bt.artiste].map((x) => x.trim()).filter(Boolean).join(' — ') : '';
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined }} {...attributes} {...listeners}
      onClick={onClick} className={'group relative cursor-pointer rounded-lg border-2 p-2 ' + (actif ? 'border-k-violet bg-k-violet/10' : 'border-transparent bg-gray-50 hover:bg-gray-100') + (isDragging ? ' shadow-xl' : '')}>
      <div className="mb-1 flex items-center gap-1 text-xs font-black text-gray-500">
        <span>{i + 1}</span><span className="truncate">{T.types[q.type]}</span>
        {pb.length > 0 && <span className="ml-auto rounded-full bg-[#e21b3c] px-1.5 text-[10px] text-white" title={pb.join('\n')}>!</span>}
      </div>
      <div className="rounded bg-white p-1.5 shadow-sm">
        <p className="truncate text-center text-[11px] font-bold">{q.texte || '…'}</p>
        <div className="my-1 flex h-7 items-center justify-center">
          {bt ? (imageBt ? <img src={imageBt} alt="" className="h-full rounded object-contain" /> : <span className={'text-lg font-black ' + (bt.source ? 'text-k-violet' : 'text-gray-300')}>♫</span>)
            : q.media?.type === 'image' ? <img src={urlMedia(q.media.src)} alt="" className="h-full rounded object-contain" />
            : q.media?.type === 'youtube' ? <span className="text-sm">▶️</span> : <span className="text-gray-300">▢</span>}
        </div>
        {bt && bt.mode !== 'qcm' && (
          <p className="truncate text-center text-[10px] font-bold text-gray-500">{T.blindtest.modes[bt.mode]}{morceau ? ' · ' + morceau : ''}</p>
        )}
        {q.reponses && aDesChoix(q) && (
          <div className="grid grid-cols-2 gap-0.5">
            {q.reponses.map((r, k) => {
              const b = bloc(q.type, k);
              return <div key={k} className="flex h-2.5 items-center justify-end rounded-sm pr-0.5" style={{ background: b.couleur, opacity: r.texte.trim() ? 1 : 0.35 }}>{r.correcte && q.type !== 'sondage' && <span className="text-[7px] leading-none text-white">✓</span>}</div>;
            })}
          </div>
        )}
      </div>
      <div className="absolute -right-1 top-6 hidden flex-col gap-1 group-hover:flex">
        <button className="rounded bg-white px-1 text-xs shadow" title={T.editeur.dupliquerQuestion} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onDupliquer(); }}>⧉</button>
        {onSupprimer && <button className="rounded bg-white px-1 text-xs shadow" title={T.editeur.supprimerQuestion} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onSupprimer(); }}>🗑</button>}
      </div>
    </div>
  );
}

function ModaleReglages({ ouverte, onFermer, quiz, modifier, notifier, iaMusique, onIaMusique }: { ouverte: boolean; onFermer: () => void; quiz: Quiz; modifier: (f: (q: Quiz) => Quiz) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void; iaMusique: boolean; onIaMusique: () => void }) {
  const [media, setMedia] = useState(false);
  return (
    <Modale ouverte={ouverte} onFermer={onFermer} largeur={620} titre={T.editeur.reglages}>
      <div className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-sm font-black text-gray-600">{T.editeur.titrePlaceholder}</label>
          <input className="champ" maxLength={120} value={quiz.titre} onChange={(e) => modifier((z) => ({ ...z, titre: e.target.value }))} autoFocus />
        </div>
        <div>
          <label className="mb-1 block text-sm font-black text-gray-600">{T.editeur.description}</label>
          <textarea className="champ min-h-20" maxLength={1000} value={quiz.description} onChange={(e) => modifier((z) => ({ ...z, description: e.target.value }))} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-black text-gray-600">{T.editeur.couverture}</label>
          <div className="flex items-center gap-3">
            {quiz.couverture ? <img src={urlMedia(quiz.couverture)} alt="" className="h-20 rounded-lg object-cover shadow" /> : <div className="flex h-20 w-32 items-center justify-center rounded-lg bg-gray-100 text-2xl text-gray-300">🖼</div>}
            <button className="btn btn-gris !py-2 text-sm" onClick={() => setMedia(true)}>{quiz.couverture ? T.editeur.changerMedia : T.editeur.ajouterMedia}</button>
            {quiz.couverture && <button className="btn btn-gris !py-2 text-sm" onClick={() => modifier((z) => ({ ...z, couverture: null }))}>{T.editeur.retirerMedia}</button>}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-black text-gray-600">{T.editeur.mode}</label>
          <div className="grid grid-cols-2 gap-3">
            {(['classique', 'plateau'] as const).map((m) => (
              <button key={m} onClick={() => modifier((z) => ({ ...z, mode: m, plateau: m === 'plateau' ? z.plateau || plateauParDefaut() : z.plateau }))}
                className={'rounded-xl border-2 p-3 text-left ' + (quiz.mode === m ? 'border-k-violet bg-k-violet/10' : 'border-gray-200 hover:border-gray-300')}>
                <span className="block font-black">{m === 'plateau' ? <><Icone nom="de" className="mr-1.5 align-[-0.15em]" />{T.modo.modePlateau}</> : <><Icone nom="eclair" className="mr-1.5 align-[-0.15em]" />{T.modo.modeClassique}</>}</span>
                <span className="text-xs font-bold text-gray-500">{m === 'plateau' ? T.editeur.modePlateauAide : T.editeur.modeClassiqueAide}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-black text-gray-600">{T.ecran.playlist}</label>
          <div className="flex flex-wrap items-center gap-2">
            {PLAYLISTS.map((l) => (
              <button key={l} onClick={() => modifier((z) => ({ ...z, bandeOriginale: l }))}
                className={'border-2 px-3 py-1.5 text-sm font-black ' + ((quiz.bandeOriginale || 'melange') === l ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 hover:border-gray-300')}>
                {T.ecran.playlists[l]}
              </button>
            ))}
            <button className="btn btn-gris !py-1.5 text-sm" disabled={iaMusique} onClick={onIaMusique}><Icone nom="etincelle" /> {iaMusique ? T.musiques.enCours : T.musiques.iaToutes}</button>
          </div>
          <p className="mt-1 text-xs font-bold text-gray-500">{T.musiques.aide(quiz.questions.filter((x) => x.musique).length)}</p>
        </div>
        <div className="flex justify-end"><button className="btn btn-violet" onClick={onFermer}>{T.commun.ok}</button></div>
      </div>
      <ModaleMedia ouverte={media} imagesSeulement onFermer={() => setMedia(false)} notifier={notifier}
        onChoisir={(m) => { if (m.type === 'image') modifier((z) => ({ ...z, couverture: m.src })); setMedia(false); }} />
    </Modale>
  );
}

