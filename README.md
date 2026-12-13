# WineRift

[Polski](README.pl.md) · [Installation](docs/INSTALL.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Manage and launch Windows games on Linux with Wine and Firejail. Keep a local library, tune each game separately and see how you spend your playtime.

![WineRift library showing fictional games](docs/screenshots/library-en.png)

**Development preview · Linux x86-64 · [MIT](LICENSE)**

## Your first game

1. [Install WineRift](docs/INSTALL.md) or [run it from source](CONTRIBUTING.md).
2. Add a game from a trusted installer or import an existing Wine game. Check the executable, prefix and runtime before launching.
3. Mark favorites, sort by playtime, last launch or update availability, and open Statistics to revisit your sessions.

You can also manage save backups, mods and ReShade profiles. Back up your saves before experimenting with an existing game.

<details>
<summary>View playtime and session statistics</summary>

![Playtime statistics for the demo library](docs/screenshots/stats-en.png)

</details>

Both screenshots use fictional titles and sample activity. Games are supplied by the user.

## Local data and connections

WineRift stores its library in `~/.config/wine-game-manager` by default. External library integrations start disabled. If enabled, requests go directly to providers, which can see your IP address and query. Games, installers and runtime downloads can access the network separately.

[Privacy details (Polish)](PRIVACY.md) · [User guide (Polish)](docs/GUIDE-PL.md) · [Changelog](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

[Distribution and integration review](docs/DISTRIBUTION.md)
