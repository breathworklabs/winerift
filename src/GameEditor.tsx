import type { Dispatch, SetStateAction } from 'react';
import type { API, Game } from './desktop';
import type { ScriptProfile } from './ScriptProfilePreview';
import type { LaunchProfile } from './profileTemplates';
import type { Preferences } from './Integrations';
import { Save } from 'lucide-react';
import { SteamSearch, type SteamMatch } from './SteamSearch';
import { ProfileTemplates } from './ProfileTemplates';
import { FirejailHelp } from './FirejailHelp';
import { tr, localizeError } from './i18n';
type EditorProps = {
  selected: Game;
  current: Game | null;
  setSelected: Dispatch<SetStateAction<Game | null>>;
  api: API | undefined;
  profile: ScriptProfile | null;
  dirty: boolean;
  saving: boolean;
  save: () => Promise<void>;
  runtimeError: string;
  runtimes: Array<{ kind: 'wine' | 'proton'; label: string; path: string }>;
  setCheckRevision: Dispatch<SetStateAction<number>>;
  profiles: LaunchProfile[];
  setProfiles: (values: LaunchProfile[]) => void;
  prefs: Preferences;
  chooseSteam: (steam: SteamMatch) => Promise<void>;
  steamMessage: string;
  setError: (value: string) => void;
  profileError: boolean;
};
export function GameEditor({
  selected,
  current,
  setSelected,
  api,
  profile,
  dirty,
  saving,
  save,
  runtimeError,
  runtimes,
  setCheckRevision,
  profiles,
  setProfiles,
  prefs,
  chooseSteam,
  steamMessage,
  setError,
  profileError,
}: EditorProps) {
  return (
    <div className="edit-view">
      <div className="eyebrow">{tr('USTAWIENIA')}</div>
      <h1>{tr('Konfiguracja gry')}</h1>
      <div className="edit-card">
        <div className="field-grid">
          {(['name', 'executable', 'launchScript', 'workingDir', 'installDir'] as const).map((field, i) => (
            <label key={field}>
              {
                [
                  tr('Nazwa'),
                  tr('Plik EXE'),
                  tr('Skrypt uruchamiania'),
                  tr('Katalog roboczy'),
                  tr('Katalog instalacji'),
                ][i]
              }
              <input
                value={selected[field] ?? ''}
                onChange={(e) => setSelected({ ...selected, [field]: e.target.value })}
              />
              {field === 'executable' && (
                <button
                  type="button"
                  className="time-edit"
                  onClick={async () => {
                    try {
                      const file = await api?.chooseExecutable();
                      if (file)
                        setSelected((current) => (current ? { ...current, executable: file } : current));
                    } catch (e) {
                      setError(localizeError(e));
                    }
                  }}
                >
                  {tr('Wybierz plik EXE…')}
                </button>
              )}
            </label>
          ))}
        </div>
        <div className="firejail-toggle">
          <label className="check">
            <input
              type="checkbox"
              checked={!!selected.firejail?.enabled}
              onChange={(e) =>
                setSelected({ ...selected, firejail: { ...selected.firejail, enabled: e.target.checked } })
              }
            />
            {tr('Włącz Firejail')}
          </label>
          <FirejailHelp />
        </div>
        {selected.firejail?.enabled && (
          <div className="field-grid">
            <label>
              {tr('Katalog prywatny')}
              <input
                value={selected.firejail.privateDir ?? ''}
                onChange={(e) =>
                  setSelected({
                    ...selected,
                    firejail: { ...selected.firejail!, privateDir: e.target.value },
                  })
                }
              />
            </label>
          </div>
        )}
        {selected.firejail?.enabled && (
          <label className="check network-setting">
            <input
              type="checkbox"
              checked={selected.firejail.network !== false}
              onChange={(e) =>
                setSelected({ ...selected, firejail: { ...selected.firejail!, network: e.target.checked } })
              }
            />
            <span>
              {tr('Dostęp do sieci')}
              <small>{tr('Włącz, jeśli gra potrzebuje połączenia z internetem.')}</small>
            </span>
          </label>
        )}
        <label className="check network-setting fps-setting">
          <input
            type="checkbox"
            checked={selected.showFps === true}
            onChange={(event) => setSelected({ ...selected, showFps: event.target.checked })}
          />
          <span>
            {tr('Pokaż FPS')}
            <small>
              {selected.launchScript
                ? tr('MangoHud dla Vulkan. Skrypt gry może nadpisać to ustawienie.')
                : tr('MangoHud wyświetli licznik w lewym górnym rogu przy następnym uruchomieniu.')}
            </small>
          </span>
        </label>
        <div className="wizard-runtimes">
          <h3>{tr('Środowisko uruchamiania')}</h3>
          {selected.launchScript ? (
            <>
              <p>{tr('Środowisko jest ustawione w skrypcie uruchamiania.')}</p>
              <p>
                <strong>
                  {profile?.runtime === 'proton'
                    ? 'Proton'
                    : profile?.runtime === 'wine'
                      ? 'Wine'
                      : tr('Nie udało się ustalić środowiska')}
                </strong>
              </p>
              <p>{tr('Aby zmienić środowisko tej gry, zmień jej skrypt uruchamiania.')}</p>
            </>
          ) : (
            <>
              <p>{tr('Wybierz wykryte środowisko używane do uruchomienia gry.')}</p>
              {runtimeError && <p className="error">{runtimeError}</p>}
              <label>
                {selected.runtimeKind === 'proton' ? 'Proton' : 'Wine'}
                <select
                  value={
                    selected.runtimeKind === 'proton'
                      ? (selected.protonPath ?? '')
                      : (selected.wineBinary ?? '')
                  }
                  onChange={(e) =>
                    setSelected(
                      selected.runtimeKind === 'proton'
                        ? { ...selected, protonPath: e.target.value }
                        : { ...selected, wineBinary: e.target.value }
                    )
                  }
                >
                  {!runtimes.some(
                    (item) =>
                      item.kind === (selected.runtimeKind ?? 'wine') &&
                      item.path ===
                        (selected.runtimeKind === 'proton' ? selected.protonPath : selected.wineBinary)
                  ) && (
                    <option
                      value={
                        (selected.runtimeKind === 'proton' ? selected.protonPath : selected.wineBinary) ?? ''
                      }
                    >
                      {(selected.runtimeKind === 'proton' ? selected.protonPath : selected.wineBinary) ||
                        tr('Środowisko nieustalone')}
                    </option>
                  )}
                  {(selected.runtimeKind === 'proton'
                    ? runtimes.filter((item) => item.kind === 'proton')
                    : runtimes.filter((item) => item.kind === 'wine')
                  ).map((item) => (
                    <option key={item.path} value={item.path}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {selected.runtimeKind === 'proton' &&
                selected.protonPath &&
                !runtimes.some((i) => i.path === selected.protonPath) &&
                selected.protonPath.startsWith('/home/') && (
                  <p className="wizard-runtime-note">
                    {tr(
                      'Proton z katalogu domowego nie jest obecnie dostępny, ponieważ Firejail nie udostępnia go bezpiecznie. Wybierz wykryty Proton z /media.'
                    )}
                  </p>
                )}
              <p>
                {selected.runtimeKind === 'proton' ? tr('Compatdata Proton') : tr('Prefix Wine')}
                <br />
                <code>
                  {selected.runtimeKind === 'proton'
                    ? (selected.protonCompatDataPath ?? '')
                    : (selected.winePrefix ?? '')}
                </code>
              </p>
            </>
          )}
        </div>
        <ProfileTemplates
          key={selected.id}
          install={
            current?.wizardManaged &&
            !current.launchScript &&
            current.firejail?.enabled &&
            current.runtimeKind !== 'proton' &&
            current.wineBinary === selected.wineBinary &&
            current.winePrefix === selected.winePrefix &&
            current.firejail.privateDir === selected.firejail?.privateDir
              ? api!.installDependency
              : undefined
          }
          onInstalled={() => setCheckRevision((n) => n + 1)}
          inspect={api!.checkDependencies}
          game={selected}
          runtime={profile?.runtime}
          profiles={profiles}
          onSaveProfiles={(next) => {
            if (profileError)
              throw new Error(tr('Nie można odczytać istniejących profili. Nie zostaną nadpisane.'));
            localStorage.setItem('wine-launch-profiles-v1', JSON.stringify(next));
            setProfiles(next);
          }}
          onApply={(game) => setSelected({ ...selected, ...game })}
        />
        {prefs.metadata ? (
          <SteamSearch
            images={prefs.images}
            key={selected.id}
            initialQuery={selected.name}
            search={(q) => api!.searchSteamGames(q)}
            onChoose={chooseSteam}
          />
        ) : (
          <p>{tr('Wyszukiwanie Steam jest wyłączone w ustawieniach.')}</p>
        )}
        {selected.steam && (
          <p>
            {tr('Wybrano:')} {selected.steam.name}
          </p>
        )}
        {steamMessage && <p role="status">{steamMessage}</p>}
        {dirty && (
          <div className="edit-savebar">
            <span role="status">
              {!selected.name.trim() ? tr('Wpisz nazwę gry') : tr('Niezapisane zmiany')}
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setSelected(current);
                setError('');
              }}
            >
              {tr('Cofnij zmiany')}
            </button>
            <button
              type="button"
              className="primary save"
              aria-keyshortcuts="Control+S"
              disabled={saving || !selected.name.trim()}
              onClick={save}
            >
              <Save size={16} />
              {saving ? tr('Zapisywanie…') : tr('Zapisz zmiany')}
              <kbd>Ctrl+S</kbd>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
