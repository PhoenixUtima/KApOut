// KApOut — fichiers de données : Donnees\Quiz (*.quiz.json), Donnees\Medias, Donnees\Rapports.
// Tout s'enregistre automatiquement ; pour sauvegarder ou partager, il suffit de copier le dossier Donnees.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { type Quiz, type QuizResume, type Rapport, type RapportResume, normaliserQuiz, nouveauQuiz, nouvelId } from '@kapout/shared';

export const SOUS_DOSSIERS = ['Quiz', 'Medias', 'Rapports', 'Exports'] as const;

export interface OptionsStockage {
  racine: () => string;
  /** mettre un fichier à la corbeille (Electron : shell.trashItem) */
  corbeille?: (p: string) => Promise<void>;
}

export const slug = (s: string) =>
  String(s || 'quiz').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'quiz';

const nomFichierSur = (s: string) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').trim().slice(0, 80) || 'sans-nom';

function ecrireAtomique(p: string, contenu: string | Buffer) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, contenu);
  fs.renameSync(tmp, p);
}

export class Stockage {
  private fichiers = new Map<string, string>(); // id du quiz -> nom de fichier
  constructor(private o: OptionsStockage) {}

  dossier(s: (typeof SOUS_DOSSIERS)[number]) {
    const d = path.join(this.o.racine(), s);
    fs.mkdirSync(d, { recursive: true });
    return d;
  }
  preparer() { for (const s of SOUS_DOSSIERS) this.dossier(s); }

  /* ---------------- quiz ---------------- */

  listerQuiz(): QuizResume[] {
    const d = this.dossier('Quiz');
    const out: QuizResume[] = [];
    this.fichiers.clear();
    for (const f of fs.readdirSync(d)) {
      if (!f.toLowerCase().endsWith('.quiz.json')) continue;
      try {
        const brut = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8').replace(/^\uFEFF/, ''));
        let q = normaliserQuiz(brut);
        if (this.fichiers.has(q.id)) {
          // deux fichiers avec le même id (fichier copié à la main) : on donne un nouvel id à celui-ci
          q = { ...q, id: nouvelId() };
          ecrireAtomique(path.join(d, f), JSON.stringify(q, null, 2));
        } else if (!brut || brut.id !== q.id) ecrireAtomique(path.join(d, f), JSON.stringify(q, null, 2));
        this.fichiers.set(q.id, f);
        out.push({ id: q.id, fichier: f, titre: q.titre, description: q.description, couverture: q.couverture, mode: q.mode, nbQuestions: q.questions.length, modifie: q.modifie });
      } catch (e) { console.error('Quiz illisible :', f, e); }
    }
    return out.sort((a, b) => b.modifie - a.modifie);
  }

  private fichierDe(id: string): string | null {
    if (!this.fichiers.has(id)) this.listerQuiz();
    return this.fichiers.get(id) || null;
  }

  lireQuiz(id: string): Quiz | null {
    const f = this.fichierDe(id);
    if (!f) return null;
    try { return normaliserQuiz(JSON.parse(fs.readFileSync(path.join(this.dossier('Quiz'), f), 'utf8').replace(/^\uFEFF/, ''))); }
    catch { return null; }
  }

  /** enregistre (le nom du fichier suit le titre du quiz) */
  enregistrerQuiz(brut: unknown, garderDate = false): Quiz {
    const q = normaliserQuiz(brut);
    if (!garderDate) q.modifie = Date.now();
    const d = this.dossier('Quiz');
    const ancien = this.fichierDe(q.id);
    const base = slug(q.titre);
    let nom = base + '.quiz.json';
    for (let i = 2; fs.existsSync(path.join(d, nom)) && nom !== ancien; i++) nom = `${base}-${i}.quiz.json`;
    ecrireAtomique(path.join(d, nom), JSON.stringify(q, null, 2));
    if (ancien && ancien !== nom) { try { fs.unlinkSync(path.join(d, ancien)); } catch {} }
    this.fichiers.set(q.id, nom);
    return q;
  }

