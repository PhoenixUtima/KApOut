// Saisies du téléphone pour les types texte / nuage, curseur et puzzle
import { useEffect, useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { T } from '../i18n';
import { BLOCS, IconeForme } from '../composants/Formes';

export function SaisieTexte({ nuage, onEnvoyer, erreur }: { nuage: boolean; onEnvoyer: (t: string) => void; erreur?: string }) {
  const [t, setT] = useState('');
  return (
    <form className="flex flex-1 flex-col items-center justify-center gap-4 p-5" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onEnvoyer(t.trim()); }}>
      <p className="text-xl font-black">{nuage ? T.joueur.motCourt : T.joueur.tapeReponse}</p>
      <input className="champ max-w-sm py-4 text-center text-2xl !font-black" maxLength={nuage ? 40 : 100} value={t} onChange={(e) => setT(e.target.value)}
        autoFocus autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" />
      <button className="btn btn-blanc w-full max-w-sm py-4 text-xl" disabled={!t.trim()}>{T.joueur.envoyer}</button>
      {erreur && <p className="font-bold">{erreur}</p>}
    </form>
  );
}

/** blind test, réponse à taper : un champ (titre ou artiste) ou deux */
export function SaisieBlindTest({ deviner, onEnvoyer, erreur }: { deviner: 'titre' | 'artiste' | 'les2'; onEnvoyer: (r: { titre?: string; artiste?: string }) => void; erreur?: string }) {
  const [titre, setTitre] = useState('');
  const [artiste, setArtiste] = useState('');
  const avecTitre = deviner !== 'artiste', avecArtiste = deviner !== 'titre';
  const pret = !!((avecTitre && titre.trim()) || (avecArtiste && artiste.trim()));
  return (
    <form className="flex flex-1 flex-col items-center justify-center gap-3 p-5" onSubmit={(e) => {
      e.preventDefault();
      if (pret) onEnvoyer({ ...(avecTitre && titre.trim() ? { titre: titre.trim() } : {}), ...(avecArtiste && artiste.trim() ? { artiste: artiste.trim() } : {}) });
    }}>
      <p className="text-xl font-black">{T.joueur.tapeReponse}</p>
      {avecTitre && (
        <label className="w-full max-w-sm text-left text-sm font-black">{T.blindtest.titreJoueur}
          <input className="champ mt-1 py-3 text-center text-xl !font-black" maxLength={100} value={titre} onChange={(e) => setTitre(e.target.value)}
            autoFocus autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint={avecArtiste ? 'next' : 'send'} />
        </label>
      )}
      {avecArtiste && (
        <label className="w-full max-w-sm text-left text-sm font-black">{T.blindtest.artisteJoueur}
          <input className="champ mt-1 py-3 text-center text-xl !font-black" maxLength={100} value={artiste} onChange={(e) => setArtiste(e.target.value)}
            autoFocus={!avecTitre} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" />
        </label>
      )}
      <button className="btn btn-blanc w-full max-w-sm py-4 text-xl" disabled={!pret}>{T.joueur.envoyer}</button>
      {erreur && <p className="font-bold">{erreur}</p>}
    </form>
  );
}

/** ms restantes d'une attente reçue du serveur (recalée à chaque nouvelle valeur), mises à jour 5 fois par seconde */
function useCompteARebours(ms: number): number {
  const [reste, setReste] = useState(ms);
  useEffect(() => {
    setReste(ms);
    if (ms <= 0) return;
    const fin = Date.now() + ms;
    const t = setInterval(() => { const r = Math.max(0, fin - Date.now()); setReste(r); if (r <= 0) clearInterval(t); }, 200);
    return () => clearInterval(t);
  }, [ms]);
  return reste;
}

/** blind test, buzzer : gros bouton plein écran, puis la place dans la file */
export function BoutonBuzz({ buzz, onBuzz, erreur }: { buzz: { rang: number | null; refuse: boolean; rate?: number; attente?: number; peutBuzzer: boolean; main: string | null }; onBuzz: () => void; erreur?: string }) {
  const attente = useCompteARebours(buzz.attente || 0);
  if (buzz.refuse) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-3xl font-black texte-ombre">{T.blindtest.refuse}</p>
        {buzz.main && <p className="font-bold opacity-90">{T.blindtest.mainA(buzz.main)}</p>}
      </div>
    );
  }
  if (buzz.rang != null) {
    return (
      <div className={'flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center ' + (buzz.rang === 1 ? 'bg-[#ffcc1f] text-[#2a0a5c]' : '')}>
        <p className="text-7xl font-black">{T.blindtest.place(buzz.rang)}</p>
        <p className="text-3xl font-black">{T.blindtest.tuEsDansFile(buzz.rang)}</p>
        {buzz.rang > 1 && buzz.main && <p className="font-bold opacity-90">{T.blindtest.mainA(buzz.main)}</p>}
      </div>
    );
  }
  // cooldown : le bouton reste grisé pendant le compte à rebours (le serveur renvoie la vue quand il est fini)
  const enAttente = attente > 0;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
      {!!buzz.rate && <p className="text-2xl font-black texte-ombre">{enAttente ? T.blindtest.rateAttends : T.blindtest.rateRetente}</p>}
      <button type="button" disabled={!buzz.peutBuzzer || enAttente} onPointerDown={() => { if (buzz.peutBuzzer && !enAttente) onBuzz(); }}
        className="bouton-buzz flex aspect-square w-[min(80vw,60vh)] items-center justify-center rounded-full border-[10px] border-white/85 bg-[#e21b3c] text-6xl font-black text-white texte-ombre disabled:opacity-50">
        {enAttente ? Math.ceil(attente / 1000) : T.blindtest.buzz}
      </button>
      {buzz.main && <p className="text-lg font-black">{T.blindtest.mainA(buzz.main)}</p>}
      {erreur && <p className="font-bold">{erreur}</p>}
    </div>
  );
}

