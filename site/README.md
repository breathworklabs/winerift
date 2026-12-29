# Website and recordings

The public site is served from the root of the gh-pages branch. The English and Polish HTML pages are generated without client-side JavaScript or third-party analytics.

## Local build

1. Run `npm ci`. Install Google Chrome, Xvfb, xauth, xdotool, curl, dbus-run-session, ffmpeg with libx264 and the Lato font. Install the recording-only renderer with `npm install --prefix .stage/tools --ignore-scripts playwright-core@1.66.0`.
2. Run `bash demo-output/build.sh`. It records the English and Polish interfaces in separate, disposable X11 desktops. The preview feature flags and simulated store responses are confined to the recording process. No account or store credentials are needed. Each tour includes six scenes, captions, a poster and the original instrumental track. Use `--reuse` to re-encode both existing captures (`raw.en.mp4` and `raw.pl.mp4`) after changing the scene text or framing. Keep the [artwork credits](../ARTWORK_CREDITS.md) with the media.
3. Run `bash scripts/capture-demo.sh` after building the app to refresh all five screenshots per language. Run `bash demo-output/gifs.sh` after recording both tours to update the English and Polish README previews.
4. Run `node site/build.cjs` and preview .stage/pages with a local static server. Check both languages, downloads and both 48-second videos. Publish only the contents of .stage/pages to gh-pages. Never publish the parent staging directory.

Direct links are available in [English](https://breathworklabs.github.io/winerift/output.mp4) and [Polish](https://breathworklabs.github.io/winerift/output-pl.mp4). Raw captures, encoded video files and generated posters are excluded from the source branch.

## Search indexing

The build generates `sitemap.xml` and self-canonical English and Polish pages with reciprocal language links. Keep the public base URL in `site/build.cjs` in sync with GitHub Pages. Preserve any existing Search Console verification file when updating the published branch.

After deployment, use the URL-prefix property `https://breathworklabs.github.io/winerift/` in [Google Search Console](https://search.google.com/search-console/). Verify ownership if prompted, submit `sitemap.xml` under Sitemaps, then inspect the root URL and `pl.html` separately. Request indexing for any missing page. The repository subdirectory does not control the host's root robots.txt.
