import type { ComponentProps } from 'react';
import { LoaderCircle } from 'lucide-react';
import { tr } from './i18n';

export function PlayIcon({ size = 21 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 4.1 Q6 2.6 7.4 3.4 L21 11.2 Q22.3 12 21 12.8 L7.4 20.6 Q6 21.4 6 19.9 Z" />
    </svg>
  );
}

export function PlayButton({
  starting,
  children,
  ...props
}: ComponentProps<'button'> & { starting?: boolean }) {
  return (
    <button {...props} type="button" className="play primary action-play" aria-busy={!!starting}>
      {starting ? <LoaderCircle size={20} aria-hidden="true" /> : <PlayIcon />}
      {starting ? tr('Uruchamianie…') : tr('Graj')}
      {children}
    </button>
  );
}
