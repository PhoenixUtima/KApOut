// Dé en 3D posé sur le plateau en bois (three.js + moteur physique cannon-es). À chaque lancer : il est ramassé, secoué,
// puis lancé ; il roule, rebondit sur les bords du plateau et reste là où il s'arrête jusqu'au lancer suivant.
// Le résultat vient du serveur : la trajectoire est calculée d'avance, puis le dé est « retourné » (rotation qui ne change
// pas sa forme) pour que la bonne face finisse en haut. Dé à 6 faces : points ; autre nombre de faces : chiffres.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as CANNON from 'cannon-es';
import * as sons from '../lib/sons';

export interface PropsDe3D {
  /** taille du plateau en cases (le sol et les bords du dé) */
  largeur: number; hauteur: number;
  /** change à chaque lancer */
  lancement: number;
  valeur: number | null; faces: number;
  /** dé physique : pas de lancer, le dé se retourne sur la bonne face */
  manuel: boolean;
  son?: boolean;
  /** côté du dé, en cases */
  taille?: number;
  /** le dé s'est arrêté (valeur affichée) */
  onArret?: (valeur: number) => void;
}

const DUREE_PRISE = 0.28, DUREE_SECOUE = 0.85;   // s
const GRAVITE = 55, HAUTEUR_MAIN = 2.6;           // en cases
const PAS = 1 / 60;

// faces de la géométrie (ordre de BoxGeometry) : +x, -x, +y, -y, +z, -z ; dé à 6 faces : les faces opposées font 7
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const VALEUR_FACE = [3, 4, 1, 6, 2, 5];
const POINTS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]]
};

