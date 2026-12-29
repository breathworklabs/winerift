# WineRift — GOG i Epic Games

Integracje są dostępne w paczkach beta.5 (DEB i AppImage) oraz w wersji ze źródeł na Linuksie x86-64. Uruchom WineRift ze skrótu. W wersji ze źródeł możesz też użyć `npm start` w katalogu projektu. Ustawienia i biblioteka pozostają w standardowym profilu `~/.config/wine-game-manager` przy domyślnej konfiguracji XDG. Jeśli korzystasz z osobnego profilu testowego, połącz konta w głównym profilu ponownie.

## Pierwsze połączenie

1. Wybierz **Źródła → GOG** lub **Epic Games**, a następnie **Połącz z…**. Oba konta są też dostępne w ustawieniach. Aplikacja pobierze narzędzie sklepu z GitHuba, sprawdzi SHA-256 i otworzy stronę logowania w domyślnej przeglądarce.
2. Zaloguj się na stronie sklepu i w razie potrzeby potwierdź drugi składnik. W Epic skopiuj wartość pola `authorizationCode` lub całą odpowiedź JSON. W GOG skopiuj końcowy adres strony logowania zawierający parametr `code`. Wklej go do pola w WineRift i naciśnij **Zaloguj**. Traktuj kod jak hasło. Nie dołączaj go do raportów błędów.
3. Przy starcie WineRift używa zapisanej listy, jeśli od synchronizacji minęło mniej niż 6 godzin. Przycisk **Odśwież** przy nazwie konta sprawdza bibliotekę od razu. Przy dużym koncie GOG pierwszy odczyt okładek może potrwać. Okładki zapisują się automatycznie przy pierwszym wyświetleniu. Kolejne uruchomienia używają plików lokalnych. Ustawienie pamięci podręcznej pozwala dodatkowo przechowywać listę gier. Przycisk **Wyczyść pamięć podręczną** usuwa pobrane grafiki, szacunki rozmiaru, kopie list i szczegóły gier ze sklepów. Po rozłączeniu konta zainstalowane gry zostają na dysku.
4. Gdy pojawi się napis **Tylko ta sesja**, po ponownym otwarciu programu trzeba się zalogować. Aby zapamiętać konto, włącz systemowy magazyn kluczy.

W bibliotece i w ustawieniach najedź na czas synchronizacji, żeby zobaczyć pełną datę z sekundami. W wąskim oknie ikona strzałek odświeża bibliotekę, a ikona wtyczki otwiera potwierdzenie rozłączenia. Możesz wrócić klawiszem **Esc** lub przyciskiem **Anuluj**. Po potwierdzeniu WineRift usuwa połączenie i lokalną kopię listy gier. Instalacje i zapisy pozostają na dysku.

## Liczniki i rozmiary

Licznik **Biblioteka** obejmuje tylko zainstalowane gry, także w trakcie aktualizacji. Przy każdym źródle pierwsza liczba oznacza zainstalowane gry, a druga wszystkie tytuły w tym źródle. Wyszukiwanie i filtry zmieniają liczby nad siatką. Szare okładki oznaczają gry oczekujące na instalację lub instalowane.

Przy widocznych grach GOG i Epic aplikacja pokazuje ostatni pomiar miejsca na dysku lub szacunek oznaczony **≈**. Najedź na rozmiar, aby zobaczyć również dostępny szacunek pobierania. Podczas instalacji GOG podane rozmiary uwzględniają wybrany język i zaznaczone DLC, jeśli sklep przekazał ich rozmiary. Kreska oznacza brak danych.

WineRift wczytuje zapisane rozmiary razem z biblioteką. Przełączenie między siatką i listą, przewijanie oraz ponowne otwarcie aplikacji korzystają z tych samych wartości. Nowe rozmiary aplikacja sprawdza dla widocznych gier, kiedy brakuje danych, zmieni się wersja w katalogu lub od pomiaru minie 7 dni.

