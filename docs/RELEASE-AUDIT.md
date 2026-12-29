# WineRift — kontrola przed wydaniem

## Beta.5 · 29 grudnia 2026 · wydanie testowe

Podczas kontroli w GitHub Actions angielska etykieta Epic Games zajmowała więcej miejsca niż etykiety Steam i GOG. Zwiększono minimalną szerokość przycisków łączenia kont z uwzględnieniem szerokości znaków. Test układu nadal porównuje trzy przyciski przy szerokościach okna 640, 960 i 1250 pikseli.

Do weryfikacji pobranych paczek użyj [podpisanego pliku SHA256SUMS](https://github.com/breathworklabs/winerift/releases/download/v0.1.0-beta.5/SHA256SUMS) i [podpisu GPG](https://github.com/breathworklabs/winerift/releases/download/v0.1.0-beta.5/SHA256SUMS.asc). Poniższe sumy z 28 grudnia dotyczą wyłącznie wcześniejszego kandydata lokalnego.

## Beta.5 · 28 grudnia 2026 · podpisany kandydat lokalny

**Wynik techniczny** — przeszły testy paczek Linux x86-64, aktualizacji, izolacji, synchronizacji i integralności. Publikacja oraz CI w GitHub Actions pozostają osobnym krokiem. Przed dystrybucją trzeba rozstrzygnąć zakres użycia usług GOG i Epic opisany w [przeglądzie integracji](DISTRIBUTION.md).

### Pakiety i aktualizacja

- Podstawą testu była beta.4, DEB 0.1.0-9. Porównano klucz publiczny, podpis i listę sum z wydaniem na GitHubie. Zweryfikowano podpis i SHA-256 lokalnych plików beta.4.
- `WINERIFT_PREVIEW=1 bash scripts/test-package-files.sh <deb-beta.4> <AppImage-beta.4>` sprawdził aktualizację do DEB 0.1.0-10, usunięcie i purge w oddzielnym katalogu dpkg. APT potwierdził zależności w symulacji na Ubuntu 26.04.1. Sprawdzono też podmianę AppImage i zgodność jego plików aplikacji z DEB.
- W prywatnej przestrzeni montowań uruchomiono oba formaty kolejno w wersjach beta.4 i beta.5. Dla każdego formatu użyto tego samego testowego profilu po aktualizacji. Aplikacje działały jako zwykły użytkownik w Xvfb z docelowymi profilami AppArmor i bez wyłączania sandboxa. Procesy renderujące miały `Seccomp=2` i `NoNewPrivs=1`. Zachowano sumy przykładowej biblioteki, preferencji i zapisu gry. Usunięto tymczasowe profile AppArmor.

### Kod, sekrety i konta

- W czystej kopii źródeł po `npm ci --ignore-scripts` przeszły ESLint, Prettier, 501 testów z `TEST_FIREJAIL=1`, kompilacja, porównanie informacji licencyjnych i pełny zestaw `npm run test:ui`. Osobny test `bash scripts/test-ui.sh preview` sprawdził interfejs paczki i ograniczenia integracji. Audyt npm aplikacji i serwera nie zwrócił zgłoszeń.
- Porównano bajt po bajcie 189 plików programu z czystą kompilacją, źródłami i dystrybucją Electron. Osobno sprawdzono pola manifestu, skrypty instalacyjne, licencje i runtime AppImage.
- W źródłach przeznaczonych do wydania, rozpakowanych paczkach i materiałach wydania nie wykryto dopasowań do lokalnego klucza Steam, lokalnego sekretu usługi oraz sprawdzanych wzorców kluczy prywatnych i tokenów. Porównanie lokalne nie obejmowało odczytu zapieczętowanych sekretów Railway ani całej historii Git.
- Test logowania potwierdził przekierowanie i powrót Steam przez HTTPS na `steam.breathworklabs.com`. Sprawdzono pobranie, sumy oraz wersje gogdl i Legendary. Moduły z DEB odtworzyły istniejące sesje Steam, GOG i Epic i odświeżyły wszystkie trzy biblioteki online. Identyfikatory gier pozostały zgodne. Nie przeprowadzono nowego logowania od zera ani pobrania i uruchomienia rzeczywistej gry w paczce. Scenariusze instalacji, naprawy i usuwania korzystały z danych testowych.

### Podpis

`WINERIFT_PREVIEW=1 npm run sign:release` podpisał plik `SHA256SUMS` obejmujący sześć artefaktów. W oddzielnym katalogu GPG zweryfikowano podpis kluczem z beta.4 o odcisku `DC7E C085 7509 9572 B87F AC0B DCD9 9C8E AB2D 14B2`. Zmieniona kopia listy sum została odrzucona. Każda zmiana plików objętych podpisem wymaga ponownej weryfikacji i podpisania.

| Plik | SHA-256 |
|---|---|
| `wine-game-manager_0.1.0-10_amd64.deb` | `1867d68d1c6d1bc641bfb2d7babff065750e8f8c3690c541d646a22ee0bb702d` |
| `WineRift-0.1.0-x86_64.AppImage` | `373991333d0852d31199b2f883ff758169d3f10912ed8c5147d23b80a86526fc` |

## Archiwum · 20 grudnia 2026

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
