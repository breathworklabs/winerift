# Sandbox Electrona na Ubuntu

Lokalnie sprawdzono Ubuntu 26.04 i Electron 45.7.0. [Profil AppArmor](../packaging/apparmor/wine-game-manager) umożliwia utworzenie przestrzeni nazw użytkownika przez konkretny plik wykonywalny. Tryb profilu `unconfined` nie ogranicza dostępu aplikacji do plików. Izolację renderera zapewnia Chromium. Gry nadal korzystają z osobnej konfiguracji Firejail.

## Układ lokalny i pakiet .deb

- W lokalnym prototypie katalog /opt/wine-game-manager zawiera kopię dystrybucji Electron z plikiem electron przemianowanym na wine-game-manager. Właścicielem jest root. Nie ustawiono bitu SUID. Skrót przekazuje katalog projektu jako argument. Źródła, dist i dane użytkownika pozostają osobno.
- Po aktualizacji Electrona odświeżyć całą dystrybucję w /opt, łącznie z plikami licencji i version. Skrypt startowy sprawdza wersję. Na komputerach bez tej instalacji używa Electrona z npm.
- Pakiet .deb używa oddzielnego programu /opt/wine-library/wine-game-manager i profilu wine-library-deb. Skrypty postinst i prerm ładują i usuwają profil. AppImage ma własny opcjonalny profil dla /opt/wine-library-appimage/Wine-Library.AppImage. [Instrukcja](../packaging/INSTALL-PL.md).
- Nie zmieniać systemowego ograniczenia przestrzeni nazw. Po usunięciu lokalnej instalacji wyładować jej profil przez apparmor_parser -R przed usunięciem pliku profilu. Zaktualizować skrót.

## Test z katalogu projektu po kompilacji

```bash
dir=$(mktemp -d /tmp/wgm-sandbox-XXXXXX)
env -u WAYLAND_DISPLAY -u VITE_DEV_SERVER_URL HOME="$dir" XDG_CONFIG_HOME="$dir" XDG_SESSION_TYPE=x11 \
  dbus-run-session -- xvfb-run -a /opt/wine-game-manager/wine-game-manager \
  --user-data-dir="$dir" scripts/smoke-sandbox.cjs
```

Test otwiera właściwy interfejs i sprawdza [process.sandboxed](https://www.electronjs.org/docs/latest/api/process#processsandboxed-readonly), contextIsolated oraz dostępność API aplikacji. Wyniki wszystkich trzech kontroli powinny być true. Zasady przestrzeni nazw opisuje [dokumentacja Ubuntu](https://documentation.ubuntu.com/security/security-features/privilege-restriction/apparmor/).