Przy włączonej pamięci podręcznej karta i okno instalacji korzystają z tych samych informacji o wersji, językach, rozmiarze pobierania i DLC. Przed instalacją, naprawą i aktualizacją WineRift pobiera bieżące informacje o plikach gry. Sprawdzając wolne miejsce przed instalacją, uwzględnia także rozmiar wybranego języka i zaznaczonych dodatków, jeśli sklep podał te wartości.

## Instalacja i granie

- Kliknij kartę, wybierz folder nadrzędny, język, środowisko Wine lub Proton i opcjonalnie wszystkie posiadane DLC. Użyj dysku poza HOME lub domyślnego katalogu `~/Games/Wine`. WineRift tworzy nowy katalog gry. Sprawdzaj wolne miejsce, podane rozmiary są szacunkowe i mogą pomijać pakiety językowe oraz DLC.
- Gry Windows działają w profilu WineRift. Firejail jest domyślnie włączony. Dostęp gry do sieci jest początkowo włączony dla Epic i wyłączony dla GOG. Wersje wymagające innego launchera, komponentów wydawcy, DRM lub anti-cheata mogą wymagać dodatkowej konfiguracji albo nie działać. W Epic język jest przekazywany przy uruchamianiu.
- **Pobieranie** pokazuje kolejkę. Trwa jedna operacja naraz. Podczas zmian w plikach uruchamianie gier jest zablokowane. Wstrzymanie przerywa pobieranie. Wznowienie wykorzystuje dane zachowane przez narzędzie. Po restarcie wybierz **Wznów**. Usunięcie zadania z kolejki pozostawia rozpoczętą instalację na dysku.
- W zakładce **Aktualizacje** znajdziesz wersję lokalną i wersję ze sklepu. **Sprawdź aktualizacje** od razu pyta sklep o wersję. W tym samym miejscu możesz wybrać **Aktualizuj** lub **Napraw**. Wyłącz grę przed modyfikacją plików. Aktualizacja lub naprawa mogą zastąpić lokalne zmiany. Zrób kopię zapisów w zakładce **Zapisy**.
- Czas gry, ReShade i ręczne udostępnianie przez Sunshine korzystają z tego samego profilu co pozostałe gry WineRift. [Konfiguracja Retroida](GUIDE-PL.md). Synchronizacja zapisów z chmurą i import z Heroic są poza tym wydaniem.
- **Usuń grę** przenosi pliki do kosza po potwierdzeniu. Domyślnie zachowuje prefiks i historię. Wybierz ten sam folder nadrzędny i typ środowiska przy ponownej instalacji, żeby wykorzystać zachowany prefiks.

## Narzędzia i sprawdzanie

Program używa osobnych procesów [Legendary 0.21.1](https://github.com/legendary-gl/legendary/releases/tag/0.21.1) i [gogdl 1.4.1](https://github.com/Heroic-Games-Launcher/heroic-gogdl/releases/tag/v1.4.1) na licencji GPL-3.0. Paczki WineRift nie zawierają ich kodu. Wymagają systemowego Python 3 oraz dostępu do /dev/shm. Każda integracja ma własną konfigurację. Nie łączy się z aplikacją Heroic. Usługi zewnętrzne mogą zmienić zasady logowania lub format danych.

Testy lokalne uruchom poleceniami `TEST_FIREJAIL=1 npm test`, `npm run lint`, `npm run build` oraz `npm run test:ui`. Scenariusz `stores` używa kont i plików testowych w Xvfb. Przed wydaniem sprawdź rzeczywiste konta, pobranie i start gry z każdego sklepu, aktualizację, naprawę, zapisy i odinstalowanie. Sprawdź rzeczywistą transmisję z Sunshine, sterowanie na RP6 i działanie efektów w uruchomionej grze. Do testu użyj własnych gier i nowego katalogu.
