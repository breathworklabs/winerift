# WineRift 0.2.0-dev • GOG i Epic Games

To gałąź testowa na Linuksa x86-64. Uruchom `npm start` w jej katalogu albo użyj lokalnej paczki AppImage. Pliki ustawień są w `~/.config/winerift-gog-epic-dev` przy standardowym XDG. W przypadku DEB identyfikator pakietu pozostaje taki sam jak w zwykłej wersji. Instalacja DEB zastąpi program systemowy. Do testowania obu wersji obok siebie użyj AppImage lub kodu źródłowego.

Na Ubuntu, jeśli AppImage zgłosi błąd `SUID sandbox helper`, skorzystaj z `npm start` w katalogu wersji testowej z dostępnym systemowym środowiskiem WineRift. Nie wyłączaj piaskownicy Chromium.

## Pierwsze połączenie

1. Wybierz **Źródła → GOG** lub **Epic Games**, a następnie **Połącz z…**. Oba konta są też dostępne w ustawieniach. Aplikacja pobierze narzędzie sklepu z GitHuba, sprawdzi SHA-256 i otworzy stronę logowania w domyślnej przeglądarce.
2. Zaloguj się na stronie sklepu i w razie potrzeby potwierdź drugi składnik. W Epic skopiuj wartość pola `authorizationCode` lub całą odpowiedź JSON. W GOG skopiuj końcowy adres strony logowania zawierający parametr `code`. Wklej go do pola w WineRift i naciśnij **Zaloguj**. Traktuj kod jak hasło. Nie dołączaj go do raportów błędów.
3. Biblioteka odświeża się przy uruchomieniu i na żądanie. Przy dużym koncie GOG pierwszy odczyt okładek może potrwać. Okładki zapisują się automatycznie przy pierwszym wyświetleniu. Kolejne uruchomienia używają plików lokalnych. Ustawienie pamięci podręcznej pozwala dodatkowo przechowywać listę gier. Przycisk **Wyczyść pamięć podręczną** usuwa pobrane grafiki. Po rozłączeniu konta zainstalowane gry zostają na dysku.
4. Gdy pojawi się napis **Tylko ta sesja**, po ponownym otwarciu programu trzeba się zalogować. Aby zapamiętać konto, włącz systemowy magazyn kluczy.

## Liczniki i rozmiary

Licznik **Biblioteka** obejmuje tylko zainstalowane gry, także w trakcie aktualizacji. Przy każdym źródle pierwsza liczba oznacza zainstalowane gry, a druga wszystkie tytuły w tym źródle. Wyszukiwanie i filtry zmieniają liczby nad siatką. Szare okładki oznaczają gry oczekujące na instalację lub instalowane.

Przy widocznych grach GOG i Epic aplikacja pokazuje ostatni pomiar miejsca na dysku lub szacunek oznaczony **≈**. Najedź na rozmiar, aby zobaczyć również dostępny szacunek pobierania. Podczas instalacji GOG podane rozmiary uwzględniają wybrany język i zaznaczone DLC, jeśli sklep przekazał ich rozmiary. Kreska oznacza brak danych.

## Instalacja i granie

- Kliknij kartę, wybierz folder nadrzędny, język, środowisko Wine lub Proton i opcjonalnie wszystkie posiadane DLC. Użyj dysku poza HOME lub domyślnego katalogu `~/Games/Wine`. WineRift tworzy nowy katalog gry. Sprawdzaj wolne miejsce, podane rozmiary są szacunkowe i mogą pomijać pakiety językowe oraz DLC.
- Gry Windows działają w profilu WineRift. Firejail jest domyślnie włączony. Dostęp gry do sieci jest początkowo włączony dla Epic i wyłączony dla GOG. Wersje wymagające innego launchera, komponentów wydawcy, DRM lub anti-cheata mogą wymagać dodatkowej konfiguracji albo nie działać. W Epic język jest przekazywany przy uruchamianiu.
- **Pobieranie** pokazuje kolejkę. Trwa jedna operacja naraz. Podczas zmian w plikach uruchamianie gier jest zablokowane. Wstrzymanie przerywa pobieranie. Wznowienie wykorzystuje dane zachowane przez narzędzie. Po restarcie wybierz **Wznów**. Usunięcie zadania z kolejki pozostawia rozpoczętą instalację na dysku.
- Na karcie zainstalowanej gry użyj **Sprawdź aktualizacje**, **Aktualizuj** lub **Napraw**. Wyłącz grę przed modyfikacją plików. Aktualizacja lub naprawa mogą zastąpić lokalne zmiany. Zrób kopię zapisów w zakładce **Zapisy**.
- Czas gry, HowLongToBeat, ReShade i ręczne udostępnianie przez Sunshine korzystają z tego samego profilu co pozostałe gry WineRift. [Konfiguracja Retroida](GUIDE-PL.md). Synchronizacja zapisów z chmurą i import z Heroic są poza tym wydaniem.
- **Usuń grę** przenosi pliki do kosza po potwierdzeniu. Domyślnie zachowuje prefiks i historię. Wybierz ten sam folder nadrzędny i typ środowiska przy ponownej instalacji, żeby wykorzystać zachowany prefiks.

## Narzędzia i sprawdzanie

Program używa osobnych procesów [Legendary 0.21.1](https://github.com/legendary-gl/legendary/releases/tag/0.21.1) i [gogdl 1.4.1](https://github.com/Heroic-Games-Launcher/heroic-gogdl/releases/tag/v1.4.1) na licencji GPL-3.0. Paczki WineRift nie zawierają ich kodu. Wymagają systemowego Python 3 oraz dostępu do /dev/shm. Każda integracja ma własną konfigurację. Nie łączy się z aplikacją Heroic. Usługi zewnętrzne mogą zmienić zasady logowania lub format danych.

Testy lokalne uruchom poleceniami `TEST_FIREJAIL=1 npm test`, `npm run lint`, `npm run build` oraz `npm run test:ui`. Scenariusz `stores` używa kont i plików testowych w Xvfb. Przed wydaniem sprawdź rzeczywiste konta, pobranie i start gry z każdego sklepu, aktualizację, naprawę, zapisy i odinstalowanie. Sprawdź rzeczywistą transmisję z Sunshine, sterowanie na RP6 i działanie efektów w uruchomionej grze. Do testu użyj własnych gier i nowego katalogu.
