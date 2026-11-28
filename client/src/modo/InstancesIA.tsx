// Paramètres → IA : plusieurs clés Gemini (« instances »), chacune avec ses rôles, sa limite par jour et son % d'utilisation.
import { useEffect, useState } from 'react';
import { ROLES_IA, type InstanceIAPublique, type RoleIA } from '@kapout/shared';
import { api } from '../lib/api';
import { T, erreur as texteErreur } from '../i18n';
import { Icone } from '../composants/Icone';

interface Props { notifier: (t: string, type?: 'ok' | 'erreur') => void }

const couleurUsage = (u: number) => (u >= 0.9 ? '#e21b3c' : u >= 0.6 ? '#d89e00' : '#26890c');

export function InstancesIA({ notifier }: Props) {
  const [liste, setListe] = useState<InstanceIAPublique[] | null>(null);
  const [nom, setNom] = useState('');
  const [cle, setCle] = useState('');
  const [occupe, setOccupe] = useState(false);
  const I = T.instancesIA;

  const charger = () => api<InstanceIAPublique[]>('/ia/instances').then(setListe).catch(() => setListe([]));
  useEffect(() => { charger(); const t = setInterval(charger, 15000); return () => clearInterval(t); }, []);

  const appel = async (f: () => Promise<InstanceIAPublique[]>, ok?: string) => {
    setOccupe(true);
    try { setListe(await f()); if (ok) notifier(ok, 'ok'); }
    catch (e: any) { notifier(texteErreur(e?.message), 'erreur'); }
    finally { setOccupe(false); }
  };
  const maj = (id: string, p: Record<string, unknown>) => appel(() => api(`/ia/instances/${id}`, { methode: 'PUT', corps: p }));
  const ajouter = () => appel(async () => {
    const r = await api<InstanceIAPublique[]>('/ia/instances', { methode: 'POST', corps: { nom: nom.trim(), cle: cle.trim() } });
    setNom(''); setCle('');
    return r;
  }, I.ajoutee);

  return (
    <div className="flex flex-col gap-3">
      {liste?.length === 0 && <p className="bg-[#fff4d1] px-3 py-2 text-sm font-bold text-[#7a5a00]">{I.aucune}</p>}
      {liste?.map((i) => (
        <div key={i.id} className={'border-2 p-3 ' + (i.actif ? 'border-gray-200' : 'border-dashed border-gray-200 opacity-60')}>
          <div className="flex flex-wrap items-center gap-2">
            <input className="champ !w-40 !py-1.5 font-black" defaultValue={i.nom} maxLength={40}
              onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== i.nom) maj(i.id, { nom: e.target.value.trim() }); }} />
            <span className="font-mono text-sm text-gray-500">{i.fin}</span>
            {i.erreur === 'cleInvalide' && <span className="bg-[#ffe0e5] px-2 py-0.5 text-xs font-black text-[#b0102a]">{I.cleRefusee}</span>}
            {i.sature && <span className="bg-[#fff4d1] px-2 py-0.5 text-xs font-black text-[#7a5a00]">{I.sature}</span>}
            <span className="flex-1" />
            <label className="flex items-center gap-1.5 text-sm font-bold">
              <input type="checkbox" checked={i.actif} onChange={(e) => maj(i.id, { actif: e.target.checked })} /> {I.active}
            </label>
            <button className="btn btn-gris !px-2 !py-1 text-xs" title={I.remettre} onClick={() => maj(i.id, { remettre: true })}><Icone nom="rejouer" /></button>
            <button className="btn btn-gris !px-2 !py-1 text-xs" title={T.commun.supprimer} onClick={() => appel(() => api(`/ia/instances/${i.id}`, { methode: 'DELETE' }))}><Icone nom="corbeille" /></button>
          </div>
          {/* utilisation du jour */}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-3 flex-1 bg-gray-100">
              <div className="h-full transition-all" style={{ width: `${Math.round(i.usage * 100)}%`, background: couleurUsage(i.usage) }} />
            </div>
            <span className="w-56 whitespace-nowrap text-right text-sm font-black" style={{ color: couleurUsage(i.usage) }}>{I.usage(Math.round(i.usage * 100), i.details[0]?.appels || 0, i.limiteEffective)}</span>
          </div>
          {/* détail par modèle : Google compte le quota de chaque modèle à part */}
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs font-bold text-gray-500">
            {i.details.map((d) => (
              <span key={d.modele} className={d.sature ? 'text-[#b0102a]' : ''}>
                <span className="font-mono">{d.modele}</span> {I.parModele(d.appels, d.limite)}{d.sature ? ` · ${I.sature}` : ''}
              </span>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-black text-gray-500">{I.roles}</span>
            {ROLES_IA.map((r: RoleIA) => {
              const a = i.roles.includes(r);
              return (
                <button key={r} disabled={occupe} title={I.rolesAide[r]}
                  onClick={() => maj(i.id, { roles: a ? i.roles.filter((x) => x !== r) : [...i.roles, r] })}
                  className={'border-2 px-2 py-0.5 text-xs font-black ' + (a ? 'border-k-violet bg-k-violet text-white' : 'border-gray-200 text-gray-400')}>
                  {I.role[r]}
                </button>
              );
            })}
            <span className="flex-1" />
            <label className="flex items-center gap-1 text-xs font-black text-gray-500">{I.limite}
              <input type="number" min={0} className="champ !w-24 !px-2 !py-1 text-sm" defaultValue={i.limite || ''} title={I.limiteAide(i.limiteGoogle)}
                placeholder={I.limiteAuto(i.limiteGoogle)}
                onBlur={(e) => { const t = e.target.value.trim(); const v = t ? Math.round(+t) : 0; if (Number.isFinite(v) && v >= 0 && v !== i.limite) maj(i.id, { limite: v }); }} />
            </label>
            <label className="flex items-center gap-1 text-xs font-black text-gray-500">{I.modele}
              <input className="champ !w-40 !px-2 !py-1 font-mono text-xs" defaultValue={i.modele} placeholder={I.modeleDefaut}
                onBlur={(e) => { if (e.target.value.trim() !== i.modele) maj(i.id, { modele: e.target.value.trim() }); }} />
            </label>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <input className="champ !w-36" maxLength={40} placeholder={I.nomPlaceholder(((liste?.length) || 0) + 1)} value={nom} onChange={(e) => setNom(e.target.value)} />
        <input className="champ min-w-48 flex-1 font-mono" type="password" autoComplete="off" placeholder={I.clePlaceholder} value={cle} onChange={(e) => setCle(e.target.value.trim())} />
        <button className="btn btn-violet !py-2" disabled={occupe || cle.length < 20} onClick={ajouter}><Icone nom="plus" /> {I.ajouter}</button>
      </div>
      <p className="text-xs font-bold text-gray-400">{I.aide}</p>
    </div>
  );
}
