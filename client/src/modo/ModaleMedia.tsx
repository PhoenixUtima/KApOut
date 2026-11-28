// Ajout d'un média : image du PC (glisser-déposer), image par lien (téléchargée si possible), vidéo YouTube.
import { useState } from 'react';
import { idYoutube, type Media } from '@kapout/shared';
import { api } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Modale } from '../composants/Modale';
import { YouTube } from '../composants/YouTube';
import { Icone } from '../composants/Icone';

interface Props { ouverte: boolean; onFermer: () => void; onChoisir: (m: Media) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void; imagesSeulement?: boolean }

const lireFichier = (f: File) => new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = ko; r.readAsDataURL(f); });

export function ModaleMedia({ ouverte, onFermer, onChoisir, notifier, imagesSeulement = false }: Props) {
  const [onglet, setOnglet] = useState<'pc' | 'url' | 'youtube'>('pc');
  const [lien, setLien] = useState('');
  const [yt, setYt] = useState('');
  const [debut, setDebut] = useState(0);
  const [fin, setFin] = useState<number | ''>('');
  const [occupe, setOccupe] = useState(false);
  const [survol, setSurvol] = useState(false);
  const idYt = idYoutube(yt);

  async function envoyerFichier(f?: File | null) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return notifier(texteErreur('imageInvalide'), 'erreur');
    if (f.size > 30e6) return notifier(texteErreur('imageTropGrande'), 'erreur');
    setOccupe(true);
    try { const r = await api<{ src: string }>('/medias', { corps: { donnees: await lireFichier(f) } }); onChoisir({ type: 'image', src: r.src }); }
    catch (e: any) { notifier(texteErreur(e?.message), 'erreur'); }
    finally { setOccupe(false); }
  }
  async function envoyerLien() {
    const url = lien.trim();
    if (!/^https?:\/\//i.test(url)) return notifier(texteErreur('urlInvalide'), 'erreur');
    setOccupe(true);
    try { const r = await api<{ src: string }>('/medias/url', { corps: { url } }); onChoisir({ type: 'image', src: r.src }); setLien(''); }
    catch {
      // téléchargement impossible (site qui bloque…) : on garde le lien tel quel
      notifier(T.editeur.imageGardeeEnLigne);
      onChoisir({ type: 'image', src: url }); setLien('');
    } finally { setOccupe(false); }
  }

  const onglets = imagesSeulement ? (['pc', 'url'] as const) : (['pc', 'url', 'youtube'] as const);
  return (
    <Modale ouverte={ouverte} onFermer={onFermer} largeur={640} titre={T.editeur.mediaTitre}>
      <div className="mb-4 flex rounded-lg bg-gray-100 p-1">
        {onglets.map((o) => (
          <button key={o} onClick={() => setOnglet(o)} className={'flex-1 rounded-md py-2 text-sm font-black ' + (onglet === o ? 'bg-white text-k-violet shadow' : 'text-gray-500')}>
            {o === 'pc' ? <><Icone nom="image" className="mr-1.5 align-[-0.15em]" />{T.editeur.imagePC}</> : o === 'url' ? <><Icone nom="lien" className="mr-1.5 align-[-0.15em]" />{T.editeur.imageURL}</> : <><Icone nom="lecture" className="mr-1.5 align-[-0.15em]" />{T.editeur.youtube}</>}
          </button>
        ))}
      </div>

      {onglet === 'pc' && (
        <label onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); envoyerFichier(e.dataTransfer.files[0]); }}
          className={'flex h-52 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-4 border-dashed font-black ' + (survol ? 'border-k-violet bg-k-violet/10 text-k-violet' : 'border-gray-300 text-gray-500 hover:border-k-violet')}>
          {occupe ? T.editeur.telechargementImage : <><span className="btn btn-violet pointer-events-none">{T.editeur.choisirFichier}</span>{T.editeur.deposerImage}</>}
          <input type="file" accept="image/*" hidden onChange={(e) => { envoyerFichier(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}

      {onglet === 'url' && (
        <div className="flex flex-col gap-3">
          <input className="champ" placeholder={T.editeur.lienImage} value={lien} onChange={(e) => setLien(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && envoyerLien()} autoFocus />
          {/^https?:\/\//i.test(lien.trim()) && <img src={lien.trim()} alt="" className="max-h-52 self-center rounded-lg object-contain shadow" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />}
          <button className="btn btn-violet self-end" disabled={occupe || !lien.trim()} onClick={envoyerLien}>{occupe ? T.editeur.telechargementImage : T.editeur.utiliser}</button>
        </div>
      )}

      {onglet === 'youtube' && (
        <div className="flex flex-col gap-3">
          <input className="champ" placeholder={T.editeur.lienYoutube} value={yt} autoFocus
            onChange={(e) => { setYt(e.target.value); const r = idYoutube(e.target.value); if (r?.debut) setDebut(r.debut); }} />
          {yt.trim() && !idYt && <p className="text-sm font-bold text-[#e21b3c]">{T.editeur.lienYoutubeInvalide}</p>}
          {idYt && (
            <>
              <YouTube id={idYt.id} debut={debut} fin={fin || undefined} lecture={false} controles className="aspect-video w-full overflow-hidden rounded-lg" />
              <div className="flex items-center gap-4 text-sm font-bold">
                <label className="flex items-center gap-2">{T.editeur.debut}<input type="number" min={0} className="champ !w-24 !py-1" value={debut} onChange={(e) => setDebut(Math.max(0, +e.target.value || 0))} /></label>
                <label className="flex items-center gap-2">{T.editeur.fin}<input type="number" min={0} className="champ !w-24 !py-1" value={fin} placeholder="—" onChange={(e) => setFin(e.target.value === '' ? '' : Math.max(0, +e.target.value))} /></label>
                <span className="ml-auto text-xs text-gray-400">{T.editeur.internetRequis}</span>
              </div>
              <button className="btn btn-violet self-end" onClick={() => { onChoisir({ type: 'youtube', id: idYt.id, debut: debut || undefined, fin: fin || undefined }); setYt(''); setDebut(0); setFin(''); }}>{T.editeur.utiliser}</button>
            </>
          )}
        </div>
      )}
    </Modale>
  );
}
