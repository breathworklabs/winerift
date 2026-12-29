# WineRift demo artwork

The [library](docs/screenshots/library-en.png) and [statistics](docs/screenshots/stats-en.png) screenshots in both languages show a sample collection. Play sessions are simulated. Inclusion does not imply compatibility, endorsement or distribution of a game.

The same credits and licenses apply to the [library animation](docs/media/library.gif), [session animation](docs/media/stats.gif), and website walkthroughs in [English](https://breathworklabs.github.io/winerift/#demo) and [Polish](https://breathworklabs.github.io/winerift/pl.html#demo), including their posters. The recordings show those graphics at different sizes, with a presentation frame and captions. Store assignments, accounts, download sizes and progress are simulated. They do not establish availability on any particular store.

## Cover credits

Each title links to the source file and its attribution record on Wikimedia Commons. The version numbers link to the corresponding Creative Commons Attribution-ShareAlike terms.

| Game and artwork source | Creator | License |
| --- | --- | --- |
| [Legend of Grimrock](https://commons.wikimedia.org/wiki/File:Legend_of_Grimrock_DVD_cover.jpg) | Almost Human | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Guacamelee! STCE](https://commons.wikimedia.org/wiki/File:Guacamelee%21_STCE_box_art.jpg) | DrinkBox Studios | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Manifold Garden](https://commons.wikimedia.org/wiki/File:Manifold_Garden_poster_art.jpg) | William Chyr | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Flotilla](https://commons.wikimedia.org/wiki/File:Flotilla_cover.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| [Monaco: What’s Yours Is Mine](https://commons.wikimedia.org/wiki/File:Monaco_What%27s_Yours_Is_Mine_poster.png) | Pocketwatch Games | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Quadrilateral Cowboy](https://commons.wikimedia.org/wiki/File:Quadrilateral_Cowboy_cover.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| [Unleaving](https://commons.wikimedia.org/wiki/File:Unleaving_cover.jpg) | orangutan matter | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Atom Zombie Smasher](https://commons.wikimedia.org/wiki/File:Atom_Zombie_Smasher_cover_%282013%29.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| [Air Forte](https://commons.wikimedia.org/wiki/File:Air_Forte_cover.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| [Gravity Bone](https://commons.wikimedia.org/wiki/File:Gravity_Bone_cover.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| [Tomb of the Mask](https://commons.wikimedia.org/wiki/File:Tomb_of_the_Mask_promo_art.png) | Happymagenta | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Thirty Flights of Loving](https://commons.wikimedia.org/wiki/File:Thirty_Flights_of_Loving_cover.png) | BlendoGames | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |

## Reuse

The WineRift code is licensed under MIT. The third-party artwork retains the individual licenses listed above. WineRift contributors resized each image, used a blurred copy as padding where needed and displayed cropped thumbnails in the sidebar. Each adapted graphic is made available under the same CC BY-SA version as its source. Keep the relevant credits, license links and change descriptions when reusing these graphics. Game names and marks belong to their respective owners.

## Recreate the screenshots

On Linux, follow the [development setup](CONTRIBUTING.md), build the app and run `bash scripts/capture-demo.sh` with curl, Xvfb, xauth, xdotool and dbus-run-session installed. The script retrieves the twelve files listed in [the manifest](scripts/demo-covers.json) from Wikimedia Commons, checks their SHA-256 digests and caches them under `.stage/demo-covers/`. A disposable Electron profile renders the sample data without contacting Steam. The command replaces the four documentation screenshots. The original files are excluded from Git and package builds.
