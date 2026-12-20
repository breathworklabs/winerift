# WineRift — kontrola przed wydaniem, 20 grudnia 2026

**Rekomendacja dla dystrybucji publicznej** — pozostać przy wariancie `npm run package:preview`. Blokuje automatyczne zapytania biblioteki do Steam i HowLongToBeat również przy wcześniejszej zgodzie użytkownika. Ustawienia prywatnego profilu pozostają zapisane. Ręcznie otwierane odnośniki, gry i pobieranie środowisk nadal mogą używać sieci. Zakres opisano w [informacji o prywatności](../PRIVACY.md).

## Pakiety i licencje

- Wersje 0.1.0-6 i 0.1.0-7 sprawdzono lokalnie z użyciem `scripts/test-package-files.sh`. Dla aktualnego kodu utworzono roboczą rewizję 8 w osobnym katalogu. Każdy wariant wymaga osobnej kontroli. Wariant zwykły ma `libraryIntegrations: true`, preview ma `false`.
- Test sprawdza sumy SHA-256, instalację, ponowną instalację, usunięcie i czyszczenie pakietu DEB w odrębnym katalogu dpkg. Weryfikuje zachowanie testowej biblioteki i zapisu. Rozpakowany AppImage ma te same pliki aplikacji co odpowiadający mu DEB. Test nie instaluje programu na komputerze użytkownika.
- W obu formatach test porównuje pliki [MIT projektu](../LICENSE), [informacje o zależnościach](../THIRD_PARTY_NOTICES.txt), licencję Electron i `LICENSES.chromium.html`. DEB zawiera również zbiorczy plik `copyright`. Generator `node scripts/notices.cjs` odtworzył identyczne informacje dla Electron 45.7.0, React i React DOM 19.3.1, scheduler 0.28.0 oraz lucide-react 0.468.0.
- Test porównuje licencje runtime AppImage z archiwum źródeł, sprawdza sumy źródeł oraz bajty programu rozruchowego przed systemem SquashFS. W archiwum znajdują się type2-runtime fedfad5, libfuse 3.15.0, squashfuse 0.5.2, musl 1.2.5, zlib 1.3.2 i zstd 1.5.6.
- Z archiwum preview odtworzono runtime w Alpine 3.21 x86-64. SHA-256 wyniósł `acd02925cd7dd7a6a1fd89b660ee0865399864f77382dfc1118a455ba474e02a`. Po dołączeniu oryginalnej części SquashFS wynik był identyczny bajt po bajcie z AppImage. Sprawdzono odczyt wersji i rozpakowanie pliku licencji. Przy publikacji zachować archiwum źródeł, [instrukcję ponownego łączenia](../packaging/RUNTIME.md) oraz informacje licencyjne razem z każdym odpowiadającym wydaniem. Zobacz [LGPL 2.1, §6](https://opensource.org/license/lgpl-2-1).
- Przed kolejnym wydaniem uruchomić `npm run lint`, `npm run format:check`, `npm test`, a po zbudowaniu odpowiedniego wariantu `WINERIFT_PREVIEW=1 bash scripts/test-package-files.sh` lub `WINERIFT_PREVIEW=0 bash scripts/test-package-files.sh`. Zmiany stylu można zastosować przez `npm run format`. Kontrola plików nie zastępuje weryfikacji podpisu wydawcy.

## Dane dostawców

| Funkcja | Wynik przeglądu i pozostałe decyzje |
| --- | --- |
| Wiadomości Steam | [Dokumentacja ISteamNews](https://partner.steamgames.com/doc/webapi/ISteamNews) opisuje używane `GetNewsForApp/v2`. Zgodnie z [warunkami Web API](https://steamcommunity.com/dev/apiterms) przed włączeniem trzeba zweryfikować zakres rejestracji aplikacji, zasady użycia danych, informację o prywatności, brak afiliacji z Valve i wyłączenia gwarancji. Warunki wskazują 100 000 zapytań na dobę. Nie zakładać osobnego limitu dla każdej instalacji. |
| Wyszukiwanie i dane sklepu | Dla `storesearch`, `appdetails` i `IStoreBrowseService/GetItems` nie potwierdzono podstawy do automatycznego użycia w publicznym kliencie. Sprawdzić osobno zakres obowiązywania zasad [Steam, §4](https://store.steampowered.com/subscriber_agreement/#4). |
| Grafiki | Odrębnego potwierdzenia wymagają pobieranie z CDN Steam, wyświetlanie i trwałe przechowywanie okładek wydawców. Nie dołączać pamięci podręcznej do paczek. [Licencje materiałów demonstracyjnych](../ARTWORK_CREDITS.md) dotyczą wskazanych tam zasobów. |
| HowLongToBeat | Kod używa ścieżek strony `/api/search/site/init` i `/api/search/site`. Nie uzyskano dostępu do [warunków serwisu](https://howlongtobeat.com/terms) ani potwierdzenia zgody na automatyczne zapytania i przechowywanie wyników. Pozostawić odnośnik do serwisu. |
| SteamDB | W badanym zakresie aplikacja otwiera odnośnik na żądanie użytkownika. |

Do zamknięcia punktów otwartych potrzebne jest potwierdzenie warunków dla konkretnych metod, limitów, prezentacji źródła i czasu przechowywania. Zgoda użytkownika w aplikacji sama nie rozstrzyga uprawnień dostawcy. Nie wysyłano korespondencji. Ten dokument opisuje kontrolę techniczną i stan weryfikacji.
