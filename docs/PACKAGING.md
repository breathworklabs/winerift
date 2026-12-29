# WineRift 0.1.0 — testy pakietów z 13 grudnia 2026

## Budowanie

Linux amd64, Node 24, npm, curl, dpkg-deb, ImageMagick, desktop-file-utils, mksquashfs i Docker dla świeżej kompilacji programu startowego. W razie braku mksquashfs skrypt rozpakowuje squashfs-tools z APT. Źródła weryfikuje według packaging/runtime-sources.txt. Skrypt może też wykorzystać lokalny plik winerift-fedfad5 z katalogu pamięci podręcznej wgm-packing po sprawdzeniu przypiętej sumy SHA-256. Uruchamiaj jako zwykły użytkownik.

```sh
npm ci
npm test
npm run package:linux
bash scripts/test-package-files.sh
```

Wyniki trafiają do release. Numer rewizji pakietu można zmienić zmienną DEB_REVISION. Do skryptu test-package-files.sh można przekazać poprzednie wydania .deb i AppImage jako dwa argumenty do sprawdzenia aktualizacji. Bez nich skrypt instaluje tę samą wersję dwukrotnie. Używaj jedynie zaufanych artefaktów, ponieważ skrypty pakietu wykonują się z prawami użytkownika. Po [instalacji](../packaging/INSTALL-PL.md) można uruchomić `bash scripts/smoke-package.sh /opt/wine-library/wine-game-manager` lub podać ścieżkę do AppImage z właściwym profilem. Potrzebne są Xvfb, dbus-run-session, xdotool oraz ImageMagick.

## Wyniki na Ubuntu 26.04.1 x86-64

- Electron 45.7.0. Kompilacja i 225 testów przeszły. npm audit bez zgłoszeń.
- APT potwierdził rozwiązywanie zależności w symulacji na tym komputerze. W osobnym katalogu dpkg z pustą bazą zależności sprawdzono instalację 0.1.0-1, aktualizację do 0.1.0-2, usunięcie oraz purge. W tym teście wyłączono egzekwowanie zależności i pominięto modyfikację systemowego AppArmor. Osobno sprawdzono rzeczywiste ładowanie, przeładowanie i usuwanie profilu przez skrypty pakietu w prywatnej przestrzeni montowań.
- AppImage przeszedł test podmiany i usunięcia pliku. Porównano drzewo programu po rozpakowaniu z zawartością .deb. Zgodne sumy plików testowej biblioteki i zapisu po kolejnych operacjach. Przeszły importy modułów TypeScript i test pomocnika Python importującego przykładowy mod.
- Oba wydania uruchomiono w Xvfb w tymczasowych katalogach użytkownika, z profilami AppArmor dla docelowych ścieżek i bez wyłączania sandboxa. Sprawdzono okno, wyświetlenie przykładowej biblioteki oraz utworzenie presetów. Na tym Ubuntu sam AppImage poza ścieżką objętą profilem zatrzymuje się na konfiguracji sandboxa.
- Pakiety zawierają licencję projektu, informacje o zależnościach, licencje Electron i Chromium oraz dodatkowo w AppImage plik licencyjny jego runtime. Brak testów i lokalnej biblioteki w pakiecie.

## Czyste Ubuntu — 13 grudnia 2026

Na osobnej maszynie QEMU/KVM uruchomiono oficjalny obraz Ubuntu Server 26.04.1 amd64 (kernel 7.0.0-44). Zweryfikowano podpis listy sum Ubuntu i SHA-256 obrazu. Do testu interfejsu użyto Xvfb, Openbox oraz Wine 10 z repozytorium Ubuntu. Nie instalowano programu na komputerze gospodarza.

- Wykryto brak katalogu ~/Games/Wine na nowym koncie. Od rewizji 3 oba tryby kreatora tworzą go w razie potrzeby. Nie tworzą brakującego katalogu na niepodłączonym dysku użytkownika. Istniejące instalacje pozostają chronione.
- APT zainstalował 0.1.0-1. Po założeniu katalogu gier przetestowano WineMine. Aktualizacja do 0.1.0-3 zachowała sumy SHA-256 biblioteki, ustawień integracji, user.reg prefiksu i EXE. Po purge profil AppArmor zniknął, a dane pozostały. Ponowna instalacja 0.1.0-3 i apt remove również przeszły.
- W 0.1.0-3 na pustym profilu bez katalogu Games dodano WineMine w kreatorze „Istniejąca gra”. Kliknięcie Graj uruchomiło grę przez Wine i Firejail. Kliknięcie odkryło pole planszy, a po zamknięciu w historii była sesja 18 s. Nie testowano instalatora komercyjnej gry ani karty NVIDIA.
- Po usunięciu .deb uruchomiono AppImage w /opt z osobnym profilem AppArmor. Odczytał poprzednią sesję 19 s, zareagował na ruch w grze i dodał 15 s do łącznego wyniku 34 s. Sumy plików sprzed usunięcia AppImage i profilu pozostały zgodne. W obu formatach renderer działał z filtrem seccomp.
- Ograniczenie testowanego Firejail — /var/tmp/Games było niewidoczne w piaskownicy, choć kreator przyjął EXE. Po użyciu /srv/Games ten sam plik działał. Unikaj /var/tmp dla gier. Użyj dostępnego katalogu na dysku z grami.
- Na kopii listy plików Git przeprowadzono skan Gitleaks z redakcją, kompilację i testy. Nie znaleziono sekretów. Nie badano historii, bo projekt nie miał repozytorium Git.
- Testowy klucz GPG poprawnie zweryfikował SHA256SUMS i odrzucił zmienioną treść. Klucz usunięto. Wydanie nadal nie ma podpisu autora.