export function SaisieCurseur({ c, onEnvoyer, erreur }: { c: { min: number; max: number; pas: number; unite: string }; onEnvoyer: (v: number) => void; erreur?: string }) {
  const milieu = c.min + Math.round((c.max - c.min) / 2 / c.pas) * c.pas;
  const [v, setV] = useState(milieu);
  const decimales = (String(c.pas).split('.')[1] || '').length;
  const aff = (x: number) => x.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 p-6">
      <div className="rounded-xl bg-white px-8 py-4 text-5xl font-black text-[#46178f] shadow-[0_6px_0_rgba(0,0,0,.25)]">{aff(v)}{c.unite && <span className="ml-2 text-2xl">{c.unite}</span>}</div>
      <div className="w-full max-w-md">
        <input type="range" className="curseur-k w-full" min={c.min} max={c.max} step={c.pas} value={v} onChange={(e) => setV(Number(e.target.value))} />
        <div className="mt-2 flex justify-between font-black opacity-90"><span>{aff(c.min)}</span><span>{aff(c.max)}</span></div>
        <div className="mt-4 flex justify-center gap-3">
          <button className="btn btn-noir h-12 w-16 text-2xl" onClick={() => setV((x) => Math.max(c.min, +(x - c.pas).toFixed(6)))}>−</button>
          <button className="btn btn-noir h-12 w-16 text-2xl" onClick={() => setV((x) => Math.min(c.max, +(x + c.pas).toFixed(6)))}>+</button>
        </div>
      </div>
      <button className="btn btn-blanc w-full max-w-md py-4 text-xl" onClick={() => onEnvoyer(v)}>{T.joueur.valider}</button>
      {erreur && <p className="font-bold">{erreur}</p>}
    </div>
  );
}

function ElementPuzzle({ id, texte, rang }: { id: number; texte: string; rang: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const b = BLOCS[id % 4];
  return (
    <div ref={setNodeRef} {...attributes} {...listeners}
      className={'flex touch-none items-center gap-3 rounded-lg px-4 py-4 text-lg font-black ombre-relief ' + (isDragging ? 'z-10 scale-105 shadow-2xl' : '')}
      style={{ transform: CSS.Transform.toString(transform), transition, background: b.couleur }}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/25 text-base">{rang + 1}</span>
      <IconeForme forme={b.forme} taille={22} />
      <span className="flex-1 break-words">{texte}</span>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" className="opacity-70"><path d="M8 5h2v2H8zm6 0h2v2h-2zM8 11h2v2H8zm6 0h2v2h-2zm-6 6h2v2H8zm6 0h2v2h-2z" /></svg>
    </div>
  );
}

export function SaisiePuzzle({ elements, onEnvoyer, erreur }: { elements: { texte: string; i: number }[]; onEnvoyer: (o: number[]) => void; erreur?: string }) {
  const [ordre, setOrdre] = useState(() => elements.map((e) => e.i));
  const texte = new Map(elements.map((e) => [e.i, e.texte]));
  const capteurs = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 80, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const fin = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setOrdre((o) => arrayMove(o, o.indexOf(Number(e.active.id)), o.indexOf(Number(e.over!.id))));
  };
  return (
    <div className="flex flex-1 flex-col gap-3 p-4">
      <p className="text-center font-black">{T.joueur.glisser}</p>
      <DndContext sensors={capteurs} collisionDetection={closestCenter} onDragEnd={fin}>
        <SortableContext items={ordre} strategy={verticalListSortingStrategy}>
          <div className="flex flex-1 flex-col justify-center gap-3">
            {ordre.map((i, k) => <ElementPuzzle key={i} id={i} texte={texte.get(i) || ''} rang={k} />)}
          </div>
        </SortableContext>
      </DndContext>
      <button className="btn btn-blanc py-4 text-xl" onClick={() => onEnvoyer(ordre)}>{T.joueur.valider}</button>
      {erreur && <p className="text-center font-bold">{erreur}</p>}
    </div>
  );
}
