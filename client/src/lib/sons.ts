// KApOut — effets sonores générés en Web Audio + musiques originales (client/public/musique, composées par
// scripts/musique/compose.py et rendues avec FL Studio) : rien qui soit soumis aux droits d'un tiers.
import { morceaux, type Playlist, type Ambiance } from '@kapout/shared';
let ctx: AudioContext | null = null;
let maitre: GainNode | null = null;
let volume = 0.8;
let coupe = false;

function audio(): { c: AudioContext; m: GainNode } | null {
  try {
    if (!ctx) {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      maitre = ctx.createGain();
      maitre.gain.value = coupe ? 0 : volume;
      maitre.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return { c: ctx, m: maitre! };
  } catch { return null; }
}

export function reglerVolume(v: number) { volume = Math.max(0, Math.min(1, v)); if (maitre && !coupe) maitre.gain.value = volume; }
export function couperSon(v: boolean) { coupe = v; if (maitre) maitre.gain.setTargetAtTime(v ? 0 : volume, maitre.context.currentTime, 0.05); }
export const sonCoupe = () => coupe;
/** à appeler sur un geste (clic) pour débloquer le son dans un navigateur */
export function debloquerSon() { audio(); }

const FREQ = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // note MIDI -> Hz

function note(c: AudioContext, dest: AudioNode, midi: number, t: number, dur: number, type: OscillatorType, gain: number, glisse?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(FREQ(midi), t);
  if (glisse) o.frequency.exponentialRampToValueAtTime(FREQ(midi + glisse), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + 0.05);
}

let bruitBuffer: AudioBuffer | null = null;
function bruit(c: AudioContext, dest: AudioNode, t: number, dur: number, gain: number, filtre = 7000, typeFiltre: BiquadFilterType = 'highpass') {
  if (!bruitBuffer) {
    bruitBuffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = bruitBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource();
  s.buffer = bruitBuffer;
  const f = c.createBiquadFilter();
  f.type = typeFiltre; f.frequency.value = filtre;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

function grosseCaisse(c: AudioContext, dest: AudioNode, t: number, gain = 0.9) {
  const o = c.createOscillator(); const g = c.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.3);
}

/* ---------------- musiques (morceaux composés pour KApOut, rendus avec FL Studio) ----------------
   Chaque ambiance a plusieurs morceaux joués dans un ordre aléatoire, avec fondu enchaîné :
   la musique ne tourne plus en boucle sur quelques mesures. Les morceaux de question démarrent
   à un endroit au hasard, pour ne pas toujours entendre le même début. */

export type NomMusique = Ambiance | '';
let playlist: Playlist = 'melange';

const FONDU = 1.2;
const GAIN_MUSIQUE = 0.75;
interface Piste { el: HTMLAudioElement; g: GainNode; fin(): void }
let piste: Piste | null = null;
let nomMusique: NomMusique = '';
const derniers: Record<string, string> = {};

function choisir(nom: Ambiance): string {
  const l = morceaux(playlist, nom);
  const possibles = l.length > 1 ? l.filter((x) => x !== derniers[nom]) : l;
  const m = possibles[Math.floor(Math.random() * possibles.length)];
  derniers[nom] = m;
  return m;
}

function jouer(nom: Ambiance, impose?: string): Piste | null {
  const a = audio();
  if (!a) return null;
  const { c, m } = a;
  const el = new Audio(`/musique/${impose || choisir(nom)}.ogg`);
  el.preload = 'auto';
  const g = c.createGain();
  g.gain.value = 0;
  try { c.createMediaElementSource(el).connect(g); } catch { return null; }
  g.connect(m);
  let fini = false;
  const p: Piste = {
    el, g,
    fin() {
      if (fini) return; fini = true;
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setValueAtTime(g.gain.value, c.currentTime);
      g.gain.linearRampToValueAtTime(0, c.currentTime + FONDU);
      setTimeout(() => { el.pause(); el.src = ''; g.disconnect(); }, FONDU * 1000 + 100);
    }
  };
  el.addEventListener('loadedmetadata', () => {
    if (nom === 'question' && el.duration > 40) el.currentTime = Math.floor(Math.random() * (el.duration - 35));
  }, { once: true });
  // morceau suivant un peu avant la fin, pour un fondu enchaîné
  el.addEventListener('timeupdate', () => {
    if (!fini && el.duration && el.duration - el.currentTime < FONDU + 0.3 && piste === p) { p.fin(); piste = jouer(nom); }
  });
  el.play().then(() => {
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.linearRampToValueAtTime(GAIN_MUSIQUE, c.currentTime + (nom === 'question' ? 0.4 : FONDU));
  }).catch(() => {});
  return p;
}

let imposeActuel: string | undefined;
/** impose : id d'un morceau précis (musique choisie pour la question) */
export function musique(nom: NomMusique, liste: Playlist = playlist, impose?: string) {
  if (nom === nomMusique && liste === playlist && impose === imposeActuel) return;
  playlist = liste;
  imposeActuel = impose;
  piste?.fin();
  piste = null;
  nomMusique = nom;
  if (nom) piste = jouer(nom, impose);
}

/** bruitage d'une question (medias/…) : la musique baisse pendant le son, 15 s au plus */
let bruitageEnCours: HTMLAudioElement | null = null;
export function bruitage(src: string) {
  const a = audio();
  if (!a) return;
  const { c, m } = a;
  bruitageEnCours?.pause();
  const el = new Audio('/' + src.replace(/^\/+/, ''));
  bruitageEnCours = el;
  const g = c.createGain();
  g.gain.value = 0.9;
  try { c.createMediaElementSource(el).connect(g); } catch { return; }
  g.connect(m);
  const p = piste;
  const baisser = (v: number) => { if (p) { p.g.gain.cancelScheduledValues(c.currentTime); p.g.gain.setTargetAtTime(v, c.currentTime, 0.15); } };
  const fin = () => {
    if (bruitageEnCours === el) bruitageEnCours = null;
    el.pause(); el.src = ''; g.disconnect();
    if (piste === p) baisser(GAIN_MUSIQUE);
  };
  el.addEventListener('ended', fin, { once: true });
  setTimeout(fin, 15000);
  el.play().then(() => baisser(GAIN_MUSIQUE * 0.3)).catch(fin);
}

/* ---------------- effets ---------------- */

/** petit « clac » mécanique des boutons (désactivable dans les paramètres) */
let sonsBoutons = (() => { try { return localStorage.getItem('kapout.sonsBoutons') !== '0'; } catch { return true; } })();
export const sonsBoutonsActifs = () => sonsBoutons;
export function activerSonsBoutons(v: boolean) { sonsBoutons = v; try { localStorage.setItem('kapout.sonsBoutons', v ? '1' : '0'); } catch {} }
export function clic(fort = false) {
  if (!sonsBoutons) return;
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  const h = (Math.random() - 0.5) * 0.6;
  note(a.c, a.m, (fort ? 76 : 83) + h, t, 0.05, 'triangle', fort ? 0.2 : 0.13, -7);
  note(a.c, a.m, (fort ? 52 : 59) + h, t, 0.07, 'sine', fort ? 0.22 : 0.14, -5);
  bruit(a.c, a.m, t, 0.025, fort ? 0.12 : 0.08, 3500, 'bandpass');
}
/** basculement (interrupteur, case à cocher) : deux petits clics */
export function bascule(v: boolean) {
  if (!sonsBoutons) return;
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  note(a.c, a.m, v ? 79 : 86, t, 0.04, 'triangle', 0.12);
  note(a.c, a.m, v ? 86 : 79, t + 0.05, 0.05, 'triangle', 0.12);
}
/** branche les sons sur tous les boutons de la page */
export function brancherSonsBoutons() {
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const el = (e.target as Element | null)?.closest?.('button, a.btn, [role=button], input[type=checkbox], input[type=radio], label');
    if (!el || (el as HTMLButtonElement).disabled || el.closest('[data-sans-clic]')) return;
    if (el.matches('input[type=checkbox], input[type=radio], label')) {
      const i = el.matches('input') ? (el as HTMLInputElement) : (el.querySelector('input[type=checkbox], input[type=radio]') as HTMLInputElement | null);
      if (i && !i.disabled) bascule(!i.checked);
      return;
    }
    clic(el.matches('.btn-vert, .btn-violet, .btn-rouge, [data-clic-fort]'));
  }, true);
}

