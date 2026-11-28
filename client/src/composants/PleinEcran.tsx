import { useEffect, useState } from 'react';
import { appli, basculerPleinEcran } from '../lib/appli';
import { T } from '../i18n';

export function usePleinEcran() {
  const [pe, setPe] = useState(false);
  useEffect(() => {
    const a = appli();
    if (a) { a.estPleinEcran().then(setPe); a.surPleinEcran(setPe); return; }
    const f = () => setPe(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  return pe;
}

export function BoutonPleinEcran({ className = '' }: { className?: string }) {
  const pe = usePleinEcran();
  return (
    <button className={'btn btn-noir !p-2 ' + className} title={pe ? T.commun.quitterPleinEcran : T.commun.pleinEcran} onClick={() => basculerPleinEcran()}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
        {pe ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
      </svg>
    </button>
  );
}
