# WineRift distribution review

## Library integrations

The local build keeps user-controlled settings. The preview package ignores saved opt-ins and denies requests for Steam metadata, artwork, news and HowLongToBeat estimates in the Electron main process. Browser links, runtime downloads and game traffic are separate. Source builds include the optional integration code.

| Component | Review before enabling distribution |
|---|---|
| Steam Web API | Check the [terms](https://steamcommunity.com/dev/apiterms), including scope, attribution, rate limits, disclaimers and privacy. [News API documentation](https://partner.steamgames.com/doc/webapi/ISteamNews) describes the endpoint. |
| Store search, details, GetItems and artwork | Confirm supported use of each endpoint, display rights and local caching with Valve or the relevant rights holder. No game artwork is supplied with the app. |
| HowLongToBeat | No verified permission for automated title searches or storage of results. Confirm terms with the provider before release. |

User opt-in controls network behavior. It does not establish permission from a provider. No provider approvals have been recorded. Keep the unrestricted packages local until review is complete.

## AppImage

The project [MIT license](../LICENSE) covers WineRift code. Third-party components retain their own licenses. Keep the matching source archive, build script, notices, patch and instructions available alongside the AppImage. See [libfuse LGPL 2.1, sections 2 and 6](https://spdx.org/licenses/LGPL-2.1-only.html) and [the relinking instructions](../packaging/RUNTIME.md). The launcher uses the upstream libfuse mount patch from type2-runtime fedfad5, applied for this build on 2026-12-13. No additional test patch is shipped.

When publishing binaries, verify the manifest, include the matching release sources and provide the exact WineRift source revision. Treat upstream license changes as a new review.
