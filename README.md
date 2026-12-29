# WineRift

**Steam, GOG, Epic Games and local Windows games in one Linux library.** See what’s installed, choose Wine or Proton for local games and jump back into your last session. WineRift is free and open source. No WineRift account required.

[Polski](README.pl.md) · **[Download beta v0.1.0-beta.5](https://github.com/breathworklabs/winerift/releases/tag/v0.1.0-beta.5)** · [Installation](docs/INSTALL.md) · [User guide (PL)](docs/GUIDE-PL.md) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)

**[Website](https://breathworklabs.github.io/winerift/)** · [Watch the 48-second tour](https://breathworklabs.github.io/winerift/#demo) · [Compare launchers](docs/COMPARISON.md)

![WineRift beta.5 library with local, Steam, GOG and Epic Games titles and installation filters](docs/screenshots/library-en.png)

*This 12-game demo uses simulated accounts, store assignments, sizes, downloads and play sessions. Game availability and compatibility vary. [Cover credits and licenses](ARTWORK_CREDITS.md).*

## What’s in beta.5?

| Source | How it works in the Debian package and AppImage | Screenshot |
| --- | --- | --- |
| [Steam](docs/STEAM.md) | Detect installed games without signing in. Link Steam in your browser to sync visible games and playtime. Confirm new installs in the Steam client. | [Steam list](docs/screenshots/steam-en.png) |
| [GOG](docs/STORES.md) | Choose a language, Wine or Proton and whether to include owned DLC. Compare estimated download size with disk space needed after installation. | [Installation with DLC](docs/screenshots/gog-en.png) |
| [Epic Games](docs/STORES.md) | Queue games, pause and resume downloads, check for updates and repair game files. | [Download queue](docs/screenshots/epic-en.png) |

Under **Sources**, each counter shows installed games first and total games second. Use **Installed** or **Not installed** to filter across stores, press **Ctrl+F** to find a title or create a collection that spans multiple stores.

<details>
<summary>Watch library filters and Steam list view · GIF</summary>

![Switching between installed games, all games and the Steam list](docs/media/library.gif)

</details>

Steam sync uses `steam.breathworklabs.com`. You don’t need your own API key. GOG and Epic Games support is experimental. WineRift downloads gogdl or Legendary separately when you first connect. Heroic is optional. GOG and Epic saves stay local.

<details>
<summary>Differences in the source build</summary>

For Steam sync, the source build needs a [configured Steam service](steam-service/README.md). It also offers WineRift Native downloads with Steam Guard QR approval. Some games still require the Steam client to run.

</details>

## What WineRift does for you

**Keep a setup that works.** One game needs a particular Wine version. Another runs under Proton with network access disabled. Save a profile for each, then reuse settings as a template without copying another game's executable, working directory or prefix.

**Pick up where you left off.** If the installer finished but you closed WineRift before choosing the game executable, reopen the unfinished installation. Select the EXE and keep the Windows environment WineRift already prepared. You can also import an existing Wine game.

**Try a mod and go back to the original.** For supported games, WineRift layers mods over the game files at launch. Preview conflicts, change which mod wins, or launch without mods. This beta feature requires Firejail, Bubblewrap with overlay support and a compatible filesystem. [Mod support and limitations (PL)](docs/MODS.md)

**Protect your progress.** Choose the game's save folder and make a backup before trying a new configuration. Restore a previous copy from the app. Check where the game writes saves, especially when using mods.

**Get graphics settings right.** Manage DXVK for supported Wine setups, switch ReShade presets and inspect the shader compilation log. For fresh ReShade configurations, press **Delete** to open the overlay and **End** to toggle effects. Existing key bindings are preserved. [ReShade guide (PL)](docs/RESHade.md)

**Check disk usage.** Sort by size and see totals for each drive in Settings. The ≈ symbol marks estimates.

**Stream to another device.** Select games to share through Sunshine and open them in Moonlight on a second device. [Setup and limitations (PL)](docs/GUIDE-PL.md#streaming-przez-sunshine-i-moonlight)

## How much did you play?

Compare the last 7 days, 30 days or your entire history. The session log shows dates, start times and durations. WineRift displays Steam’s playtime separately to avoid counting the same session twice.

![Separate WineRift and Steam rankings, the seven-day chart and session history](docs/screenshots/stats-en.png)

<details>
<summary>Explore date ranges and session history · GIF</summary>

![Switching between the past week and full play history in WineRift](docs/media/stats.gif)

</details>

## Get started on Linux x86-64

1. **Install WineRift.** On Ubuntu, start with the [Debian package instructions](docs/INSTALL.md). AppImage and [source builds](CONTRIBUTING.md) are also supported. Games and Wine runtimes are separate.
2. **Choose a source.** Link a store account in Settings or select **Add game** to use a trusted Windows installer or an existing game.
3. **Review access and play.** Check the game's private folder and network settings before the first launch. Set up save backups once you know where the game stores progress.

### What the beta connects to

The beta.5 packages block Steam Store lookups, remote Steam artwork, publisher news and requests to SteamCMD.net and HowLongToBeat, even if a previous installation enabled them. The source build offers these services as opt-ins. Games, installers, browser links and runtime downloads can still use the network. WineRift checks GitHub for updates at startup at most once every 24 hours. You can turn this off under **Settings → System and updates**.

Your library and session history stay on your computer, normally in `~/.config/wine-game-manager`. Keep a separate backup of your prefixes and saves, which can live elsewhere.

[Privacy (PL)](PRIVACY.md) · [Distribution notes](docs/DISTRIBUTION.md) · [Report a bug](https://github.com/breathworklabs/winerift/issues/new/choose) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.txt)
