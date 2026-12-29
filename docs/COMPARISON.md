# Choosing a Linux game launcher

Start with where your games live and what you want to do with them. These workflows overlap. The examples reflect each project's documented focus, not a ranking or a list of features missing from other apps.

| Starting point | Project to explore | Example workflow |
| --- | --- | --- |
| Steam, GOG and Epic Games alongside local Windows games | [WineRift](../README.md) | Filter across stores, choose Wine or Proton for local games, review mod conflicts and restore save folders. |
| An Epic, GOG or Amazon library | [Heroic](https://heroicgameslauncher.com/) | Connect a supported store account and manage games from that library. |
| A collection spanning multiple platforms and eras | [Lutris](https://lutris.net/about) | Organize games that need different runners in one library. |
| Windows applications and games in separate environments | [Bottles](https://docs.usebottles.com/getting-started/environments) | Start a bottle with gaming or application defaults and configure its dependencies. |

## Before choosing WineRift

- WineRift detects local Steam installs without a login. Link [Steam](STEAM.md), [GOG or Epic Games](STORES.md) to sync the games visible to your accounts. You supply the games and runtimes.
- Beta.5 uses the Steam client for installs. Steam Store searches, remote Steam artwork, publisher news, SteamCMD.net and HowLongToBeat are disabled in these packages. The demo uses [licensed covers](../ARTWORK_CREDITS.md).
- GOG and Epic Games support is experimental. WineRift downloads gogdl and Legendary separately. Saves for those stores stay local.
- Mod overlays depend on Firejail, Bubblewrap with overlay support and compatible storage. Check the save location before enabling mods.
- The Debian package and AppImage are available for Linux x86-64. Steam Deck support has not been verified.
