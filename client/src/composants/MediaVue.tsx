import type { Media } from '@kapout/shared';
import { urlMedia } from '../lib/api';
import { YouTube } from './YouTube';

/** Affiche le média d'une question (image ou vidéo YouTube) dans un cadre */
export function MediaVue({ media, lecture = true, muet = false, onFin, className = '' }: { media?: Media | null; lecture?: boolean; muet?: boolean; onFin?: () => void; className?: string }) {
  if (!media) return null;
  if (media.type === 'image') {
    return (
      <div className={'flex items-center justify-center ' + className}>
        <img src={urlMedia(media.src)} alt="" className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" draggable={false} />
      </div>
    );
  }
  return <YouTube id={media.id} debut={media.debut} fin={media.fin} lecture={lecture} muet={muet} onFin={onFin} className={'aspect-video max-h-full ' + className} />;
}
