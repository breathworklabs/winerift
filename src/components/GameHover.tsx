import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { tr } from '../i18n';
import type { Game } from '../desktop';
import type { Fact } from '../catalog/types';

// The keyboard and the pointer share one preview per grid. Updating only the
// two affected tiles keeps pointer movement from re-rendering the whole list.
export type PreviewOwner = RefObject<((active: boolean) => void) | null>;
export function PreviewTarget({
  owner,
  children,
}: {
  owner: PreviewOwner;
  children: (active: boolean) => ReactNode;
}) {
  const [active, setActive] = useState(false);
  function activate() {
    if (owner.current === setActive) return;
    owner.current?.(false);
    owner.current = setActive;
    setActive(true);
  }
  function release() {
    if (owner.current !== setActive) return;
    owner.current = null;
    setActive(false);
  }
  useEffect(
    () => () => {
      if (owner.current === setActive) owner.current = null;
    },
    [owner]
  );
  return (
    <div
      className={'game-hover-target' + (active ? ' is-active' : '')}
      onPointerMove={activate}
      onPointerLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) release();
      }}
      onFocus={activate}
      onKeyDown={activate}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) release();
      }}
    >
      {children(active)}
    </div>
  );
}

type Props = {
  game: Game;
  active: boolean;
  inspect: (game: Game) => Promise<Fact>;
};
export function GameHover({ game, active, inspect }: Props) {
  const [details, setDetails] = useState<Fact | null>(null);
  useEffect(() => {
    if (!active) return;
    let current = true;
    setDetails(null);
    void inspect(game).then((fact) => {
      if (current) setDetails(fact);
    });
    return () => {
      current = false;
    };
  }, [game, active, inspect]);
  const runtime = game.launchScript
    ? details?.runtime
    : game.executable
      ? game.runtimeKind || 'wine'
      : undefined;
  const minutes = Math.floor((game.playtimeSeconds ?? 0) / 60),
    hours = Math.floor(minutes / 60),
    remaining = minutes % 60;
  return (
    <span className="game-cover-overlay" aria-hidden={!active}>
      <span className="game-cover-overlay-row">
        <span>{tr('Czas gry')}</span>
        <strong>{hours > 0 ? `${hours} ${tr('godz.')} ${remaining} min` : `${minutes} min`}</strong>
      </span>
      <span className="game-cover-overlay-row">
        <span>Runtime</span>
        <strong>
          {details
            ? runtime === 'proton'
              ? 'Proton'
              : runtime === 'wine'
                ? 'Wine'
                : tr('Nie ustalono')
            : tr('Sprawdzanie…')}
        </strong>
      </span>
      <span className="game-cover-overlay-row">
        <span>ReShade</span>
        <strong>
          {details
            ? details.reshade === true
              ? tr('Pliki wykryte')
              : details.reshade === false
                ? tr('Nie wykryto')
                : tr('Nie ustalono')
            : tr('Sprawdzanie…')}
        </strong>
      </span>
    </span>
  );
}
