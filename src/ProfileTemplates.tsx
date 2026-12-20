import { tr, localizeError } from './i18n';
import { useState } from 'react';
import { ProfileRequirements, type InspectDependencies } from './ProfileRequirements';
import {
  dependencyNames,
  applyLaunchProfile,
  suggestedProfiles,
  restoreLaunchSettings,
  createLaunchProfile,
  type GameWithLaunchSettings,
  type LaunchProfile,
  saveProfileToList,
} from './profileTemplates';

type Props = {
  game: GameWithLaunchSettings;
  runtime?: 'wine' | 'proton' | 'unknown';
  profiles: LaunchProfile[];
  inspect: InspectDependencies;
  install?: (id: string, key: string) => Promise<boolean>;
  onInstalled: () => void;
  onSaveProfiles: (profiles: LaunchProfile[]) => Promise<void> | void;
  onApply: (game: GameWithLaunchSettings) => void;
};

export function ProfileTemplates({
  game,
  runtime,
  profiles,
  inspect,
  install,
  onInstalled,
  onSaveProfiles,
  onApply,
}: Props) {
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState('');
  const [tested, setTested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const profile = createLaunchProfile(name, game);
      if (tested) profile.testedOnSource = true;
      await onSaveProfiles(saveProfileToList(profiles, profile));
      setTested(false);
      setName('');
      setNotice(
        document.documentElement.lang === 'en'
          ? `Profile “${profile.name}” saved.`
          : `Zapisano profil „${profile.name}”.`
      );
    } catch (reason) {
      setError(localizeError(reason));
    } finally {
      setBusy(false);
    }
  }

  if (game.launchScript) {
    const label =
      runtime === 'proton' ? 'Proton' : runtime === 'wine' ? 'Wine' : tr('Środowisko nieustalone');
    return (
      <section className="profile-templates" aria-label={tr('Profil uruchamiania gry')}>
        <h3>
          {tr('Profil uruchamiania ·')} {label}
        </h3>
        <p>
          {tr(
            'Ta gra korzysta z własnego skryptu, który określa środowisko i ustawienia Firejail. Profile aplikacji nie zmieniają sposobu jej uruchamiania.'
          )}
        </p>
      </section>
    );
  }

  const kind = game.runtimeKind ?? 'wine';
  const choices = [
    ...suggestedProfiles(kind),
    ...profiles.filter((item) => (item.settings.runtimeKind ?? 'wine') === kind),
  ];
  function stage(next: GameWithLaunchSettings) {
    onApply(next);
    setNotice(tr('Sprawdź zmiany w formularzu i kliknij „Zapisz zmiany”, aby je zachować.'));
  }
  return (
    <section className="profile-templates" aria-label={tr('Profile uruchamiania Wine i Firejail')}>
      <h3>
        {tr('Profile i zależności')} · {kind === 'proton' ? 'Proton' : 'Wine'}
      </h3>
      <p>
        {tr('Profil zachowuje EXE, katalog gry i jej prefix. Propozycje wymagają sprawdzenia na tej grze.')}
      </p>
      {game.profileBackup && (
        <button className="restore-profile" type="button" onClick={() => stage(restoreLaunchSettings(game))}>
          {tr('Przywróć poprzednie ustawienia uruchamiania')}
        </button>
      )}
      <div className="profile-list">
        {choices.map((profile) => {
          const next = applyLaunchProfile(game, profile);
          const runtimePath = kind === 'proton' ? next.protonPath : next.wineBinary;
          return (
            <details key={profile.id} className="profile-choice">
              <summary>
                {profile.name} ·{' '}
                {profile.testedOnSource
                  ? tr('Sprawdzono w grze') + ' ' + profile.sourceGameName
                  : profile.sourceGameName
                    ? tr('Własny profil')
                    : tr('Propozycja')}
              </summary>
              <p>{runtimePath || tr('Środowisko nieustalone')}</p>
              <p>
                Firejail · {next.firejail?.enabled ? tr('włączony') : tr('wyłączony')} ·{' '}
                {next.firejail?.enabled && next.firejail.network === false
                  ? tr('Sieć wyłączona.')
                  : tr('Sieć włączona.')}
              </p>
              {next.args?.length ? <code>{JSON.stringify(next.args)}</code> : null}
              <p>
                {tr('Zależności')} ·{' '}
                {next.dependencies?.length
                  ? next.dependencies.map((key) => dependencyNames[key]).join(', ')
                  : '—'}
              </p>
              <button className="apply-profile" type="button" onClick={() => stage(next)}>
                {tr('Zastosuj')}
              </button>
            </details>
          );
        })}
      </div>
      <ProfileRequirements
        revision={revision}
        id={game.id}
        selected={game.dependencies ?? []}
        inspect={inspect}
        onChange={(dependencies) => onApply({ ...game, dependencies })}
      />
      {install && kind === 'wine' && game.firejail?.enabled && (
        <DependencyInstaller
          install={(key) => install(game.id, key)}
          onInstalled={() => {
            setRevision((n) => n + 1);
            onInstalled();
          }}
        />
      )}
      <label className="check">
        <input type="checkbox" checked={tested} onChange={(event) => setTested(event.target.checked)} />
        {tr('Potwierdzam działanie tych ustawień w tej grze na tym komputerze')}
      </label>
      <div className="profile-save-row">
        <input
          aria-label={tr('Nazwa nowego profilu')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={tr('Nazwa profilu')}
          maxLength={80}
        />
        <button type="button" disabled={busy || !name.trim()} onClick={save}>
          {busy ? tr('Zapisywanie…') : tr('Zapisz ustawienia')}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

function DependencyInstaller({
  install,
  onInstalled,
}: {
  install: (key: string) => Promise<boolean>;
  onInstalled: () => void;
}) {
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit() {
    if (!choice || busy) return;
    setBusy(true);
    setError('');
    setDone(false);
    try {
      if (await install(choice)) {
        setDone(true);
        onInstalled();
      }
    } catch (reason) {
      setError(localizeError(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="profile-choice dependency-installer">
      <summary>{tr('Opcjonalna instalacja przez Winetricks')}</summary>
      <p>
        {tr(
          'Jeśli gra działa, nic nie instaluj. Brak potwierdzenia w historii Winetricks nie oznacza braku biblioteki.'
        )}
      </p>
      <div>
        <select
          aria-label={tr('Składnik do zainstalowania')}
          value={choice}
          disabled={busy}
          onChange={(e) => {
            setChoice(e.target.value);
            setDone(false);
            setError('');
          }}
        >
          <option value="">{tr('Wybierz składnik')}</option>
          <option value="vcrun2022">Visual C++ 2015–2022</option>
          <option value="vcrun2013">Visual C++ 2013</option>
          <option value="d3dx9">DirectX 9 (D3DX9)</option>
        </select>
        <button type="button" disabled={!choice || busy || done} onClick={submit}>
          {busy ? tr('Instalowanie…') : tr('Zainstaluj')}
        </button>
      </div>
      {done && <p role="status">{tr('Winetricks potwierdził instalację. Sprawdź działanie gry.')}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
