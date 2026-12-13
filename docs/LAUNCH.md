# WineRift launch checklist

## Available

- [x] [Bilingual GitHub Pages site](https://breathworklabs.github.io/winerift/) with signed release links and a project homepage link.
- [x] [48-second walkthrough](https://breathworklabs.github.io/winerift/#demo) with English captions, Polish subtitles and original music.
- [x] Animated library and session demos in both READMEs, with [cover credits](../ARTWORK_CREDITS.md).
- [x] [Launcher comparison by workflow](COMPARISON.md).
- [x] [Rebuild instructions](../site/README.md) for maintainers.

## Community

- [x] Prepare private Reddit and Product Hunt drafts, Show HN talking points and individual media pitches.
- [ ] Author review before any outreach. Respect community rules on AI assistance and project age.
- [ ] Verify Steam Deck compatibility before discussing support there.

## Distribution

- [x] Build the [Arch package candidate](../packaging/aur) and check its payload.
- [ ] Resolve dependencies, run namcap and test installation, gameplay and removal on Arch Linux before AUR submission.

## Deferred — Flatpak and Flathub

The offline preview is preserved for future work. Current releases can proceed independently.

- [x] Test the [offline Flatpak preview](../packaging/flatpak) with WineMine, a restart, session tracking and a synthetic save restore.
- [ ] Validate real games, GPU support, save access and mod overlays before submitting to Flathub.
