import { tr, localizeError } from '../i18n';
import { useState } from 'react';

export type ReshadeInstallProps = {
  gameExe: string;
  installed?:boolean;
  onChanged?: () => void;
  /** Select the 64-bit ReShade DLL (official setup extraction or user-selected local DLL). */
  chooseDll: () => Promise<string | null>;
  /** Select a directory containing Shaders/ and Textures/. */
  chooseShaderDirectory: () => Promise<string | null>;
  inspect: (exe: string) => Promise<{ installed: boolean; presetPath: string | null; backupPath: string | null; shadersPath: string | null }>;
  remove: (exe: string, confirmed: boolean) => Promise<void>;
  install: (exe: string, dll: string, shaders: string, confirmConfigPreservation: boolean) => Promise<void>;
};

/** Install control deliberately requires explicit assets and acknowledges preserved config. */
export function ReshadeInstallPanel({ gameExe, installed, chooseDll, chooseShaderDirectory, inspect, install, remove, onChanged }: ReshadeInstallProps) {
  const [dll, setDll] = useState('');
  const [shaders, setShaders] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function run() {
    setBusy(true); setMessage('');
    try {
      const state = await inspect(gameExe);
      if (state.installed) throw new Error(tr("ReShade jest już wykryty. Użyj jego kopii zapasowej przed ponowną instalacją."));
      const acknowledgement = tr("Instalacja utworzy kopię dxgi.dll, ReShade.ini, ReShadePreset.ini i shaderów. Istniejące ReShade.ini i preset zostaną zachowane bez zmian. Kontynuować?");
      if (!window.confirm(acknowledgement)) return;
      await install(gameExe, dll, shaders, true);
      onChanged?.();
      setMessage(tr("Pliki ReShade zostały zainstalowane. Sprawdź ustawienia dxgi w Wine i uruchom grę, aby potwierdzić działanie."));
    } catch (error) { setMessage(error instanceof Error ? localizeError(error) : tr("Instalacja nie powiodła się.")); }
    finally { setBusy(false); }
  }

  async function uninstall() {
    if (!window.confirm(tr("Usunąć instalację ReShade tej aplikacji i przywrócić kopię plików sprzed instalacji?"))) return;
    setBusy(true);setMessage('');
    try {await remove(gameExe,true);onChanged?.();setMessage(tr("Przywrócono pliki z kopii."));} catch(error) {setMessage(error instanceof Error ? localizeError(error) : tr("Nie udało się usunąć ReShade."))} finally {setBusy(false)}
  }
  return <section className="reshade-panel" aria-label={tr("Instalacja i usuwanie")}>
    {!installed&&<>
    <p>{tr("Wskaż oficjalny ReShade64.dll (np. wyodrębniony z instalatora ReShade) oraz bibliotekę shaderów zawierającą katalogi Shaders i Textures. Możesz też wybrać lokalne pliki, którym ufasz. Konfiguracja Wine i ustawienia DLL w skrypcie nie zostaną zmienione; gra może wymagać osobnego ustawienia dxgi.")}</p>
    <label>ReShade64.dll <input readOnly value={dll} placeholder={tr("Nie wybrano pliku")} /></label>
    <button disabled={busy} onClick={async () => { const p = await chooseDll(); if (p) setDll(p); }}>{tr("Wybierz DLL")}</button>
    <label>{tr("Biblioteka shaderów ")}<input readOnly value={shaders} placeholder={tr("Nie wybrano katalogu")} /></label>
    <button disabled={busy} onClick={async () => { const p = await chooseShaderDirectory(); if (p) setShaders(p); }}>{tr("Wybierz katalog")}</button>
    <button disabled={busy || !gameExe || !dll || !shaders} onClick={run}>{tr("Zainstaluj")}</button>
    </>}
    {installed&&<><button className="rs-danger" disabled={busy || !gameExe} onClick={uninstall}>{tr("Usuń ReShade i przywróć kopię")}</button>
    <small>{tr("Usuwanie obsługuje wyłącznie instalacje wykonane przez tę aplikację; inne kopie pozostają nietknięte.")}</small></>}
    {message && <p role="status">{message}</p>}
  </section>;
}
