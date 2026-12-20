import { useEffect, useState } from 'react';
import { dependencyNames, type Dependency, type DependencyReport } from './profileTemplates';
import { localizeError, tr } from './i18n';
export type InspectDependencies = (id: string) => Promise<DependencyReport>;

export function ProfileRequirements({
  id,
  inspect,
  selected,
  onChange,
  revision = 0,
}: {
  id: string;
  inspect: InspectDependencies;
  selected: Dependency[];
  onChange?: (next: Dependency[]) => void;
  revision?: number;
}) {
  const [status, setStatus] = useState<DependencyReport>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setStatus(undefined);
    setError('');
    inspect(id)
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch((reason) => {
        if (active) setError(localizeError(reason));
      });
    return () => {
      active = false;
    };
  }, [id, inspect, revision]);
  const labels = {
    present: tr('Wykryto'),
    missing: tr('Brak'),
    unknown: tr('Nie potwierdzono'),
    managed: tr('Zarządzany'),
  };
  return (
    <div className="profile-requirements">
      {onChange && <p>{tr('Zaznacz składniki do sprawdzania. Zapis profilu nie instaluje pakietów.')}</p>}
      <div>
        {(Object.keys(dependencyNames) as Dependency[])
          .filter((key) => onChange || selected.includes(key))
          .map((key) => (
            <label key={key} data-state={status?.[key]}>
              {onChange && (
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked ? [...selected, key] : selected.filter((item) => item !== key)
                    )
                  }
                />
              )}
              {dependencyNames[key]} <small>{status ? labels[status[key]] : '…'}</small>
            </label>
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
