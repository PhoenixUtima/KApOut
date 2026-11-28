import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';

export function Modale({ ouverte, onFermer, children, largeur = 520, titre }: { ouverte: boolean; onFermer: () => void; children: ReactNode; largeur?: number; titre?: ReactNode }) {
  useEffect(() => {
    if (!ouverte) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFermer(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ouverte, onFermer]);
  return (
    <AnimatePresence>
      {ouverte && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onFermer}>
          <motion.div className="carte max-h-[92vh] w-full overflow-auto defile p-6" style={{ maxWidth: largeur }}
            initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            onMouseDown={(e) => e.stopPropagation()}>
            {titre && <h2 className="mb-4 text-xl font-black text-k-violet">{titre}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Confirmation({ ouverte, texte, onOui, onNon, danger = true }: { ouverte: boolean; texte: string; onOui: () => void; onNon: () => void; danger?: boolean }) {
  return (
    <Modale ouverte={ouverte} onFermer={onNon} largeur={420}>
      <p className="mb-6 text-lg font-bold">{texte}</p>
      <div className="flex justify-end gap-3">
        <button className="btn btn-gris" onClick={onNon}>Annuler</button>
        <button className={'btn ' + (danger ? 'btn-rouge' : 'btn-violet')} onClick={onOui} autoFocus>Confirmer</button>
      </div>
    </Modale>
  );
}
