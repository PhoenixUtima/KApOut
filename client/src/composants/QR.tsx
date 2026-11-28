import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QR({ texte, taille = 200, className = '' }: { texte: string; taille?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(texte, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1e0b3d', light: '#ffffff' } })
      .then(setSvg).catch(() => setSvg(''));
  }, [texte]);
  return <div className={'rounded-lg bg-white p-2 ' + className} style={{ width: taille, height: taille }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
