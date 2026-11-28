// Paramètres : démarrage, réseau (port, carte, pare-feu, adresse publique), données, pseudos, IA, son.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { appli, type EtatTunnel, type ParamsAppli } from '../lib/appli';
import { reglerVolume, revelation, sonsBoutonsActifs, activerSonsBoutons } from '../lib/sons';
import { T, erreur as texteErreur } from '../i18n';
import { Icone } from '../composants/Icone';

interface Props { notifier: (t: string, type?: 'ok' | 'erreur') => void }
interface ParamsServeur { filtrePseudos: boolean; motsInterdits: string[]; geminiCle: string; aCleGemini: boolean; geminiModele: string; adresseIP: string; volume: number }
interface Reseau { cartes: { nom: string; adresse: string }[]; choisie: string; port: number; url: string; publique: string | null }

export function Parametres({ notifier }: Props) {
  const a = appli();
  const [pa, setPa] = useState<ParamsAppli | null>(null);
  const [ps, setPs] = useState<ParamsServeur | null>(null);
  const [reseau, setReseau] = useState<Reseau | null>(null);
  const [tunnel, setTunnel] = useState<EtatTunnel | null>(null);
  const [sonsBoutons, setSonsBoutons] = useState(sonsBoutonsActifs());
  const [adresseFixe, setAdresseFixe] = useState('');
  const [jetonFixe, setJetonFixe] = useState('');
  const [cle, setCle] = useState('');
  const [mots, setMots] = useState('');
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);

  const charger = () => {
    api<ParamsServeur>('/params').then((p) => { setPs(p); setCle(p.geminiCle); setMots((p.motsInterdits || []).join('\n')); });
    api<Reseau>('/reseau').then(setReseau).catch(() => {});
    a?.params.get().then((x) => { setPa(x); setAdresseFixe(x.tunnelAdresse || ''); });
  };
  useEffect(() => {
    charger();
    if (a) { a.tunnel.etat().then(setTunnel); a.tunnel.surEtat(setTunnel); }
  }, []); // eslint-disable-line

  const majServeur = async (p: Partial<ParamsServeur>, msg = true) => {
    try { await api('/params', { methode: 'PUT', corps: p }); setPs((x) => (x ? { ...x, ...p } : x)); if (msg) notifier(T.commun.enregistre); }
    catch (e: any) { notifier(texteErreur(e?.message), 'erreur'); }
  };
  const majAppli = async (p: Partial<ParamsAppli>) => { if (!a) return; await a.params.set(p); setPa((x) => (x ? { ...x, ...p } : x)); notifier(T.commun.enregistre); };

  return (
    <div className="defile h-full overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-6">
        <h1 className="text-3xl font-black text-k-violet">{T.parametres.titre}</h1>
        {!a && <p className="rounded-lg bg-[#fff4d1] px-4 py-2 font-bold text-[#7a5a00]">{T.parametres.horsAppli}</p>}

        {a && pa && (
          <Section titre={T.parametres.demarrage}>
            <Case label={T.parametres.pleinEcran} valeur={pa.pleinEcran} onChange={(v) => majAppli({ pleinEcran: v })} />
            <Case label={T.parametres.cinematique} valeur={pa.cinematique} onChange={(v) => majAppli({ cinematique: v })} />
          </Section>
        )}

        <Section titre={T.parametres.reseau}>
          {reseau && (
            <div className="mb-3 rounded-lg bg-gray-50 p-3 font-bold">
              <span className="text-gray-500">{T.ecran.rejoindre ?? 'Adresse'} :</span> <span className="select-all text-k-violet">{reseau.url}</span>
            </div>
          )}
          {reseau && reseau.cartes.length > 0 && (
            <Ligne label={T.parametres.carte}>
              <select className="champ" value={ps?.adresseIP || ''} onChange={(e) => majServeur({ adresseIP: e.target.value }).then(() => api<Reseau>('/reseau').then(setReseau))}>
                <option value="">{T.parametres.auto} ({reseau.choisie})</option>
                {reseau.cartes.map((c) => <option key={c.adresse} value={c.adresse}>{c.adresse} — {c.nom}</option>)}
              </select>
            </Ligne>
          )}
          {a && pa && (
            <Ligne label={T.parametres.port} aide={T.parametres.portAide + ' ' + T.parametres.portActuel(pa.portActuel)}>
              <input type="number" min={1024} max={65535} className="champ !w-32" defaultValue={pa.port}
                onBlur={(e) => { const v = Math.round(+e.target.value); if (v >= 1024 && v <= 65535 && v !== pa.port) majAppli({ port: v }); }} />
            </Ligne>
          )}
          {a && (
            <Ligne label={T.parametres.pareFeu} aide={T.parametres.pareFeuAide}>
              <button className="btn btn-gris !py-2" onClick={async () => notifier((await a.pareFeu()) ? T.parametres.pareFeuOk : T.parametres.pareFeuKo, 'ok')}><Icone nom="bouclier" /> {T.parametres.pareFeu.split(' ')[0]}</button>
            </Ligne>
          )}
          {a && tunnel && (
            <Ligne label={T.parametres.tunnel} aide={T.parametres.tunnelAide}>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <Interrupteur valeur={tunnel.statut === 'actif' || tunnel.statut === 'demarrage' || tunnel.statut === 'telechargement'}
                    onChange={(v) => a.tunnel.activer(v).then(setTunnel)} />
                  <span className={'font-bold ' + (tunnel.statut === 'erreur' ? 'text-[#e21b3c]' : tunnel.statut === 'actif' ? 'text-[#26890c]' : 'text-gray-500')}>
                    {T.parametres.tunnelEtat[tunnel.statut]}{tunnel.statut === 'telechargement' && tunnel.progression != null ? ` ${Math.round(tunnel.progression * 100)} %` : ''}
                  </span>
                </div>
                {tunnel.url && <span className="select-all break-all font-bold text-k-violet">{tunnel.url}</span>}
                {tunnel.erreur && <span className="text-sm font-bold text-[#e21b3c]">{T.parametres.tunnelErreurs[tunnel.erreur] || tunnel.erreur}</span>}
              </div>
            </Ligne>
          )}
          {a && pa && (
            <Ligne label={T.parametres.tunnelFixe} aide={T.parametres.tunnelFixeAide}>
              <div className="flex flex-col gap-2">
                <input className="champ" placeholder="https://kapout.mondomaine.fr" value={adresseFixe} onChange={(e) => setAdresseFixe(e.target.value)} />
                <input className="champ" type="password" autoComplete="off" placeholder={pa.aJetonTunnel ? T.parametres.tunnelJetonEnregistre : T.parametres.tunnelJeton} value={jetonFixe} onChange={(e) => setJetonFixe(e.target.value)} />
                <div className="flex gap-2">
                  <button className="btn btn-violet !py-2" onClick={async () => {
                    const p: Partial<ParamsAppli> = { tunnelAdresse: adresseFixe.trim() };
                    if (jetonFixe.trim()) p.tunnelJeton = jetonFixe.trim();
                    await a.params.set(p); setJetonFixe('');
                    a.params.get().then((x) => { setPa(x); setAdresseFixe(x.tunnelAdresse); });
                    notifier(T.parametres.tunnelFixeOk, 'ok');
                  }}>{T.commun.enregistrer}</button>
                  {(pa.aJetonTunnel || pa.tunnelAdresse) && <button className="btn btn-gris !py-2" onClick={async () => {
                    await a.params.set({ tunnelAdresse: '', tunnelJeton: '' }); setAdresseFixe(''); setJetonFixe(''); a.params.get().then(setPa);
                  }}>{T.parametres.tunnelOublier}</button>}
                </div>
                <span className="text-sm font-bold text-gray-500">{pa.aJetonTunnel && pa.tunnelAdresse ? T.parametres.tunnelModeFixe : T.parametres.tunnelModeTemporaire}</span>
              </div>
            </Ligne>
          )}
        </Section>

        {a && pa && (
          <Section titre={T.parametres.donnees}>
            <Ligne label={T.parametres.dossier} aide={T.parametres.donneesAide}>
              <div className="mb-2 break-all rounded-lg bg-gray-50 p-2 font-mono text-sm">{pa.dossier}</div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-gris !py-2 text-sm" onClick={() => a.donnees.ouvrir()}><Icone nom="dossier" /> {T.parametres.ouvrirDossier}</button>
                <button className="btn btn-gris !py-2 text-sm" onClick={async () => { const d = await a.donnees.choisir(); if (d) { setPa({ ...pa, dossier: d, dossierPerso: true }); notifier(T.commun.enregistre); } }}>{T.parametres.choisirDossier}</button>
                {pa.dossierPerso && <button className="btn btn-gris !py-2 text-sm" onClick={async () => { const d = await a.donnees.defaut(); setPa({ ...pa, dossier: d, dossierPerso: false }); notifier(T.commun.enregistre); }}>{T.parametres.dossierDefaut}</button>}
              </div>
            </Ligne>
          </Section>
        )}

        {ps && (
          <Section titre={T.parametres.pseudos}>
            <Case label={T.parametres.filtre} valeur={ps.filtrePseudos} onChange={(v) => majServeur({ filtrePseudos: v })} />
            {ps.filtrePseudos && (
              <Ligne label={T.parametres.motsAjoutes}>
                <textarea className="champ min-h-24 font-mono text-sm" value={mots} onChange={(e) => setMots(e.target.value)}
                  onBlur={() => majServeur({ motsInterdits: mots.split(/\r?\n/).map((m) => m.trim()).filter(Boolean).slice(0, 500) })} />
              </Ligne>
            )}
          </Section>
        )}

        {ps && (
          <Section titre={T.parametres.ia}>
            <Ligne label={T.parametres.cle} aide={T.parametres.cleAide}>
              <div className="flex gap-2">
                <input className="champ font-mono" type="password" autoComplete="off" value={cle} placeholder="AIza…" onChange={(e) => setCle(e.target.value.trim())}
                  onFocus={() => { if (cle.startsWith('••••')) setCle(''); }} />
                <button className="btn btn-violet !py-2" disabled={cle.startsWith('••••')} onClick={async () => { await majServeur({ geminiCle: cle }); charger(); }}>{T.commun.enregistrer}</button>
              </div>
              <a className="btn btn-lien mt-1 text-sm" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer"><Icone nom="cle" /> {T.parametres.obtenirCle} <Icone nom="externe" taille="0.9em" /></a>
            </Ligne>
            <Ligne label={T.parametres.modele}>
              <input className="champ !w-64 font-mono" defaultValue={ps.geminiModele} placeholder="gemini-flash-latest"
                onBlur={(e) => { if (e.target.value.trim() !== ps.geminiModele) majServeur({ geminiModele: e.target.value.trim() }); }} />
            </Ligne>
          </Section>
        )}

        {ps && (
          <Section titre={T.parametres.son}>
            <Ligne label={T.parametres.volume}>
              <input type="range" min={0} max={1} step={0.05} className="curseur-k clair w-64" value={ps.volume}
                onChange={(e) => { const v = +e.target.value; setPs({ ...ps, volume: v }); reglerVolume(v); clearTimeout(minuteur.current); minuteur.current = setTimeout(() => { majServeur({ volume: v }, false); revelation(); }, 300); }} />
            </Ligne>
            <Case label={T.parametres.sonsBoutons} valeur={sonsBoutons} onChange={(v) => { activerSonsBoutons(v); setSonsBoutons(v); }} />
          </Section>
        )}

        <Section titre={T.parametres.apropos}>
          <p className="font-bold">KApOut — {T.appli.slogan}</p>
          {pa && <p className="text-sm font-bold text-gray-500">{T.parametres.version(pa.version)}</p>}
          {a && <button className="btn btn-gris mt-3 !py-2 text-sm" onClick={() => a.redemarrer()}>↻ {T.parametres.redemarrer}</button>}
        </Section>
      </div>
    </div>
  );
}

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return <section className="carte p-5"><h2 className="mb-4 text-lg font-black text-k-violet">{titre}</h2><div className="flex flex-col gap-4">{children}</div></section>;
}
function Ligne({ label, aide, children }: { label: string; aide?: string; children: React.ReactNode }) {
  return <div><div className="mb-1 font-black">{label}</div>{children}{aide && <p className="mt-1 text-xs font-bold text-gray-400">{aide}</p>}</div>;
}
function Interrupteur({ valeur, onChange }: { valeur: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={valeur} onClick={() => onChange(!valeur)} className={'relative h-7 w-12 shrink-0 rounded-full transition-colors ' + (valeur ? 'bg-[#26890c]' : 'bg-gray-300')}>
      <span className={'absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ' + (valeur ? 'left-6' : 'left-1')} />
    </button>
  );
}
function Case({ label, valeur, onChange }: { label: string; valeur: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-center justify-between gap-4 font-bold">{label}<Interrupteur valeur={valeur} onChange={onChange} /></label>;
}