  creerQuiz(titre?: string, mode?: Quiz['mode']): Quiz {
    return this.enregistrerQuiz(nouveauQuiz(titre || 'Nouveau quiz', mode || 'classique'));
  }

  dupliquerQuiz(id: string): Quiz | null {
    const q = this.lireQuiz(id);
    if (!q) return null;
    return this.enregistrerQuiz({ ...q, id: nouvelId(), titre: q.titre + ' (copie)', cree: Date.now() });
  }

  async supprimerQuiz(id: string): Promise<boolean> {
    const f = this.fichierDe(id);
    if (!f) return false;
    const p = path.join(this.dossier('Quiz'), f);
    if (this.o.corbeille) await this.o.corbeille(p); else fs.unlinkSync(p);
    this.fichiers.delete(id);
    return true;
  }

  /** Export partageable : le quiz + ses images intégrées. Écrit dans Donnees\Exports. */
  exporterQuiz(id: string): string | null {
    const q = this.lireQuiz(id);
    if (!q) return null;
    const medias: Record<string, string> = {};
    const ajouter = (src?: string | null) => {
      if (!src || !src.startsWith('medias/')) return;
      const p = path.join(this.dossier('Medias'), path.basename(src));
      if (fs.existsSync(p)) medias[path.basename(src)] = fs.readFileSync(p).toString('base64');
    };
    ajouter(q.couverture);
    for (const x of q.questions) {
      if (x.media?.type === 'image') ajouter(x.media.src);
      ajouter(x.son);
      if (x.blindtest?.source?.type === 'fichier') ajouter(x.blindtest.source.src);
      ajouter(x.blindtest?.pochette);
    }
    const p = path.join(this.dossier('Exports'), slug(q.titre) + '.quiz.json');
    ecrireAtomique(p, JSON.stringify({ ...q, medias }, null, 2));
    return p;
  }

  /** Import d'un quiz (fichier .quiz.json, éventuellement avec images intégrées). */
  importerQuiz(brut: any): Quiz {
    if (brut && typeof brut.medias === 'object' && brut.medias) {
      for (const [nom, b64] of Object.entries(brut.medias)) {
        if (!/^[\w.-]+\.(webp|png|jpe?g|gif|ogg|oga|mp3|wav|webm|flac|m4a|aac)$/i.test(nom) || typeof b64 !== 'string') continue;
        const p = path.join(this.dossier('Medias'), nom);
        if (!fs.existsSync(p)) ecrireAtomique(p, Buffer.from(b64, 'base64'));
      }
    }
    const q = normaliserQuiz(brut);
    this.listerQuiz();
    if (this.fichiers.has(q.id)) q.id = nouvelId();
    return this.enregistrerQuiz(q, true);
  }

  /* ---------------- images ---------------- */

  async enregistrerImage(donnees: Buffer): Promise<string> {
    const sharp = (await import('sharp')).default;
    const sortie = await sharp(donnees, { animated: false }).rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
    const nom = crypto.createHash('sha1').update(sortie).digest('hex').slice(0, 16) + '.webp';
    const p = path.join(this.dossier('Medias'), nom);
    if (!fs.existsSync(p)) ecrireAtomique(p, sortie);
    return 'medias/' + nom;
  }

  /** bruitage trouvé par l'IA (gardé tel quel, nommé par son empreinte) */
  async enregistrerSon(donnees: Buffer, ext: string): Promise<string> {
    const e = /^(ogg|oga|mp3|wav|webm|flac|m4a|aac)$/i.test(ext) ? ext.toLowerCase() : 'ogg';
    const nom = crypto.createHash('sha1').update(donnees).digest('hex').slice(0, 16) + '.' + e;
    const p = path.join(this.dossier('Medias'), nom);
    if (!fs.existsSync(p)) ecrireAtomique(p, donnees);
    return 'medias/' + nom;
  }

