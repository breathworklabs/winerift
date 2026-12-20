# Changelog

## 0.1.0-beta.3 · 2026-12-20

- Restore save backups to a reinstalled game and detect Unreal Engine saves in project folders.
- Recover up to five previous library versions and review disk usage before moving selected backups to the trash.
- Check ReShade DLL architecture and backup integrity, support Direct3D 9 and recover when a managed DLL goes missing.
- Keep tracking games after the window closes and recover confirmed playtime after a crash.
- Reassign mods after a game moves and choose a location outside the home directory for new games and runtimes.
- Load artwork as it comes into view, warn about unsaved edits and detect late installer windows.

## 0.1.0-beta.2 · 2026-12-18

- Force stop a running game after confirmation and return to Play.
- Retry failed playtime saves and recover completed sessions without counting them twice.
- Show Wine installer activity and wait for installation workers before closing leftover services.
- Load local JPEG covers and avoid a false ReShade warning when the project folder is named firejail.
- Retry Steam searches with subtitle punctuation in source builds.

## 0.1.0-beta.1 · 2026-12-13

- Add a local Wine game library with import, favorites, search and sorting.
- Track playtime and session history for each game.
- Manage runtimes, save backups, mods and ReShade settings.
- Provide optional artwork and playtime estimate integrations.
- Introduce the WineRift name and illustrated library header. Existing profiles keep the same data directory.
- Build Debian and AppImage packages for Linux x86-64.
