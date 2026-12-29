# WineRift

**Your Windows game library on Linux.** Install games with Wine or Proton, keep a working setup for each title and launch them from one place. Free and open source, with no WineRift account required.

[Polski](README.pl.md) · **[Download beta v0.1.0-beta.5](https://github.com/breathworklabs/winerift/releases/tag/v0.1.0-beta.5)** · [Installation](docs/INSTALL.md) · [User guide (PL)](docs/GUIDE-PL.md) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)

**[Website](https://breathworklabs.github.io/winerift/)** · [Watch the 48-second tour](https://breathworklabs.github.io/winerift/#demo) · [Compare launchers](docs/COMPARISON.md)

![WineRift library with favorites, cover art and sorting controls](docs/screenshots/library-en.png)

*Demo library with 12 real titles and simulated sessions. Inclusion does not establish game compatibility. The demo uses [separately licensed artwork](ARTWORK_CREDITS.md). The beta does not fetch covers from Steam.*

**Beta.5 for Linux x86-64** adds a [Steam library](docs/STEAM.md) with local discovery, collections and playtime tracking. Link your account in the browser to see games available for installation. The preview connects to `steam.breathworklabs.com` and installs games through the Steam client. You do not need your own API key.

You can also [link GOG and Epic Games](docs/STORES.md) to install, update and play games. WineRift downloads gogdl and Legendary separately. The Heroic app is optional.

The source build needs a [configured Steam service](steam-service/README.md) for account sync. It also offers WineRift Native downloads with Steam Guard QR approval. Some games still require the Steam client to run.

<details>
<summary>Watch favorites and sorting · GIF</summary>

![Watch favorites and sorting](docs/media/library.gif)

</details>

## What WineRift does for you

**Keep a setup that works.** One game needs a particular Wine version. Another runs under Proton with network access disabled. Save a profile for each, then reuse settings as a template without copying another game's executable, working directory or prefix.

**Pick up where you left off.** If the installer finished but you closed WineRift before choosing the game executable, reopen the unfinished installation. Select the EXE and keep the Windows environment WineRift already prepared. You can also import an existing Wine game.

**Try a mod and go back to the original.** For supported games, WineRift layers mods over the game files at launch. Preview conflicts, change which mod wins, or launch without mods. This beta feature requires Firejail, Bubblewrap with overlay support and a compatible filesystem. [Mod support and limitations (PL)](docs/MODS.md)

**Protect your progress.** Choose the game's save folder and make a backup before trying a new configuration. Restore a previous copy from the app. Check where the game writes saves, especially when using mods.

**Get graphics settings right.** Manage DXVK for supported Wine setups, switch ReShade presets and inspect the shader compilation log. For fresh ReShade configurations, press **Delete** to open the overlay and **End** to toggle effects. Existing key bindings are preserved. [ReShade guide (PL)](docs/RESHade.md)

## Find your next game

Sort by last launch to return to a game you paused, or by playtime to see which games you keep coming back to. Open a game's session history to see when you played and for how long.

![WineRift playtime statistics for the demo library](docs/screenshots/stats-en.png)

<details>
<summary>Explore session history · GIF</summary>

![Explore session history](docs/media/stats.gif)

</details>

## Get started on Linux x86-64

1. **Install WineRift.** On Ubuntu, start with the [Debian package instructions](docs/INSTALL.md). AppImage and [source builds](CONTRIBUTING.md) are also supported. Games and Wine runtimes are separate.
2. **Add a game.** Choose a trusted Windows installer or an existing game. Check the EXE and working directory, then choose a compatible runtime.
3. **Review access and play.** Check the game's private folder and network settings before the first launch. Set up save backups once you know where the game stores progress.

### What the beta connects to

The beta.5 packages block Steam Store lookups, remote Steam artwork, publisher news and HowLongToBeat requests, even if a previous installation enabled them. The source build offers these services as opt-ins. Games, installers, browser links and runtime downloads can still use the network. WineRift checks GitHub for updates at startup at most once every 24 hours. You can turn this off under **Settings → System and updates**.

Your library and session history stay on your computer, normally in `~/.config/wine-game-manager`. Keep a separate backup of your prefixes and saves, which can live elsewhere.

[Privacy (PL)](PRIVACY.md) · [Distribution notes](docs/DISTRIBUTION.md) · [Report a bug](https://github.com/breathworklabs/winerift/issues/new/choose) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.txt)
