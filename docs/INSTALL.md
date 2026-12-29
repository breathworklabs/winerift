# Installing WineRift on Linux x86-64

Download the [signed preview packages](https://github.com/breathworklabs/winerift/releases/tag/v0.1.0-beta.5). For a source checkout, follow [the development guide](../CONTRIBUTING.md). For packages, close WineRift and back up your library, Wine prefixes and saves before upgrading. Both formats share `~/.config/wine-game-manager` by default.

Beta.5 uses DEB revision 10. Link Steam, GOG or Epic Games in Settings. Verify that Steam shows `steam.breathworklabs.com` before confirming. Steam game installation uses the Steam client. Details are in the [distribution review](DISTRIBUTION.md).

Run the commands from the complete release directory. Check integrity with `sha256sum -c SHA256SUMS`. Checksums alone cannot authenticate a download. Use only trusted builds.

## Ubuntu

Source and AppImage builds can use `wmctrl` and `x11-utils` to bring hidden Wine setup dialogs back to the taskbar on compatible X11 desktops.

The Debian package includes an AppArmor profile for Electron and installs the desktop entry. Install Wine for running games and Firejail for game isolation.

```sh
sudo apt install wine firejail ./wine-game-manager_0.1.0-10_amd64.deb
winerift
```

Use the same command with a newer package to upgrade. Run `sudo apt remove wine-game-manager` to remove the program while keeping your games and library.

## AppImage

Install Wine, Firejail and Python 3 on the host. On systems allowing the Electron sandbox to start directly, run the following commands.

```sh
chmod +x WineRift-0.1.0-x86_64.AppImage
./WineRift-0.1.0-x86_64.AppImage
```

If Ubuntu restricts user namespaces, use the Debian package or [the fixed-path AppArmor installation (Polish)](../packaging/INSTALL-PL.md). Keep the Chromium sandbox enabled. Run WineRift as your regular user. Remove a portable installation by deleting the AppImage after closing it.
