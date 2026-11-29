// Lecteur d'extrait du blind test : vidéo YouTube (lecteur caché derrière un égaliseur pendant l'écoute) ou fichier audio.
// - lecture : compteur ; quand il change, l'extrait repart du début (« Rejouer l'extrait »)
// - joue : false = en pause (un joueur a la main au buzzer, partie en pause)
// - son : cette fenêtre joue le son (sinon rien n'est chargé pendant l'écoute, la vidéo est muette à la révélation)
// - video : montre la vidéo (révélation) au lieu de l'égaliseur ; limite : s'arrête à la fin de l'extrait
// - cle + reprendre : pendant l'écoute la position atteinte est retenue sous « cle » ; à la révélation (reprendre),
//   la musique continue de là où elle s'était arrêtée (buzzer, fin du chrono) au lieu de repartir au début
// Autoplay bloqué → bouton « Lancer l'audio ». Vidéo indisponible / non intégrable → message clair.
import { useEffect, useRef, useState } from 'react';
import type { SourceAudio } from '@kapout/shared';
import { urlMedia } from '../lib/api';
import { chargerApi } from './YouTube';
import { debloquerSon } from '../lib/sons';
import { T } from '../i18n';
import { Icone } from './Icone';

interface Props {
  source: SourceAudio; debut: number; duree: number;
  lecture?: number; joue?: boolean; son?: boolean; video?: boolean; limite?: boolean;
  /** affichage pendant l'écoute : grand égaliseur (écran) ou bandeau compact (éditeur) */
  compact?: boolean;
  /** révélation d'un fichier audio (ou vidéo indisponible) : pochette affichée à la place de l'égaliseur */
  image?: string | null;
  onFin?: () => void;
  className?: string;
  cle?: string;
  reprendre?: boolean;
}

const JOUE = 1, TAMPON = 3;
/** dernière position d'écoute de chaque extrait (par question), en secondes */
const positions = new Map<string, number>();