/** texture d'une face : ivoire, points creusés (ou chiffre) */
function textureFace(n: number, chiffres: boolean): THREE.CanvasTexture {
  const T = 256, c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d')!;
  const fond = g.createRadialGradient(T * 0.4, T * 0.35, T * 0.1, T / 2, T / 2, T * 0.75);
  fond.addColorStop(0, '#fffdf6'); fond.addColorStop(1, '#ece3cf');
  g.fillStyle = fond; g.fillRect(0, 0, T, T);
  if (chiffres) {
    g.fillStyle = '#2a0a5c'; g.font = `900 ${n >= 10 ? 120 : 150}px Montserrat, Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), T / 2, T / 2 + 8);
    if (n === 6 || n === 9) g.fillRect(T * 0.36, T * 0.78, T * 0.28, 10);   // pour ne pas confondre 6 et 9
  } else {
    const r = n === 1 ? T * 0.12 : T * 0.085;
    for (const [x, y] of POINTS[n]) {
      // creux : bord clair en bas, fond sombre
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x * T + 2, y * T + 3, r, 0, Math.PI * 2); g.fill();
      const p = g.createRadialGradient(x * T - r * 0.3, y * T - r * 0.3, r * 0.1, x * T, y * T, r);
      p.addColorStop(0, n === 1 ? '#e2264d' : '#3a3550'); p.addColorStop(1, n === 1 ? '#8c0f2a' : '#120f1e');
      g.fillStyle = p; g.beginPath(); g.arc(x * T, y * T, r, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** ce qui reste d'un lancer à l'autre (le dé ne bouge pas quand l'écran se redessine) */
const memoire = { lancement: -1, pos: null as THREE.Vector3 | null, quat: null as THREE.Quaternion | null, retourne: new THREE.Quaternion(), valeurs: VALEUR_FACE.slice() };

interface Image { p: THREE.Vector3; q: THREE.Quaternion }
interface Simulation { images: Image[]; chocs: { image: number; force: number }[] }

/** lancer calculé d'avance : départ dans la main, rebonds sur le sol et les bords du plateau, arrêt */
function simuler(W: number, H: number, d: number, depart: Image): Simulation {
  const monde = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITE, 0) });
  monde.allowSleep = true;
  const mDe = new CANNON.Material(), mSol = new CANNON.Material(), mBord = new CANNON.Material();
  monde.addContactMaterial(new CANNON.ContactMaterial(mDe, mSol, { friction: 0.32, restitution: 0.36 }));
  monde.addContactMaterial(new CANNON.ContactMaterial(mDe, mBord, { friction: 0.08, restitution: 0.55 }));
  const plan = (m: CANNON.Material, pos: CANNON.Vec3, rot: [number, number, number]) => {
    const b = new CANNON.Body({ mass: 0, material: m, shape: new CANNON.Plane() });
    b.position.copy(pos); b.quaternion.setFromEuler(...rot);
    monde.addBody(b);
  };
  plan(mSol, new CANNON.Vec3(0, 0, 0), [-Math.PI / 2, 0, 0]);
  plan(mBord, new CANNON.Vec3(0, 0, 0), [0, Math.PI / 2, 0]);    // bord gauche (normale +x)
  plan(mBord, new CANNON.Vec3(W, 0, 0), [0, -Math.PI / 2, 0]);   // bord droit
  plan(mBord, new CANNON.Vec3(0, 0, 0), [0, 0, 0]);              // bord du haut (normale +z)
  plan(mBord, new CANNON.Vec3(0, 0, H), [0, Math.PI, 0]);        // bord du bas
  const de = new CANNON.Body({ mass: 1, material: mDe, shape: new CANNON.Box(new CANNON.Vec3(d / 2, d / 2, d / 2)), linearDamping: 0.04, angularDamping: 0.08 });
  de.sleepSpeedLimit = 0.25; de.sleepTimeLimit = 0.2;
  de.position.set(depart.p.x, depart.p.y, depart.p.z);
  de.quaternion.set(depart.q.x, depart.q.y, depart.q.z, depart.q.w);
  // lancé vers un point du plateau assez loin de la main, en tournant
  const cible = new THREE.Vector3(W * (0.25 + Math.random() * 0.5), 0, H * (0.25 + Math.random() * 0.5));
  const dir = cible.clone().sub(new THREE.Vector3(depart.p.x, 0, depart.p.z));
  if (dir.length() < 0.5) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
  dir.normalize();
  const vitesse = Math.min(17, Math.max(8, Math.hypot(W, H) * 0.9));
  de.velocity.set(dir.x * vitesse, -1 - Math.random() * 2, dir.z * vitesse);
  const tourne = () => (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 14);
  de.angularVelocity.set(tourne(), tourne(), tourne());
  monde.addBody(de);
  const images: Image[] = [], chocs: Simulation['chocs'] = [];
  let derniereImage = -10;
  de.addEventListener('collide', (e: any) => {
    const v = Math.abs(e.contact?.getImpactVelocityAlongNormal?.() ?? 0);
    if (v > 1.5 && images.length - derniereImage > 3) { chocs.push({ image: images.length, force: Math.min(1, v / 14) }); derniereImage = images.length; }
  });
  for (let k = 0; k < 60 * 4.5; k++) {
    if (k === 60 * 2.2) { de.linearDamping = 0.5; de.angularDamping = 0.6; }   // finit de rouler sans traîner
    monde.step(PAS / 2); monde.step(PAS / 2);
    images.push({ p: new THREE.Vector3(de.position.x, de.position.y, de.position.z), q: new THREE.Quaternion(de.quaternion.x, de.quaternion.y, de.quaternion.z, de.quaternion.w) });
    if (de.sleepState === CANNON.Body.SLEEPING) break;
  }
  // posé bien à plat à la fin
  const fin = images[images.length - 1];
  const haut = faceDuHaut(fin.q);
  const aplat = new THREE.Quaternion().setFromUnitVectors(AXES[haut].clone().applyQuaternion(fin.q), new THREE.Vector3(0, 1, 0)).multiply(fin.q);
  const n = Math.min(12, images.length);
  for (let k = 0; k < n; k++) {
    const im = images[images.length - n + k];
    im.q.slerp(aplat, (k + 1) / n);
    im.p.y += (d / 2 - im.p.y) * ((k + 1) / n);
  }
  return { images, chocs };
}

/** quelle face de la géométrie regarde vers le haut */
function faceDuHaut(q: THREE.Quaternion): number {
  const haut = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
  let m = 0;
  AXES.forEach((a, i) => { if (a.dot(haut) > AXES[m].dot(haut)) m = i; });
  return m;
}

export function De3D({ largeur: W, hauteur: H, lancement, valeur, faces, manuel, son, taille = 0.8, onArret }: PropsDe3D) {
  const boite = useRef<HTMLDivElement>(null);
  const api = useRef<{ lancer: (v: number, manuel: boolean) => void; poser: (v: number | null) => void } | null>(null);
  const rappel = useRef(onArret);
  rappel.current = onArret;
  const avecSon = useRef(son);
  avecSon.current = son;
  const lancementVu = useRef(lancement);
  lancementVu.current = lancement;

  useEffect(() => {
    const el = boite.current;
    if (!el) return;
    const d = taille, chiffres = faces !== 6;
    let rendu: THREE.WebGLRenderer;
    try { rendu = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { return; }   // pas de WebGL : pas de dé 3D
    rendu.setPixelRatio(Math.min(3, (window.devicePixelRatio || 1) * 1.5));
    rendu.shadowMap.enabled = true;
    rendu.shadowMap.type = THREE.PCFSoftShadowMap;
    rendu.toneMapping = THREE.ACESFilmicToneMapping;
    rendu.outputColorSpace = THREE.SRGBColorSpace;
    rendu.toneMappingExposure = 0.9;
    rendu.domElement.style.width = '100%';
    rendu.domElement.style.height = '100%';
    el.appendChild(rendu.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(rendu);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    // caméra au-dessus du plateau : le sol remplit exactement le plateau dessiné en dessous
    const fov = 26;
    const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 400);
    camera.position.set(W / 2, H / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)), H / 2);
    camera.up.set(0, 0, -1);
    camera.lookAt(W / 2, 0, H / 2);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5b3a22, 0.7));
    const soleil = new THREE.DirectionalLight(0xffffff, 2.3);
    soleil.position.set(W * 0.3, 14, H * 0.15);
    soleil.target.position.set(W / 2, 0, H / 2);
    soleil.castShadow = true;
    soleil.shadow.mapSize.set(1024, 1024);
    const r = Math.max(W, H);
    Object.assign(soleil.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 });
    soleil.shadow.radius = 5;
    soleil.shadow.bias = -0.0006;
    scene.add(soleil, soleil.target);
    const sol = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShadowMaterial({ opacity: 0.38 }));
    sol.rotation.x = -Math.PI / 2;
    sol.position.set(W / 2, 0, H / 2);
    sol.receiveShadow = true;
    scene.add(sol);

    const textures = new Map<number, THREE.CanvasTexture>();
    const texture = (n: number) => { if (!textures.has(n)) textures.set(n, textureFace(n, chiffres)); return textures.get(n)!; };
    const matieres = AXES.map(() => new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
    const appliquerValeurs = (v: number[]) => v.forEach((n, i) => { matieres[i].map = texture(n); matieres[i].needsUpdate = true; });
    const geo = new RoundedBoxGeometry(d, d, d, 6, d * 0.16);
    const visuel = new THREE.Mesh(geo, matieres);
    visuel.castShadow = true;
    const corps = new THREE.Group();
    corps.add(visuel);
    scene.add(corps);

    /** la face `face` de la géométrie doit montrer v : dé à 6 faces = rotation du dé, sinon = chiffres repeints */
    const preparer = (face: number, v: number) => {
      if (!chiffres) {
        const vv = Math.max(1, Math.min(6, v));
        const origine = VALEUR_FACE.indexOf(vv);
        memoire.retourne = new THREE.Quaternion().setFromUnitVectors(AXES[origine], AXES[face]);
        memoire.valeurs = VALEUR_FACE.slice();
      } else {
        const autres = Array.from({ length: Math.max(2, faces) }, (_, i) => i + 1).filter((n) => n !== v).sort(() => Math.random() - 0.5);
        memoire.valeurs = AXES.map((_, i) => (i === face ? v : autres[i % autres.length] ?? v));
        memoire.retourne = new THREE.Quaternion();
      }
      visuel.quaternion.copy(memoire.retourne);
      appliquerValeurs(memoire.valeurs);
    };

    let taille0 = { w: 0, h: 0 };
    const dessiner = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      if (w !== taille0.w || h !== taille0.h) { rendu.setSize(w, h, false); taille0 = { w, h }; }
      rendu.render(scene, camera);
    };
    const obs = new ResizeObserver(() => dessiner());
    obs.observe(el);

    let anim = 0;
    const arreter = () => { cancelAnimationFrame(anim); anim = 0; };
    const placer = (im: Image) => { corps.position.copy(im.p); corps.quaternion.copy(im.q); };
    const auRepos = (): Image => ({
      p: memoire.pos?.clone() ?? new THREE.Vector3(W / 2, d / 2, H / 2),
      q: memoire.quat?.clone() ?? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4)
    });
    const finir = (im: Image, v: number) => {
      placer(im);
      memoire.pos = im.p.clone(); memoire.quat = im.q.clone();
      dessiner();
      rappel.current?.(v);
    };

    /** dé posé, valeur en haut, sans animation (arrivée sur l'écran) */
    const poser = (v: number | null) => {
      arreter();
      const im = auRepos();
      if (memoire.lancement !== -1 && (v == null || memoire.lancement === lancementVu.current)) {
        visuel.quaternion.copy(memoire.retourne);
        appliquerValeurs(memoire.valeurs);
      } else {
        // première fois sur cet écran, ou lancer fait pendant que le plateau n'était pas affiché
        preparer(faceDuHaut(im.q), v ?? 1);
        if (v != null) memoire.lancement = lancementVu.current;
      }
      placer(im);
      dessiner();
    };

    const lancer = (v: number, physique: boolean) => {
      arreter();
      const repos = auRepos();
      if (physique) {
        // dé physique : petit saut, il retombe sur la bonne face
        const tour = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
        const fin: Image = { p: repos.p.clone().setY(d / 2), q: tour };
        preparer(2, v);
        const t0 = performance.now();
        const pas = () => {
          const k = Math.min(1, (performance.now() - t0) / 550);
          const q = repos.q.clone().slerp(fin.q, k);
          placer({ p: new THREE.Vector3(fin.p.x, d / 2 + Math.sin(k * Math.PI) * 1.4, fin.p.z), q });
          dessiner();
          if (k < 1) anim = requestAnimationFrame(pas);
          else { if (avecSon.current) sons.chocDe(0.6); finir(fin, v); }
        };
        anim = requestAnimationFrame(pas);
        return;
      }
      // la main : au-dessus du dé, sans sortir du plateau
      const marge = Math.min(1.3, W / 3, H / 3);
      const main = new THREE.Vector3(Math.max(marge, Math.min(W - marge, repos.p.x)), HAUTEUR_MAIN, Math.max(marge, Math.min(H - marge, repos.p.z)));
      const qMain = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
      const sim = simuler(W, H, d, { p: main, q: qMain });
      const fin = sim.images[sim.images.length - 1];
      preparer(faceDuHaut(fin.q), v);
      if (avecSon.current) sons.secouerDe(DUREE_PRISE + DUREE_SECOUE);
      const t0 = performance.now();
      let choc = 0;
      const pas = () => {
        const t = (performance.now() - t0) / 1000;
        if (t < DUREE_PRISE) {
          // ramassé
          const k = t / DUREE_PRISE, e = k * k * (3 - 2 * k);
          placer({ p: repos.p.clone().lerp(main, e), q: repos.q.clone().slerp(qMain, e) });
        } else if (t < DUREE_PRISE + DUREE_SECOUE) {
          // secoué : tremblements rapides qui se calment juste avant le lancer
          const s = t - DUREE_PRISE, amp = Math.min(1, (DUREE_SECOUE - s) / 0.15);
          const j = d * 0.32 * amp;
          const p = main.clone().add(new THREE.Vector3(Math.sin(s * 61) * j, Math.sin(s * 47 + 1) * j * 0.6, Math.cos(s * 53) * j));
          const w = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(s * 43) * 0.5 * amp, Math.sin(s * 37 + 2) * 0.5 * amp, Math.cos(s * 41) * 0.5 * amp));
          placer({ p, q: qMain.clone().multiply(w) });
        } else {
          const i = Math.floor((t - DUREE_PRISE - DUREE_SECOUE) / PAS);
          while (choc < sim.chocs.length && sim.chocs[choc].image <= i) { if (avecSon.current) sons.chocDe(sim.chocs[choc].force); choc++; }
          if (i >= sim.images.length - 1) { finir(fin, v); anim = 0; return; }
          placer(sim.images[i]);
        }
        dessiner();
        anim = requestAnimationFrame(pas);
      };
      anim = requestAnimationFrame(pas);
    };
    api.current = { lancer, poser };
    poser(valeur);

    return () => {
      arreter();
      obs.disconnect();
      api.current = null;
      geo.dispose();
      matieres.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      sol.geometry.dispose(); (sol.material as THREE.Material).dispose();
      env.dispose(); pmrem.dispose();
      rendu.dispose();
      rendu.domElement.remove();
    };
  }, [W, H, faces, taille]); // eslint-disable-line

  // nouveau lancer pendant que le plateau est affiché : animation ; sinon (arrivée sur l'écran) : le dé est déjà posé
  const vu = useRef(lancement);
  useEffect(() => {
    if (lancement === vu.current) return;
    vu.current = lancement;
    if (valeur == null || !api.current) return;
    memoire.lancement = lancement;
    api.current.lancer(valeur, manuel);
  }, [lancement]); // eslint-disable-line

  return <div ref={boite} className="pointer-events-none absolute inset-0 z-30" aria-hidden />;
}

export default De3D;
