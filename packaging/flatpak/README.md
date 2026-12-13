# Flatpak feasibility test

This test bundle can start the WineRift window. It cannot run the supported game workflows. Keep it out of releases.

The probe requires the signed preview Debian package in release-preview, dpkg-deb, Flatpak, org.freedesktop.Platform 25.08 and org.electronjs.Electron2.BaseApp 25.08. Run `bash packaging/flatpak/probe.sh` from the repository. It uses the platform as a staging environment for prebuilt files and produces a local UI probe under .stage. It does not install the app.

## Results

- Built and installed a test bundle in a temporary Flatpak user installation. The Electron window opened under Xvfb using Zypak. The probe requested X11 and shared IPC.
- Firejail, Wine and Bubblewrap were absent inside the sandbox. The current launcher expects system executables and host paths. Even adding Wine to the bundle would leave the host Firejail workflow unresolved.
- The probe has no broad host filesystem or host command permission. A working window alone is insufficient for a game launcher release.

## Before submitting

1. Design a Flatpak-compatible game execution path. Keep existing host-app behavior separate. Do not silently bypass a user's Firejail choice.
2. Verify access to user-selected games, prefixes, save backups and mod layers across restarts. Test actual launches, network isolation and GPU support on a clean system.
3. Prepare a source build with pinned dependencies, a current SDK, AppStream metadata, exported desktop ID and icons. Test updates, review permissions and run the Flathub linters before submitting.

[Electron packaging](https://docs.flatpak.org/en/latest/electron.html) · [Sandbox permissions](https://docs.flatpak.org/en/latest/sandbox-permissions.html) · [Flathub submission](https://docs.flathub.org/docs/for-app-authors/submission)