export function tic(urgent = false) {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  note(a.c, a.m, urgent ? 84 : 79, t, 0.08, 'square', 0.18);
  note(a.c, a.m, urgent ? 96 : 91, t, 0.04, 'sine', 0.12);
}

export function gong() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  for (const [n, g] of [[45, 0.4], [57, 0.25], [64, 0.12], [69, 0.08]] as const) note(a.c, a.m, n, t, 2.2, 'sine', g);
  bruit(a.c, a.m, t, 0.3, 0.2, 1200, 'lowpass');
}

export function correct() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  [72, 76, 79, 84].forEach((n, i) => note(a.c, a.m, n, t + i * 0.09, 0.35, 'triangle', 0.25));
  note(a.c, a.m, 88, t + 0.36, 0.5, 'sine', 0.15);
}

export function incorrect() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  note(a.c, a.m, 55, t, 0.28, 'sawtooth', 0.15, -1);
  note(a.c, a.m, 52, t + 0.3, 0.55, 'sawtooth', 0.15, -3);
}

export function pop() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  const n = 72 + Math.floor(Math.random() * 12);
  note(a.c, a.m, n, t, 0.12, 'sine', 0.25, 7);
}

export function swoosh() {
  const a = audio(); if (!a) return;
  bruit(a.c, a.m, a.c.currentTime, 0.35, 0.18, 2500, 'bandpass');
}

