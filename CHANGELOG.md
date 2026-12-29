# Changelog

## 0.1.0-beta.5 · 2026-12-29

- Discover local Steam installations, link an account in the system browser and sync visible games through `steam.breathworklabs.com`. Each installation signs its own requests. Steam API credentials stay on the server.
- Connect GOG and Epic Games using separately downloaded gogdl and Legendary tools. Install, update and repair owned games, and track transfers in the download queue.
- Browse games across sources, filter installed and available titles, and manage linked accounts from Settings. Opt in to local library caching separately in the preview.
- Preview packages use the Steam client for installs. WineRift Native, Steam Store lookups, remote Steam artwork, publisher news, SteamCMD.net and HowLongToBeat requests remain disabled.

## 0.1.0-beta.4 · 2026-12-20

- Transfer saves across Wine and Proton profiles, Unreal launchers and manually selected folders. Verify a backup before restoring it and preview library changes.
- Check the private HOME in the Firejail child before running managed commands. Support game copies under `~/Games/Wine` and recover individual files left by mod sessions.
- Warn about uncertain process checks and unsaved playtime, offer a retry and keep the window open during file operations.
- Show missing paths, available disk space and duplicate runtime locations. Limit retained artwork and avoid rescanning unrelated backups when using the trash.
- Add a game context menu, desktop and application shortcuts, an optional tray icon and local diagnostics.
- Check GitHub for new WineRift releases on startup at most once every 24 hours. Show newer versions in a dismissible notification. Automatic checks can be disabled and manual checks remain available.
- Show disk usage per game in Overview, save the last measurement across restarts and refresh it on demand.
- Sort the library by cached size and see totals by mount point in Settings. Mark measurements that may be outdated after changes to mods, saves or DXVK.
- Detect changed mod saves even when the filename and size match. Warn before discarding progress and block removal while playtime is pending.
- Recover interrupted multi-file restores on startup and stop on conflicting external edits.
- Open game, prefix, save and log folders from the context menu. Refresh generated shortcuts after moving WineRift or renaming a game.
- Remember window bounds, show the version and last update attempt, and check offline games less frequently while idle.
- Keep checked and unchecked boxes visually distinct on hover.
- Run lint, formatting checks and Electron UI scenarios in CI. Exercise migration and disk failures in regression tests.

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
