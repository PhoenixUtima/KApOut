// Éditeur d'une carte blind test : extrait (YouTube ou fichier audio), pré-écoute, mode de réponse, titre / artiste, pochette, buzzer.
import { useEffect, useState } from 'react';
import {
  DUREES_EXTRAIT, MODES_BLINDTEST, DEVINER_BLINDTEST, aDeviner, idYoutube, lireMinutes, ecrireMinutes, devinerDepuisTitreVideo,
  miniatureYoutube, blindTestParDefaut, RELANCES_BUZZER, DELAI_RELANCE_MIN, DELAI_RELANCE_MAX,
  type Question, type ReglageBlindTest, type RelanceBuzzer
} from '@kapout/shared';
import { T, erreur as texteErreur } from '../i18n';
import { api, urlMedia } from '../lib/api';
import { LecteurExtrait } from '../composants/LecteurExtrait';
import { Icone } from '../composants/Icone';
import { ModaleMedia } from './ModaleMedia';
import { Choix } from './EditeurQuestion';

interface Props { q: Question; onChange: (q: Question) => void; notifier: (t: string, type?: 'ok' | 'erreur') => void }
type InfoVideo = { etat: 'verification' } | { etat: 'ok'; titre: string; chaine: string } | { etat: 'introuvable' | 'nonIntegrable' | 'horsLigne' };

const lireFichier = (f: File) => new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = ko; r.readAsDataURL(f); });