export function LecteurExtrait({ source, debut, duree, lecture = 0, joue = true, son = true, video = false, limite = true, compact = false, image, onFin, className = '', cle, reprendre = false }: Props) {
  const charge = son || video;
  const [erreur, setErreur] = useState<string | number | null>(null);
  const [enLecture, setEnLecture] = useState(false);
  const [bloque, setBloque] = useState(false);
  const [termine, setTermine] = useState(false);
  const fin = debut + duree;
  // libre : la révélation a repris en cours de route → pas d'arrêt à la fin de l'extrait ; virtuel : position estimée
  // quand cette fenêtre ne joue pas le son (rien n'est chargé), pour reprendre au même endroit que l'autre fenêtre
  const etat = useRef({ joue, son, limite, termine: false, demande: 0, debut, fin, libre: false, virtuel: debut, tic: 0, premier: true });
  etat.current = { ...etat.current, joue, son, limite, debut, fin };
  const finRef = useRef(onFin);
  finRef.current = onFin;

  // ---------- YouTube ----------
  const hote = useRef<HTMLDivElement>(null);
  const yt = useRef<any>(null);
  const [pret, setPret] = useState(false);
  const idYt = source.type === 'youtube' ? source.id : null;

  useEffect(() => {
    if (!idYt || !charge) return;
    let annule = false;
    setErreur(null); setPret(false);
    chargerApi().then((YT) => {
      if (annule || !hote.current) return;
      const div = document.createElement('div');
      hote.current.innerHTML = '';
      hote.current.appendChild(div);
      yt.current = new YT.Player(div, {
        videoId: idYt, width: '100%', height: '100%',
        playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, start: debut || undefined, origin: location.origin, iv_load_policy: 3, fs: 0 },
        events: {
          onReady: (e: any) => { if (annule) return; if (etat.current.son) e.target.unMute(); else e.target.mute(); setPret(true); },
          onStateChange: (e: any) => {
            const lit = e.data === JOUE;
            setEnLecture(lit);
            if (lit) setBloque(false);
          },
          onError: (e: any) => setErreur(Number(e?.data) || 5)
        }
      });
    }).catch(() => { if (!annule) setErreur('horsLigne'); });
    return () => {
      annule = true;
      try { yt.current?.destroy?.(); } catch {}
      yt.current = null;
      setPret(false); setEnLecture(false);
    };
  }, [idYt, charge]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- fichier audio ----------
  const audio = useRef<HTMLAudioElement>(null);
  const srcFichier = source.type === 'fichier' ? urlMedia(source.src) : null;

  // ---------- commandes communes ----------
  const jouer = () => {
    etat.current.demande = Date.now();
    if (yt.current?.playVideo) { try { if (etat.current.son) yt.current.unMute(); yt.current.playVideo(); } catch {} }
    else if (audio.current) audio.current.play().then(() => setBloque(false)).catch((e) => { if (e?.name === 'NotAllowedError') setBloque(true); });
  };
  const mettreEnPause = () => {
    try { yt.current?.pauseVideo?.(); } catch {}
    audio.current?.pause();
  };
  const allerAuDebut = () => {
    try { yt.current?.seekTo?.(debut, true); } catch {}
    if (audio.current) { try { audio.current.currentTime = debut; } catch {} }
  };
  const lecteurPret = idYt ? pret : !!srcFichier;

  // nouvel essai (« Rejouer ») : on repart du début de l'extrait ; lecteur prêt à la révélation : on reprend où on en était
  useEffect(() => {
    const e = etat.current;
    if (!charge) { e.virtuel = debut; e.tic = 0; if (cle && !video) positions.set(cle, debut); return; }
    if (!lecteurPret) return;
    e.termine = false; setTermine(false);
    const pos = e.premier && reprendre && cle ? positions.get(cle) : undefined;
    e.premier = false;
    if (pos != null && pos > debut + 0.5) {
      e.libre = true;
      try { yt.current?.seekTo?.(pos, true); } catch {}
      if (audio.current) { try { audio.current.currentTime = pos; } catch {} }
    } else { e.libre = false; allerAuDebut(); }
    if (joue) jouer(); else mettreEnPause();
  }, [lecture, lecteurPret, charge]); // eslint-disable-line react-hooks/exhaustive-deps

  // pause / reprise (buzzer, pause de la partie)
  useEffect(() => {
    if (!charge || !lecteurPret) return;
    if (joue && !etat.current.termine) jouer(); else mettreEnPause();
  }, [joue]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try { if (yt.current?.mute) { if (son) yt.current.unMute(); else yt.current.mute(); } } catch {}
    if (audio.current) audio.current.muted = !son;
  }, [son]);

  // surveillance : fin de l'extrait, lecture automatique bloquée, position retenue pour la révélation
  useEffect(() => {
    const t = setInterval(() => {
      const e = etat.current;
      if (!charge) {
        // fenêtre sans son : horloge estimée (avance quand l'extrait joue, s'arrête à la fin de l'extrait)
        const maintenant = Date.now();
        if (e.tic && e.joue) e.virtuel = Math.min(e.fin, e.virtuel + (maintenant - e.tic) / 1000);
        e.tic = maintenant;
        if (cle && !video) positions.set(cle, e.virtuel);
        return;
      }
      let temps = 0, lit = false;
      if (yt.current?.getCurrentTime) {
        try { temps = yt.current.getCurrentTime(); const s = yt.current.getPlayerState(); lit = s === JOUE || s === TAMPON; } catch {}
      } else if (audio.current) { temps = audio.current.currentTime; lit = !audio.current.paused; }
      if (cle && !video && lecteurPret && temps > 0) positions.set(cle, temps);
      if (e.limite && !e.libre && lit && temps >= e.fin - 0.05 && !e.termine) {
        e.termine = true; setTermine(true); mettreEnPause(); finRef.current?.();
      }
      // le lecteur ne démarre pas 2,5 s après la demande : le navigateur bloque la lecture automatique
      if (e.joue && !e.termine && !lit && e.demande && Date.now() - e.demande > 2500) setBloque(true);
    }, 250);
    return () => clearInterval(t);
  }, [charge, lecteurPret]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = erreur != null ? T.blindtest.erreurs[erreur] || T.blindtest.erreurs[5] : null;
  const anime = (charge ? enLecture : joue) && !termine && !erreur;

  return (
    <div className={'relative overflow-hidden bg-black ' + className}>
      {idYt && charge && <div ref={hote} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />}
      {srcFichier && charge && (
        <audio ref={audio} src={srcFichier} preload="auto" muted={!son}
          onPlay={() => { setEnLecture(true); setBloque(false); }} onPause={() => setEnLecture(false)}
          onError={() => setErreur('fichier')} />
      )}
      {/* pendant l'écoute, rien ne doit trahir le morceau : l'égaliseur recouvre complètement le lecteur */}
      {video && image && (source.type === 'fichier' || erreur != null) ? (
        <img src={image} alt="" className="absolute inset-0 h-full w-full object-contain" />
      ) : (!video || source.type === 'fichier') && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[2vmin] bg-[linear-gradient(160deg,#2a0a5c,#46178f_55%,#1e0b3d)]">
          <Egaliseur actif={anime} compact={compact} />
          {!compact && <p className="text-[3vmin] font-black texte-ombre">{termine ? T.blindtest.extraitTermine : charge && !lecteurPret && !erreur ? T.blindtest.chargement : T.blindtest.ecoutez}</p>}
        </div>
      )}
      {bloque && !erreur && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/70 p-4 text-center">
          <button className="btn btn-blanc px-8 py-4 text-xl" onClick={() => { debloquerSon(); setBloque(false); jouer(); }}><Icone nom="lecture" /> {T.blindtest.lancerAudio}</button>
          <p className="max-w-md text-sm font-bold opacity-90">{T.blindtest.lancerAudioAide}</p>
        </div>
      )}
      {message && video && image ? (
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 bg-black/80 px-3 py-2 text-[1.8vmin] font-bold text-white"><Icone nom="alerte" /> {message}</div>
      ) : message && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/85 p-4 text-center font-bold text-white">
          <Icone nom="alerte" taille={compact ? 28 : 48} />
          <p className={compact ? 'text-sm' : 'text-[2.8vmin]'}>{message}</p>
        </div>
      )}
    </div>
  );
}

/** égaliseur animé (barres anguleuses) : remplace la vidéo pendant l'écoute */
export function Egaliseur({ actif, compact = false }: { actif: boolean; compact?: boolean }) {
  const n = compact ? 18 : 28;
  return (
    <div className={'flex items-end justify-center gap-[0.6vmin] ' + (compact ? 'h-12' : 'h-[26vmin]')} aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const d = 0.45 + ((i * 37) % 23) / 40;
        return (
          <span key={i} className="egaliseur-barre block w-[1.2vmin] min-w-1.5 bg-white"
            style={{ animationDuration: `${d}s`, animationDelay: `${-((i * 53) % 17) / 20}s`, animationPlayState: actif ? 'running' : 'paused', opacity: actif ? 1 : 0.45, background: i % 3 === 0 ? '#ffcc1f' : '#fff' }} />
        );
      })}
    </div>
  );
}