  /* ---------------- rapports ---------------- */

  enregistrerRapport(r: Rapport): string {
    const d = new Date(r.debut);
    const z = (n: number) => String(n).padStart(2, '0');
    const base = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}_${slug(r.quizTitre)}`;
    const dir = this.dossier('Rapports');
    let nom = base;
    for (let i = 2; fs.existsSync(path.join(dir, nom + '.json')); i++) nom = `${base}-${i}`;
    ecrireAtomique(path.join(dir, nom + '.json'), JSON.stringify(r, null, 2));
    ecrireAtomique(path.join(dir, nom + '.csv'), '\uFEFF' + rapportCsv(r));
    return nom + '.json';
  }

  listerRapports(): RapportResume[] {
    const dir = this.dossier('Rapports');
    const out: RapportResume[] = [];
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')) as Rapport;
        if (r.format !== 'kapout/rapport/1') continue;
        out.push({ fichier: f, quizTitre: r.quizTitre, debut: r.debut, nbJoueurs: r.joueurs.length, nbQuestions: r.questions.length, mode: r.mode });
      } catch {}
    }
    return out.sort((a, b) => b.debut - a.debut);
  }

  cheminRapport(fichier: string): string | null {
    const f = path.basename(String(fichier || ''));
    if (!/\.(json|csv)$/.test(f)) return null;
    const p = path.join(this.dossier('Rapports'), f);
    return fs.existsSync(p) ? p : null;
  }

  lireRapport(fichier: string): Rapport | null {
    const p = this.cheminRapport(fichier);
    if (!p || !p.endsWith('.json')) return null;
    try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
  }

  async supprimerRapport(fichier: string) {
    const p = this.cheminRapport(fichier);
    if (!p) return false;
    for (const x of [p, p.replace(/\.json$/, '.csv')]) {
      if (!fs.existsSync(x)) continue;
      if (this.o.corbeille) await this.o.corbeille(x); else fs.unlinkSync(x);
    }
    return true;
  }
}

/* ---------------- export CSV (séparateur « ; » pour Excel en français) ---------------- */

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const ligne = (t: unknown[]) => t.map(cell).join(';');

export function rapportCsv(r: Rapport): string {
  const L: string[] = [];
  const date = new Date(r.debut).toLocaleString('fr-FR');
  L.push(ligne(['KApOut - Rapport de partie']));
  L.push(ligne(['Quiz', r.quizTitre]));
  L.push(ligne(['Date', date]));
  L.push(ligne(['Joueurs', r.joueurs.length]));
  L.push('');
  L.push(ligne(['Rang', 'Joueur', 'Équipe', 'Score', 'Bonnes réponses', 'Questions répondues', ...r.questions.map((q) => `Q${q.index}`)]));
  for (const j of r.joueurs) {
    const parQ = r.questions.map((q) => {
      const x = q.reponses.find((y) => y.joueur === j.pseudo);
      if (!x || x.reponse == null) return '-';
      const m = x.correcte === true ? '✓' : x.correcte === false ? '✗' : '';
      return `${x.reponse} ${m}${x.points ? ` (+${x.points})` : ''}`.trim();
    });
    L.push(ligne([j.rang, j.pseudo, j.equipe || '', j.score, j.bonnes, j.repondues, ...parQ]));
  }
  L.push('');
  L.push(ligne(['N°', 'Question', 'Type', 'Réponses', 'Bonnes réponses', 'Taux de réussite']));
  for (const q of r.questions) L.push(ligne([q.index, q.texte, q.type, q.nbReponses, q.nbCorrectes, q.tauxReussite == null ? '' : q.tauxReussite + ' %']));
  if (r.equipes?.length) {
    L.push('');
    L.push(ligne(['Équipe', 'Score', 'Case']));
    for (const e of r.equipes) L.push(ligne([e.nom, e.score, e.position != null ? e.position + 1 : '']));
  }
  return L.join('\r\n') + '\r\n';
}

export { nomFichierSur };
