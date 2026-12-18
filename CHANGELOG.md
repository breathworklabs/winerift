# Changelog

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