export function EditeurBlindTest({ q, onChange, notifier }: Props) {
  const b = q.blindtest || blindTestParDefaut();
  const maj = (p: Partial<ReglageBlindTest>) => onChange({ ...q, blindtest: { ...b, ...p } });
  const [onglet, setOnglet] = useState<'youtube' | 'fichier'>(b.source?.type === 'fichier' ? 'fichier' : 'youtube');
  const [lien, setLien] = useState('');
  const [info, setInfo] = useState<InfoVideo | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [ecoute, setEcoute] = useState(0);        // 0 = arrêté ; sinon numéro de lecture (relance au clic)
  const [voirVideo, setVoirVideo] = useState(false);
  const [pochette, setPochette] = useState(false);
  const [debutTexte, setDebutTexte] = useState(ecrireMinutes(b.debut));
  const idYt = b.source?.type === 'youtube' ? b.source.id : null;

  useEffect(() => { setDebutTexte(ecrireMinutes(b.debut)); }, [b.debut]);
  useEffect(() => { setEcoute(0); setVoirVideo(false); }, [q.id, b.source?.type, idYt, b.source?.type === 'fichier' ? b.source.src : '']);

  // vérification de la vidéo (existe ? intégrable ?) à chaque changement d'extrait YouTube
  useEffect(() => {
    if (!idYt) { setInfo(null); return; }
    let annule = false;
    setInfo({ etat: 'verification' });
    api<InfoVideo>('/youtube/' + idYt).then((r) => { if (!annule) setInfo(r); }).catch(() => { if (!annule) setInfo({ etat: 'horsLigne' }); });
    return () => { annule = true; };
  }, [idYt]);

  function choisirLien(v: string) {
    setLien(v);
    const r = idYoutube(v);
    if (!r) return;
    maj({ source: { type: 'youtube', id: r.id }, ...(r.debut ? { debut: r.debut } : {}) });
    setLien('');
  }

  async function envoyerAudio(f?: File | null) {
    if (!f) return;
    if (!/^(audio\/|video\/(ogg|webm|mp4))/.test(f.type) && !/\.(mp3|ogg|oga|wav|webm|flac|m4a|aac)$/i.test(f.name)) return notifier(texteErreur('sonInvalide'), 'erreur');
    if (f.size > 25e6) return notifier(texteErreur('sonTropGrand'), 'erreur');
    setEnvoi(true);
    try {
      let donnees = await lireFichier(f);
      if (!/^data:(audio|video)\//.test(donnees)) donnees = donnees.replace(/^data:[^;]*;/, 'data:audio/mpeg;');   // type inconnu de Windows
      const r = await api<{ src: string }>('/medias/son', { corps: { donnees, nom: f.name } });
      maj({ source: { type: 'fichier', src: r.src } });
      if (!b.titre && !b.artiste) maj({ source: { type: 'fichier', src: r.src }, ...devinerDepuisTitreVideo(f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')) });
    } catch (e: any) { notifier(texteErreur(e?.message), 'erreur'); }
    finally { setEnvoi(false); }
  }

  const remplir = () => { if (info?.etat === 'ok') maj(devinerDepuisTitreVideo(info.titre, info.chaine)); };
  const dv = aDeviner(b.deviner);
  const carte = 'rounded-xl bg-white p-4 shadow';
  const titreCarte = 'mb-2 font-black';

  return (
    <div className="flex w-full flex-col gap-4">
      {/* ---- extrait ---- */}
      <div className={carte}>
        <div className="mb-3 flex items-center gap-3">
          <p className="flex-1 font-black"><Icone nom="musique" className="mr-2 align-[-0.15em]" />{T.blindtest.extrait}</p>
          <div className="flex rounded-lg bg-gray-100 p-1">
            {(['youtube', 'fichier'] as const).map((o) => (
              <button key={o} onClick={() => setOnglet(o)} className={'rounded-md px-3 py-1.5 text-sm font-black ' + (onglet === o ? 'bg-white text-k-violet shadow' : 'text-gray-500')}>
                {o === 'youtube' ? T.blindtest.sourceYoutube : T.blindtest.sourceFichier}
              </button>
            ))}
          </div>
        </div>

        {onglet === 'youtube' && (
          <input className="champ mb-3" placeholder={T.blindtest.lienYoutube} value={lien} onChange={(e) => choisirLien(e.target.value)} onPaste={(e) => { e.preventDefault(); choisirLien(e.clipboardData.getData('text')); }} />
        )}
        {onglet === 'fichier' && (
          <label onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); envoyerAudio(e.dataTransfer.files[0]); }}
            className={'mb-3 flex h-24 cursor-pointer flex-col items-center justify-center gap-1 border-4 border-dashed text-sm font-black ' + (survol ? 'border-k-violet bg-k-violet/10 text-k-violet' : 'border-gray-300 text-gray-500 hover:border-k-violet')}>
            {envoi ? T.blindtest.envoiAudio : <><span className="btn btn-violet pointer-events-none !py-1.5 text-sm">{T.blindtest.choisirAudio}</span>{T.blindtest.deposerAudio}</>}
            <input type="file" accept="audio/*,.mp3,.ogg,.oga,.wav,.flac,.m4a,.aac" className="hidden" onChange={(e) => { envoyerAudio(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        )}

        {/* état de l'extrait choisi */}
        {idYt && info && (
          <div className={'mb-3 flex items-start gap-2 px-3 py-2 text-sm font-bold ' + (info.etat === 'ok' ? 'bg-[#66bf39]/15 text-[#26600c]' : info.etat === 'verification' ? 'bg-gray-100 text-gray-500' : 'bg-[#ff3355]/12 text-[#b0102c]')}>
            <Icone nom={info.etat === 'ok' ? 'coche' : info.etat === 'verification' ? 'rejouer' : 'alerte'} className="mt-0.5" />
            <span className="flex-1">
              {info.etat === 'verification' ? T.blindtest.verification : info.etat === 'ok' ? T.blindtest.videoOk(info.titre) : T.blindtest.etatVideo[info.etat]}
              {info.etat === 'ok' && <button className="btn btn-lien !p-0 !pl-2 text-sm underline" onClick={remplir}>{T.blindtest.preremplir}</button>}
            </span>
          </div>
        )}
        {b.source?.type === 'fichier' && <p className="mb-3 bg-[#66bf39]/15 px-3 py-2 text-sm font-bold text-[#26600c]"><Icone nom="coche" className="mr-1 align-[-0.15em]" />{T.blindtest.fichierPret} · {b.source.src.replace(/^medias\//, '')}</p>}

        {b.source && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.debut}
                <input className="champ mt-1 !w-24 text-center" value={debutTexte} placeholder="0:00"
                  onChange={(e) => setDebutTexte(e.target.value)}
                  onBlur={() => { const v = lireMinutes(debutTexte); if (v == null) setDebutTexte(ecrireMinutes(b.debut)); else maj({ debut: v }); }} />
              </label>
              <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.duree}
                <select className="champ mt-1 !w-28" value={b.duree} onChange={(e) => maj({ duree: +e.target.value })}>
                  {DUREES_EXTRAIT.map((d) => <option key={d} value={d}>{T.blindtest.secondes(d)}</option>)}
                </select>
              </label>
              <button className={'btn !py-2 text-sm ' + (ecoute ? 'btn-gris' : 'btn-violet')} onClick={() => setEcoute(ecoute ? 0 : Date.now())}>
                <Icone nom={ecoute ? 'pause' : 'lecture'} /> {ecoute ? T.blindtest.arreter : T.blindtest.preEcoute}
              </button>
              {ecoute > 0 && idYt && <button className="btn btn-gris !py-2 text-sm" onClick={() => setVoirVideo(!voirVideo)}>{voirVideo ? T.blindtest.cacherVideo : T.blindtest.voirVideo}</button>}
            </div>
            {ecoute > 0 && (
              <LecteurExtrait key={ecoute} source={b.source} debut={b.debut} duree={b.duree} lecture={ecoute} son video={voirVideo} compact
                onFin={() => setEcoute(0)} className={'mt-3 w-full ' + (voirVideo ? 'aspect-video max-h-[40vh]' : 'h-24')} />
            )}
          </>
        )}
      </div>

      {/* ---- mode de réponse et réponse attendue ---- */}
      <div className={carte}>
        <p className={titreCarte}>{T.blindtest.modeReponse}</p>
        <div className="mb-1 grid grid-cols-3 gap-2">
          {MODES_BLINDTEST.map((m) => (
            <button key={m} onClick={() => maj({ mode: m })} className={'border-2 px-3 py-2 text-sm font-black ' + (b.mode === m ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 text-gray-600 hover:border-k-violet')}>
              <Icone nom={m === 'qcm' ? 'cible' : m === 'libre' ? 'clavier' : 'eclair'} className="mr-1.5 align-[-0.15em]" />{T.blindtest.modes[m]}
            </button>
          ))}
        </div>
        <p className="mb-4 text-xs font-bold text-gray-400">{T.blindtest.modesAide[b.mode]}</p>

        {b.mode !== 'qcm' && (
          <>
            <p className={titreCarte}>{T.blindtest.aDeviner}</p>
            <div className="mb-1 flex gap-2">
              {DEVINER_BLINDTEST.map((d) => (
                <button key={d} onClick={() => maj({ deviner: d })} className={'border-2 px-3 py-1.5 text-sm font-black ' + (b.deviner === d ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 text-gray-600 hover:border-k-violet')}>{T.blindtest.deviner[d]}</button>
              ))}
            </div>
            {b.deviner === 'les2' && <p className="mb-3 text-xs font-bold text-gray-400">{T.blindtest.devinerAide}</p>}
          </>
        )}

        {b.mode === 'qcm' && <div className="mb-4"><p className="mb-1 text-xs font-bold text-gray-400">{T.blindtest.propositionsAide}</p><Choix q={q} onChange={onChange} /></div>}
        {b.mode === 'qcm' && <p className="mb-2 text-sm font-black text-gray-600">{T.blindtest.reponseRevelee}</p>}

        <div className="grid grid-cols-2 gap-4">
          <ChampVariantes titre={T.blindtest.titre} valeur={b.titre} variantes={b.variantesTitre} actif={b.mode === 'qcm' || dv.titre} avecVariantes={b.mode === 'libre'}
            onValeur={(titre) => maj({ titre })} onVariantes={(variantesTitre) => maj({ variantesTitre })} />
          <ChampVariantes titre={T.blindtest.artiste} valeur={b.artiste} variantes={b.variantesArtiste} actif={b.mode === 'qcm' || dv.artiste} avecVariantes={b.mode === 'libre'}
            onValeur={(artiste) => maj({ artiste })} onVariantes={(variantesArtiste) => maj({ variantesArtiste })} />
        </div>
        {b.mode === 'libre' && <p className="mt-2 text-xs font-bold text-gray-400">{T.blindtest.variantesAide}</p>}
      </div>

      {/* ---- buzzer ---- */}
      {b.mode === 'buzzer' && (
        <div className={carte}>
          <p className={titreCarte}><Icone nom="eclair" className="mr-2 align-[-0.15em]" />{T.blindtest.buzzer}</p>
          <label className="mb-3 flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={b.buzzer.pauseAudio} onChange={(e) => maj({ buzzer: { ...b.buzzer, pauseAudio: e.target.checked } })} /> {T.blindtest.pauseAudio}
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.bareme}
              <select className="champ mt-1" value={b.buzzer.bareme} onChange={(e) => maj({ buzzer: { ...b.buzzer, bareme: e.target.value as 'fixe' | 'degressif' } })}>
                <option value="fixe">{T.blindtest.baremes.fixe}</option>
                <option value="degressif">{T.blindtest.baremes.degressif}</option>
              </select>
            </label>
            <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.points}
              <input type="number" min={0} max={5000} step={50} className="champ mt-1" value={b.buzzer.points}
                onChange={(e) => maj({ buzzer: { ...b.buzzer, points: Math.max(0, Math.min(5000, Math.round(+e.target.value || 0))) } })} />
            </label>
            <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.penalite}
              <input type="number" min={0} max={5000} step={50} className="champ mt-1" value={b.buzzer.penalite}
                onChange={(e) => maj({ buzzer: { ...b.buzzer, penalite: Math.max(0, Math.min(5000, Math.round(+e.target.value || 0))) } })} />
            </label>
          </div>
          <p className="mt-2 text-xs font-bold text-gray-400">{b.buzzer.bareme === 'degressif' ? T.blindtest.baremeAide : ''} {T.blindtest.penaliteAide}</p>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <label className="col-span-2 flex flex-col text-sm font-black text-gray-600">{T.blindtest.relance}
              <select className="champ mt-1" value={b.buzzer.relance ?? 'unique'} onChange={(e) => maj({ buzzer: { ...b.buzzer, relance: e.target.value as RelanceBuzzer } })}>
                {RELANCES_BUZZER.map((r) => <option key={r} value={r}>{T.blindtest.relances[r]}</option>)}
              </select>
            </label>
            {b.buzzer.relance === 'cooldown' && (
              <label className="flex flex-col text-sm font-black text-gray-600">{T.blindtest.delaiRelance}
                <input type="number" min={DELAI_RELANCE_MIN} max={DELAI_RELANCE_MAX} step={1} className="champ mt-1" value={b.buzzer.delaiRelance ?? 5}
                  onChange={(e) => maj({ buzzer: { ...b.buzzer, delaiRelance: Math.max(DELAI_RELANCE_MIN, Math.min(DELAI_RELANCE_MAX, Math.round(+e.target.value || DELAI_RELANCE_MIN))) } })} />
              </label>
            )}
          </div>
          <p className="mt-2 text-xs font-bold text-gray-400">{T.blindtest.relancesAide[b.buzzer.relance ?? 'unique']} {(b.buzzer.relance ?? 'unique') !== 'unique' && b.buzzer.penalite > 0 ? T.blindtest.penaliteRelance : ''}</p>
        </div>
      )}

      {/* ---- pochette ---- */}
      <div className={carte + ' flex items-center gap-4'}>
        {(b.pochette || idYt) && <img src={b.pochette ? urlMedia(b.pochette) : miniatureYoutube(idYt!)} alt="" className={'h-20 w-20 shrink-0 object-cover ' + (b.pochette ? '' : 'opacity-50')} />}
        <div className="flex-1">
          <p className="font-black">{T.blindtest.pochette}</p>
          <p className="text-xs font-bold text-gray-400">{T.blindtest.pochetteAide}</p>
        </div>
        <button className="btn btn-gris !py-1.5 text-sm" onClick={() => setPochette(true)}><Icone nom="image" /> {T.blindtest.choisirPochette}</button>
        {b.pochette && <button className="btn btn-gris !py-1.5 text-sm" onClick={() => maj({ pochette: null })}>{T.blindtest.retirerPochette}</button>}
      </div>

      <ModaleMedia ouverte={pochette} onFermer={() => setPochette(false)} notifier={notifier} imagesSeulement
        onChoisir={(m) => { if (m.type === 'image') maj({ pochette: m.src }); setPochette(false); }} />
    </div>
  );
}

function ChampVariantes({ titre, valeur, variantes, actif, avecVariantes, onValeur, onVariantes }: {
  titre: string; valeur: string; variantes: string[]; actif: boolean; avecVariantes: boolean;
  onValeur: (v: string) => void; onVariantes: (v: string[]) => void;
}) {
  return (
    <div className={actif ? '' : 'opacity-60'}>
      <label className="flex flex-col text-sm font-black text-gray-600">{titre}
        <input className="champ mt-1" maxLength={120} value={valeur} onChange={(e) => onValeur(e.target.value)} />
      </label>
      {avecVariantes && actif && (
        <div className="mt-2 flex flex-col gap-1.5">
          {variantes.map((v, i) => (
            <div key={i} className="flex gap-1.5">
              <input className="champ !py-1 text-sm" maxLength={120} placeholder={T.blindtest.variantes} value={v} onChange={(e) => onVariantes(variantes.map((x, k) => (k === i ? e.target.value : x)))} />
              <button className="btn btn-gris !px-2 !py-1" onClick={() => onVariantes(variantes.filter((_, k) => k !== i))}><Icone nom="croix" /></button>
            </div>
          ))}
          {variantes.length < 10 && <button className="btn btn-lien self-start !px-0 text-sm" onClick={() => onVariantes([...variantes, ''])}><Icone nom="plus" /> {T.blindtest.ajouterVariante}</button>}
        </div>
      )}
    </div>
  );
}
