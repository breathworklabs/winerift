# WineRift offline Flatpak preview

Local development build for testing trusted portable Windows games. Keep the bundle out of releases. The normal Linux packages still use their existing launcher.

## Build

Install npm dependencies, dpkg-deb, Flatpak, org.freedesktop.Platform 25.08 and org.electronjs.Electron2.BaseApp 25.08. Place the signed beta Debian package in release-preview and use a trusted standalone Wine build (tested with Wine 11.23). Run from the repository root.

```sh
WINE_ROOT=/opt/wine-11.23 bash packaging/flatpak/probe.sh
```

The script checks the Debian package digest, overlays the current renderer and launcher changes, bundles Wine and prints a local bundle path. It does not install anything. Use a separate test installation. The profile under ~/.var/app is shared by installations with the same app ID.

## Try a portable game

1. In WineRift click **Add game** to create the game directory.
2. Copy a trusted, unpacked game folder into `~/.var/app/io.github.breathworklabs.WineRift/data/Games/`. Include its support files. Avoid symlinks. WineRift launches this copy in place.
3. Reopen **Add game**, select its EXE and click **Play**. The first launch initializes a separate Wine prefix under `data/Prefixes/`. Keep this directory to preserve saves stored in the prefix.

## Limits

Games share WineRift's Flatpak sandbox, including access to other games, settings and saves. Separate Wine prefixes do not isolate untrusted code. The bundle uses X11, shared IPC, graphics and PulseAudio. It requests neither network sharing nor broad host filesystem or host command permissions. Mono and Gecko are disabled to avoid download prompts during offline prefix creation.

The portable flow does not support installers, Proton, Firejail, mod overlays or online integrations. Do not import native launcher profiles. Verify save restoration, GPU acceleration, input and audio on real games before distribution.

## Before Flathub

Replace the local Debian and Wine inputs with pinned source builds and review redistribution requirements. Add AppStream metadata, desktop entry and icons, review permissions, test upgrades and run Flathub linters.

[Electron packaging](https://docs.flatpak.org/en/latest/electron.html) · [Sandbox permissions](https://docs.flatpak.org/en/latest/sandbox-permissions.html) · [Flathub submission](https://docs.flathub.org/docs/for-app-authors/submission)

## Regression check

Use Xvfb or a separate desktop profile. After installation, copy Wine's own `lib/wine/x86_64-windows/winemine.exe` into a new Games/WineMine folder. Select it in Add game. Check that Play opens WineMine, click a cell and verify that the board changes. Close the game and wait for session tracking to finish. Restart WineRift and repeat. Verify that both sessions remain in the library and that the same prefix is reused.

For the offline preview, use a disposable save in the test game directory. Back it up, change the contents, restore and compare the bytes. This checks the backup path without touching personal saves.
