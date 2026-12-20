import { tr } from '../i18n';
import { useEffect, useState } from 'react';
import {
  inspectReShadeBadge,
  type ReShadeBadgeResult,
  type ReShadeBadgeState,
  type ReShadeStatusBadgeProps,
} from './reshade-status';
import './reshade-status-badge.css';

const labels: Record<ReShadeBadgeState, string> = {
  checking: 'Sprawdzam ReShade…',
  detected: 'Pliki ReShade wykryte',
  absent: 'ReShade nie wykryty',
  unknown: 'ReShade: nieustalony',
};

export function ReShadeStatusBadge(props: ReShadeStatusBadgeProps) {
  const [result, setResult] = useState<ReShadeBadgeResult | null>(null);
  useEffect(() => {
    let active = true;
    setResult(null);
    void inspectReShadeBadge(props).then((value) => {
      if (active) setResult(value);
    });
    return () => {
      active = false;
    };
  }, [props.gameId, props.executable, props.hasLaunchScript, props.inspect, props.getScriptProfile]);

  const state: ReShadeBadgeState = result?.state ?? 'checking';
  const title =
    state === 'detected'
      ? tr('Pliki ReShade zostały wykryte przy pliku EXE. To nie potwierdza, że efekty ładują się w grze.')
      : state === 'absent'
        ? tr('Nie znaleziono plików ReShade przy sprawdzonym pliku EXE.')
        : state === 'unknown'
          ? tr('Nie udało się wiarygodnie ustalić plików ReShade. Wskaż plik EXE w ustawieniach gry.')
          : tr('Sprawdzanie plików ReShade przy pliku EXE.');

  return (
    <span
      className={`reshade-status-badge is-${state}`}
      title={tr(title)}
      aria-live="polite"
      aria-label={tr(title)}
    >
      <span className="reshade-status-indicator" aria-hidden="true">
        {state === 'detected' ? '✓' : state === 'absent' ? '–' : state === 'checking' ? '…' : '?'}
      </span>
      <span className="reshade-status-copy">
        <span className="reshade-status-label">{tr(labels[state])}</span>
        {result?.inferredPath && <small>{tr('Ścieżka ze skryptu')}</small>}
      </span>
    </span>
  );
}
