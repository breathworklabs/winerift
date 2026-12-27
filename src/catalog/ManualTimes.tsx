import { useRef, useState } from 'react';
import { tr, localizeError } from '../i18n';
import type { HltbMatch } from '../HowLongToBeat';
import { manualHours } from './completion';

export function ManualTimes({
  title,
  match,
  choose,
}: {
  title: string;
  match?: HltbMatch;
  choose: (value: HltbMatch) => Promise<void>;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const fields = [
    ['mainStoryHours', tr('Fabuła')],
    ['mainExtraHours', tr('Fabuła i dodatki')],
    ['completionistHours', tr('Ukończenie 100%')],
  ] as const;
  async function save(form: HTMLFormElement) {
    const data = new FormData(form);
    const item: HltbMatch = { id: 'manual', name: title, checkedAt: new Date().toISOString() };
    for (const [field] of fields) {
      const n = manualHours(String(data.get(field) ?? ''));
      if (Number.isNaN(n)) return setError(tr('Podaj liczbę godzin, np. 12,5.'));
      if (n !== undefined) item[field] = n;
    }
    if (!fields.some(([key]) => item[key])) return setError(tr('Wpisz przynajmniej jeden czas.'));
    try {
      await choose(item);
      setError('');
      setSaved(true);
      if (panel.current) panel.current.open = false;
    } catch (e) {
      setError(localizeError(e));
    }
  }
  return (
    <>
      <details
        className="manual-times"
        ref={panel}
        onToggle={(e) => {
          if (e.currentTarget.open) setSaved(false);
        }}
      >
        <summary>{match?.id === 'manual' ? tr('Edytuj czasy') : tr('Wpisz czasy ręcznie')}</summary>
        <form
          key={match?.id}
          onSubmit={(e) => {
            e.preventDefault();
            void save(e.currentTarget);
          }}
        >
          <p>{tr('Podaj godziny. Nieznane wartości zostaw puste.')}</p>
          <div className="hltb-times">
            {fields.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={10}
                  defaultValue={match?.[key] ?? ''}
                  placeholder={tr('np. 12,5')}
                />
              </label>
            ))}
          </div>
          {error && (
            <p className="updates-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="updates-button">
            {tr('Zapisz')}
          </button>
        </form>
      </details>
      {saved && match?.id === 'manual' && (
        <p role="status" className="updates-success">
          {tr('Zapisano czasy ukończenia.')}
        </p>
      )}
    </>
  );
}
