// KApOut — sons et musiques GÉNÉRÉS (Web Audio) : aucun fichier audio, donc aucun droit d'auteur.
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

/* ---------------- musiques en boucle (séquenceur) ---------------- */

interface Musique { arreter(): void }
let musiqueEnCours: Musique | null = null;
let nomMusique = '';

function sequenceur(bpm: number, pas: (c: AudioContext, dest: AudioNode, i: number, t: number, d: number) => void, gainMusique = 0.5): Musique {
  const a = audio();
  if (!a) return { arreter() {} };
  const { c, m } = a;
  const bus = c.createGain();
  bus.gain.value = 0;
  bus.gain.linearRampToValueAtTime(gainMusique, c.currentTime + 0.6);
  bus.connect(m);
  const d = 60 / bpm / 4; // double-croche
  let i = 0;
  let prochain = c.currentTime + 0.1;
  const tick = setInterval(() => {
    while (prochain < c.currentTime + 0.15) { pas(c, bus, i++, prochain, d); prochain += d; }
  }, 25);
  return {
    arreter() {
      clearInterval(tick);
      bus.gain.cancelScheduledValues(c.currentTime);
      bus.gain.setTargetAtTime(0, c.currentTime, 0.15);
      setTimeout(() => bus.disconnect(), 1200);
    }
  };
}

const ACCORDS_LOBBY = [[48, 60, 64, 67], [45, 57, 60, 64], [41, 57, 60, 65], [43, 55, 59, 62]]; // Do, Lam, Fa, Sol
const MELODIE_LOBBY = [72, -1, 76, -1, 79, 76, 74, -1, 72, -1, 69, -1, 71, -1, 74, -1];

function lobby(): Musique {
  return sequenceur(124, (c, dest, i, t, d) => {
    const mesure = Math.floor(i / 16) % 4, s = i % 16;
    const acc = ACCORDS_LOBBY[mesure];
    if (s % 4 === 0) grosseCaisse(c, dest, t, 0.55);
    if (s % 4 === 2) bruit(c, dest, t, 0.05, 0.12);
    if (s === 4 || s === 12) bruit(c, dest, t, 0.14, 0.18, 1800, 'bandpass');
    if (s % 2 === 0) note(c, dest, acc[0] - 12 + (s % 8 === 6 ? 12 : 0), t, d * 1.6, 'square', 0.09);
    note(c, dest, acc[1 + (s % 3)] + 12, t, d * 0.9, 'triangle', 0.07);
    const mel = MELODIE_LOBBY[(s + mesure * 3) % 16];
    if (Math.floor(i / 64) % 2 === 1 && mel > 0 && s % 2 === 0) note(c, dest, mel, t, d * 1.8, 'sine', 0.08);
  }, 0.45);
}

const ACCORDS_QUESTION = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [40, 56, 59, 64]]; // Lam, Fa, Do, Mi
function question(): Musique {
  return sequenceur(138, (c, dest, i, t, d) => {
    const mesure = Math.floor(i / 16) % 4, s = i % 16;
    const acc = ACCORDS_QUESTION[mesure];
    if (s % 4 === 0) grosseCaisse(c, dest, t, 0.4);
    bruit(c, dest, t, 0.03, s % 2 ? 0.04 : 0.08);
    if (s % 2 === 0) note(c, dest, acc[0] - 12, t, d * 1.2, 'sawtooth', 0.05);
    note(c, dest, acc[1 + (i % 3)] + 12, t, d * 0.7, 'square', 0.035);
  }, 0.4);
}

function podium(): Musique {
  return sequenceur(100, (c, dest, i, t, d) => {
    const s = i % 16, acc = ACCORDS_LOBBY[Math.floor(i / 16) % 4];
    if (s % 8 === 0) grosseCaisse(c, dest, t, 0.5);
    if (s % 4 === 0) for (const n of acc.slice(1)) note(c, dest, n, t, d * 3.5, 'triangle', 0.05);
  }, 0.35);
}

export type NomMusique = 'lobby' | 'question' | 'podium' | '';
export function musique(nom: NomMusique) {
  if (nom === nomMusique) return;
  musiqueEnCours?.arreter();
  musiqueEnCours = null;
  nomMusique = nom;
  if (nom === 'lobby') musiqueEnCours = lobby();
  else if (nom === 'question') musiqueEnCours = question();
  else if (nom === 'podium') musiqueEnCours = podium();
}

/* ---------------- effets ---------------- */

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
