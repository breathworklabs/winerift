import { tr } from './i18n';
export type ScriptProfile = {
  source: 'static-shell-inspection';
  runtime?: 'wine' | 'proton' | 'unknown';
  gameHome?: string;
  firejailName?: string;
  log?: string;
  network: 'none' | 'enabled-or-unspecified';
  blacklistedPaths: string[];
  workingDirectoryHint?: string;
  executableHints: string[];
  executablePathHint?: string;
  confidence: 'partial' | 'limited';
  note: string;
};

export function ScriptProfilePreview({ profile }: { profile: ScriptProfile }) {
  return (
    <section className="script-profile" aria-label={tr('Podgląd profilu skryptu')}>
      <div className="script-profile-heading">
        <h3>{tr('Wykryte ustawienia skryptu')}</h3>
        <span>{profile.confidence === 'partial' ? tr('Częściowy odczyt') : tr('Ograniczony odczyt')}</span>
      </div>
      <p>{tr(profile.note)}</p>
      <dl>
        <dt>{tr('Katalog gry')}</dt>
        <dd>{profile.gameHome || tr('Nie wykryto literalnej ścieżki')}</dd>
        <dt>{tr('Nazwa Firejail')}</dt>
        <dd>{profile.firejailName || tr('Nie wykryto')}</dd>
        <dt>{tr('Dostęp do sieci')}</dt>
        <dd>{profile.network === 'none' ? tr('Wyłączony (--net=none)') : tr('Włączony lub nieokreślony')}</dd>
        <dt>{tr('Katalog roboczy')}</dt>
        <dd>{profile.workingDirectoryHint || tr('Dynamiczny lub nieokreślony')}</dd>
        <dt>{tr('Plik wykonywalny')}</dt>
        <dd>{profile.executableHints.length ? profile.executableHints.join(', ') : tr('Nie wykryto')}</dd>
        <dt>Log</dt>
        <dd>{profile.log || tr('Nie wykryto literalnej ścieżki')}</dd>
        <dt>{tr('Zablokowane ścieżki')}</dt>
        <dd>{profile.blacklistedPaths.length ? profile.blacklistedPaths.join(', ') : tr('Nie wykryto')}</dd>
      </dl>
    </section>
  );
}