## Rewizja 5 i podpis

W pakiecie .deb widnieje BartSo <hello@breathworklabs.com>. Oba formaty zawierają PRIVACY.md. W katalogu release znajduje się także źródłowe archiwum runtime AppImage z instrukcją RUNTIME.md. Nie pomijaj go przy dystrybucji. Zweryfikowano aktualizację z rewizji 3 w izolowanym katalogu, zawartość obu pakietów, symulację zależności APT oraz ostrzeżenie dla /var/tmp w obu trybach kreatora. Test gry na czystej maszynie powyżej dotyczył rewizji 3.

Po sprawdzeniu paczek uruchom we własnym terminalu jako zwykły użytkownik:

```sh
npm run sign:release
```

Przy pierwszym uruchomieniu potwierdź słowem **tak** i ustaw niepuste hasło w oknie GPG. Skrypt zakłada klucz Ed25519 do podpisywania ważny dwa lata. GPG przechowuje część prywatną w swoim katalogu użytkownika. Zabezpiecz kopię klucza i certyfikatu unieważnienia poza projektem, a przed upływem terminu odnów klucz. Nie udostępniaj ich wraz z wydaniem. Kolejne podpisanie używa istniejącego klucza z tym samym identyfikatorem. Jeżeli korzystasz z klucza na innym komputerze, nie twórz drugiego.

Skrypt sprawdza komplet plików i ich sumy, podpisuje listę SHA256SUMS i weryfikuje ją w oddzielnym katalogu GPG. Wyniki to release/SHA256SUMS.asc i release/WineRift-public.asc. Podaj pełny odcisk klucza niezależnym kanałem. Podpis potwierdza listę plików, nie jest podpisem repozytorium APT. Po przebudowie podpisz ponownie. Próba na oddzielnym kluczu testowym powiodła się, zmodyfikowany plik został odrzucony.

## Rewizja 10 — beta.5

Zbuduj `npm run package:preview`, sprawdź pliki poleceniem `WINERIFT_PREVIEW=1 bash scripts/test-package-files.sh`, a następnie wykonaj `bash scripts/test-ui.sh preview`. Ostatni test uruchamia moduły rozpakowanego DEB w Electronie pod Xvfb z tymczasowym profilem. Symuluje sieć, narzędzia sklepów i otwieranie przeglądarki. Sprawdza domenę Steam, dostępność trzech kont i blokady usług. Test plików porównuje zawartość programu w DEB i AppImage.

W obu wariantach `accountIntegrations` włącza konta. W preview `steamService` zawiera wyłącznie adres HTTPS usługi, a `libraryIntegrations: false` blokuje dodatkowe zapytania i WineRift Native. Nie kopiuj do paczki konfiguracji serwera ani profili. [Zakres i warunki integracji](DISTRIBUTION.md).

## Rewizja 6 — dwa warianty testowe

| Polecenie | Katalog | Integracje biblioteki |
|---|---|---|
| `npm run package:linux` | `release/` | Do lokalnych testów, opcjonalne |
| `npm run package:preview` | `release-preview/` | Zapytania o metadane, okładki, wiadomości Steam i czasy HowLongToBeat zablokowane |

Nazwy plików i wersje pakietów są takie same. Nie mieszaj katalogów. Wariant preview można sprawdzić przez `WINERIFT_PREVIEW=1 bash scripts/test-package-files.sh`. Jeśli zostanie wybrany do podpisania, użyj `WINERIFT_PREVIEW=1 npm run sign:release`. Przed podpisaniem sprawdź katalog i sumy. Zwykłe `npm run sign:release` dotyczy lokalnego wariantu z integracjami.

### Testy 0.1.0-6

- Świeża maszyna QEMU/KVM, Ubuntu Server 26.04.1 amd64, obraz cloud o SHA-256 `28e6cfe70a195c262710462f8047639f7948b48adcb4a3f1417fe1a53850ab6d`. Sprawdzono podpis Ubuntu i sumę obrazu. Test pod Xvfb, bez fizycznego GPU.
- Po instalacji rewizji 5 sprawdzono aktualizację do 6 preview i reinstalację 6 z opcjonalnymi integracjami. Oba warianty .deb i AppImage uruchomiły okno, załadowały bibliotekę i presety. Profile AppArmor typu unconfined służą do obsługi przestrzeni nazw.
- W wersji .deb preview uruchomiono z przygotowanej biblioteki WineMine pod Wine i Firejail z odłączoną siecią. Kliknięcie odkryło pole, po zamknięciu zapisano sesję 18 s. Sumy plików biblioteki i ustawień integracji pozostały zgodne po zmianie pakietu i odinstalowaniu.
- Program startowy AppImage zbudowano ze źródeł w Alpine 3.21 w izolowanej maszynie. Sprawdzono także ponowne linkowanie po dodaniu znacznika do komunikatu diagnostycznego libfuse. W pliku wynikowym znaleziono zmieniony tekst, a po połączeniu z oryginalnym systemem plików aplikacja uruchomiła się. Właściwe pakiety zawierają wersję bez znacznika. Nie testowano ścieżki Docker.
- Instrukcja [ponownego linkowania](../packaging/RUNTIME.md) i [stan weryfikacji integracji](DISTRIBUTION.md).
