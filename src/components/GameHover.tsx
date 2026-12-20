import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../i18n';
import type { ScriptProfile } from '../ScriptProfilePreview';

type Game = {
  id: string;
  name: string;
  playtimeSeconds?: number;
  runtimeKind?: 'wine' | 'proton';
  executable?: string;
  launchScript?: string;
};
type Props = {
  game: Game;
  children: (overlay: ReactNode) => ReactNode;
  getScriptProfile?: (id: string) => Promise<ScriptProfile>;
  inspect?: (exe: string) => Promise<{ installed: boolean }>;
};
type Details = { runtime: 'wine' | 'proton' | 'unknown'; reshade: 'detected' | 'absent' | 'unknown' };
export function GameHover({ game, children, getScriptProfile, inspect }: Props) {
  const [active, setActive] = useState(false),
    [details, setDetails] = useState<Details | null>(null);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
    },
    []
  );
  async function show() {
    setActive(true);
    const request = ++sequence.current;
    let runtime: Details['runtime'] = game.launchScript
      ? 'unknown'
      : game.executable
        ? game.runtimeKind === 'proton'
          ? 'proton'
          : 'wine'
        : 'unknown';
    let exe = game.executable;
    try {
      if (game.launchScript && getScriptProfile) {
        const profile = await getScriptProfile(game.id);
        runtime = profile.runtime === 'wine' || profile.runtime === 'proton' ? profile.runtime : 'unknown';
        exe = exe || profile.executablePathHint;
      }
    } catch {
      /* Unknown script settings stay unknown. */
    }
    let reshade: Details['reshade'] = 'unknown';
    try {
      if (exe && inspect) {
        const result = await inspect(exe);
        reshade = result.installed ? 'detected' : 'absent';
      }
    } catch {
      /* Missing or inaccessible files are not treated as absent. */
    }
    if (sequence.current === request) setDetails({ runtime, reshade });
  }
  function hide() {
    sequence.current++;
    setActive(false);
  }
  const minutes = Math.floor((game.playtimeSeconds ?? 0) / 60),
    hours = Math.floor(minutes / 60),
    remaining = minutes % 60;
  const overlay = (
    <span className="game-cover-overlay" aria-hidden={!active}>
      <span className="game-cover-overlay-row">
        <span>{tr('Czas gry')}</span>
        <strong>{hours > 0 ? `${hours} ${tr('godz.')} ${remaining} min` : `${minutes} min`}</strong>
      </span>
      <span className="game-cover-overlay-row">
        <span>Runtime</span>
        <strong>
          {details
            ? details.runtime === 'proton'
              ? 'Proton'
              : details.runtime === 'wine'
                ? 'Wine'
                : tr('Nie ustalono')
            : tr('Sprawdzanie…')}
        </strong>
      </span>
      <span className="game-cover-overlay-row">
        <span>ReShade</span>
        <strong>
          {details
            ? details.reshade === 'detected'
              ? tr('Pliki wykryte')
              : details.reshade === 'absent'
                ? tr('Nie wykryto')
                : tr('Nie ustalono')
            : tr('Sprawdzanie…')}
        </strong>
      </span>
    </span>
  );
  return (
    <div
      className={`game-hover-target ${active ? 'is-active' : ''}`}
      onMouseEnter={() => void show()}
      onMouseLeave={hide}
      onFocus={() => void show()}
      onBlur={hide}
    >
      {children(overlay)}
    </div>
  );
}
