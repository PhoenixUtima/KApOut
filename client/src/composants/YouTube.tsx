// Lecteur YouTube (IFrame API). Seule partie de l'appli qui a besoin d'Internet : message clair sinon.
import { useEffect, useRef, useState } from 'react';
import { T } from '../i18n';

declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }

let chargement: Promise<any> | null = null;
export function chargerApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (chargement) return chargement;
  chargement = new Promise((ok, ko) => {
    if (!navigator.onLine) { chargement = null; return ko(new Error('horsLigne')); }
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    const delai = setTimeout(() => { chargement = null; ko(new Error('horsLigne')); }, 10000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(delai); ok(window.YT); };
    s.onerror = () => { clearTimeout(delai); chargement = null; s.remove(); ko(new Error('horsLigne')); };
    document.head.appendChild(s);
  });
  return chargement;
}

interface Props {
  id: string; debut?: number; fin?: number;
  lecture?: boolean;          // lancer automatiquement
  muet?: boolean;
  controles?: boolean;
  onFin?: () => void;
  className?: string;
}

export function YouTube({ id, debut, fin, lecture = true, muet = false, controles = false, onFin, className = '' }: Props) {
  const hote = useRef<HTMLDivElement>(null);
  const joueur = useRef<any>(null);
  const finRef = useRef(onFin);
  finRef.current = onFin;
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    let fini = false;
    let surveillance: ReturnType<typeof setInterval> | undefined;
    const terminer = () => { if (!fini) { fini = true; finRef.current?.(); } };
    setErreur(null);
    chargerApi().then((YT) => {
      if (annule || !hote.current) return;
      const div = document.createElement('div');
      hote.current.innerHTML = '';
      hote.current.appendChild(div);
      joueur.current = new YT.Player(div, {
        videoId: id, width: '100%', height: '100%',
        playerVars: {
          autoplay: lecture ? 1 : 0, controls: controles ? 1 : 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: controles ? 0 : 1,
          start: debut || undefined, end: fin || undefined, origin: location.origin, iv_load_policy: 3, fs: 0
        },
        events: {
          onReady: (e: any) => { if (muet) e.target.mute(); else e.target.unMute(); if (lecture) e.target.playVideo(); },
          onStateChange: (e: any) => { if (e.data === 0) terminer(); },
          onError: () => { setErreur(T.ecran.videoErreur); terminer(); }
        }
      });
      // filet de sécurité : certaines vidéos ignorent le paramètre « end »
      if (fin) surveillance = setInterval(() => {
        try { if (joueur.current?.getCurrentTime?.() >= fin) { joueur.current.pauseVideo(); terminer(); } } catch {}
      }, 400);
    }).catch(() => { if (!annule) { setErreur(T.ecran.internetRequis); terminer(); } });
    return () => {
      annule = true;
      if (surveillance) clearInterval(surveillance);
      try { joueur.current?.destroy?.(); } catch {}
      joueur.current = null;
    };
  }, [id, debut, fin, lecture, controles]);

  useEffect(() => {
    try { if (joueur.current?.mute) { if (muet) joueur.current.mute(); else joueur.current.unMute(); } } catch {}
  }, [muet]);

  return (
    <div className={'relative overflow-hidden rounded-lg bg-black ' + className}>
      <div ref={hote} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
      {erreur && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-4 text-center font-bold text-white">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 1l22 22M16.7 11.1A10 10 0 0 1 19 12.6M5 12.6a10 10 0 0 1 5.2-2.5M10.7 5A16 16 0 0 1 22.6 9M1.4 9a16 16 0 0 1 4.4-2.8M8.5 16.1a5 5 0 0 1 7 0M12 20h.01" /></svg>
          {erreur}
        </div>
      )}
    </div>
  );
}