export function roulement(duree = 2) {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  for (let x = 0; x < duree; x += 0.045) bruit(a.c, a.m, t + x, 0.06, 0.05 + (x / duree) * 0.25, 900, 'bandpass');
}

/** dé secoué dans la main : petits cliquetis irréguliers */
export function secouerDe(duree = 0.9) {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  for (let x = 0; x < duree; x += 0.035 + Math.random() * 0.05) bruit(a.c, a.m, t + x, 0.025, 0.06 + Math.random() * 0.08, 2200 + Math.random() * 1800, 'bandpass');
}
/** le dé tape le plateau en bois (force 0 à 1) */
export function chocDe(force = 0.5) {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime, f = Math.max(0.05, Math.min(1, force));
  bruit(a.c, a.m, t, 0.05 + f * 0.04, 0.08 + f * 0.3, 1300 + Math.random() * 900, 'bandpass');
  const o = a.c.createOscillator(); const g = a.c.createGain();
  o.frequency.setValueAtTime(220 + Math.random() * 60, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08);
  g.gain.setValueAtTime(0.12 * f, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g); g.connect(a.m); o.start(t); o.stop(t + 0.12);
}

export function fanfare() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  const seq: [number[], number, number][] = [[[60, 64, 67], 0, 0.18], [[60, 64, 67], 0.2, 0.18], [[60, 64, 67], 0.4, 0.18], [[65, 69, 72], 0.6, 0.5], [[67, 71, 74], 1.1, 0.35], [[72, 76, 79, 84], 1.5, 1.4]];
  for (const [notes, dt, dur] of seq) for (const n of notes) note(a.c, a.m, n, t + dt, dur, 'sawtooth', 0.06);
  grosseCaisse(a.c, a.m, t + 1.5, 0.8);
  bruit(a.c, a.m, t + 1.5, 1.2, 0.15, 6000);
}

export function revelation() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  grosseCaisse(a.c, a.m, t, 0.8);
  note(a.c, a.m, 67, t, 0.6, 'triangle', 0.2);
  note(a.c, a.m, 72, t, 0.6, 'triangle', 0.15);
}

export function intro() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  for (let x = 0; x < 1.2; x += 0.05) bruit(a.c, a.m, t + x, 0.06, 0.03 + x * 0.12, 1200, 'bandpass');
  grosseCaisse(a.c, a.m, t + 1.25, 1);
  [60, 64, 67, 72].forEach((n, i) => note(a.c, a.m, n, t + 1.25 + i * 0.07, 0.9, 'sawtooth', 0.05));
  note(a.c, a.m, 84, t + 1.55, 1.2, 'sine', 0.12);
  bruit(a.c, a.m, t + 1.25, 0.9, 0.12, 5000);
}

/** blind test : un joueur vient de buzzer */
export function buzz() {
  const a = audio(); if (!a) return;
  const t = a.c.currentTime;
  note(a.c, a.m, 50, t, 0.32, 'square', 0.16);
  note(a.c, a.m, 62, t, 0.32, 'sawtooth', 0.08);
  note(a.c, a.m, 74, t + 0.02, 0.18, 'square', 0.06);
}
