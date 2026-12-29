# WineRift distribution review

## Beta.5 preview review · 2026-12-28

`npm run package:preview` enables optional Steam, GOG and Epic accounts in the Linux x86-64 DEB and AppImage. The Steam client handles game installs. Source builds keep separate controls for additional lookups and WineRift Native. Review each service independently before publishing binaries.

| Component | Preview scope and remaining checks |
|---|---|
| Steam library | [Steam OpenID](https://partner.steamgames.com/doc/features/auth) identifies the user. [GetOwnedGames](https://partner.steamgames.com/doc/webapi/IPlayerService#GetOwnedGames) supplies visible game data. The package includes only the service origin. The server limits library requests to 90,000 per UTC day, below the [Valve API terms](https://steamcommunity.com/dev/apiterms) limit of 100,000 calls per day. Check total usage of this key across all deployments and confirm its application registration at release. |
| Steam disclosures | Link the [privacy policy](../PRIVACY.md) with the binaries. It covers voluntary linking, refresh, local storage, hosting in the Netherlands, logs, disconnection and disclaimers. Preserve Steam attribution and independence from Valve. |
| Steam client and other data | Keep WineRift Native downloads outside the preview pending a [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/) review. Steam Store search, app details, GetItems, remote artwork, news and SteamCMD.net remain disabled. Local Steam files, user-opened links and client actions are separate. Confirm endpoint use, display and caching rights before enabling additional requests. |
| GOG and Epic Games | [gogdl](https://github.com/Heroic-Games-Launcher/heroic-gogdl) and [Legendary](https://github.com/legendary-gl/legendary) are GPL-3.0 tools fetched separately on request and verified by SHA-256. Neither binary is bundled. The [GOG agreement](https://support.gog.com/hc/en-us/articles/212632089-GOG-User-Agreement) and [Epic Store EULA](https://legal.epicgames.com/store/eula) do not establish specific WineRift approval. Before public distribution confirm third-party login client IDs, library access and cover caching with the providers. Saved real sessions were restored and both libraries refreshed during the audit. Fresh browser sign-in and game installation still need end-to-end checks. |
| HowLongToBeat | Automated requests remain disabled. Permission for automated search and storage has not been established. |

The [GOG user agreement, sections 2 and 8](https://items.gog.com/preview/GOG_User_Agreement_EN_updated.pdf) addresses personal use and intellectual property. [Epic’s launcher integration guide](https://dev.epicgames.com/docs/epic-online-services/accounts-and-social/eos-epic-account-services/auth-interface/integrate-a-third-party-launcher-with-egs) describes a handoff initiated by the Epic Games Launcher. WineRift starts a browser login directly. The guide leaves this use of a separate client ID unresolved. The GPL licenses cover the tools themselves.

Connecting an account does not authorize other providers. This review records the implementation and open distribution questions. No endorsement or individual provider approval is claimed.

## AppImage

The project [MIT license](../LICENSE) covers WineRift code. Third-party components retain their own licenses. Keep the matching source archive, build script, notices, patch and instructions available alongside the AppImage. See [libfuse LGPL 2.1, sections 2 and 6](https://spdx.org/licenses/LGPL-2.1-only.html) and [the relinking instructions](../packaging/RUNTIME.md). The launcher uses the upstream libfuse mount patch from type2-runtime fedfad5, applied for this build on 2026-12-13. No additional test patch is shipped.

When publishing binaries, verify the manifest, include the matching release sources and provide the exact WineRift source revision. Treat upstream license changes as a new review.
