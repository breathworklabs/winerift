# Website and recordings

The public site is served from the root of the gh-pages branch. The English and Polish HTML pages are generated without client-side JavaScript or third-party analytics.

## Local build

1. Run `npm ci`. Install Google Chrome, Xvfb, xauth, xdotool, curl, dbus-run-session, ffmpeg with libx264 and the Lato font. Install the recording-only renderer with `npm install --prefix .stage/tools --ignore-scripts playwright-core@1.66.0`.
2. Run `bash demo-output/build.sh`. It records only the isolated demo desktop, generates six HTML frames, writes the captions and synthesizes an instrumental track. Use `--reuse` to encode an existing raw capture again. Keep the [artwork credits](../ARTWORK_CREDITS.md) with the media.
3. Run `node site/build.cjs` and preview .stage/pages with a local static server. Check both languages, downloads and the 48-second video. Publish only the contents of .stage/pages to gh-pages. Never publish the parent staging directory.

The video is also available at [the public media URL](https://breathworklabs.github.io/winerift/output.mp4). The original recording and generated MP4 are excluded from the source branch.
