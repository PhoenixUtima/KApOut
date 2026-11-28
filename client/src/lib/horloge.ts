import { useEffect, useRef, useState } from 'react';

/** Décalage entre l'horloge du serveur et celle de cet appareil (mis à jour à chaque vue reçue). */
let decalage = 0;
export function synchroniser(maintenantServeur: number) { decalage = maintenantServeur - Date.now(); }
export const maintenant = () => Date.now() + decalage;

/** millisecondes restantes avant `fin` (horloge serveur), rafraîchi ~10 fois par seconde */
export function useRestant(fin: number | null | undefined): number | null {
  const [, forcer] = useState(0);
  const ref = useRef<number | null>(null);
  useEffect(() => {
    if (!fin) return;
    const t = setInterval(() => forcer((x) => x + 1), 100);
    return () => clearInterval(t);
  }, [fin]);
  ref.current = fin ? Math.max(0, fin - maintenant()) : null;
  return ref.current;
}
