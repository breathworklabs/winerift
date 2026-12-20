# Mody do gier Wine i Proton

## Stan kodu 2026-12-19

Wdrożono import lokalny i uruchamianie przez Bubblewrap z OverlayFS jądra wewnątrz Firejail. Montowanie istnieje tylko w przestrzeni nazw procesów gry. Import korzysta z Python 3 i ogranicza paczkę do 10 000 wpisów oraz 2 GiB po rozpakowaniu. Menedżer przechowuje kopie pod `mods/<SHA-256 identyfikatora gry>/` w danych aplikacji.

| Próba | Wine | Proton Experimental |
| --- | --- | --- |
| Instalacja w drive_c, układ prywatnej kopii i zewnętrzny EXE | OK | OK |
| Odwrócenie kolejności dwóch paczek, oryginały i zapis w prefiksie | OK | OK |
| Widoczna zmiana pytania w testowej grze i powrót do oryginału | OK | OK |
| Zapisy w katalogu Saves, odczyt po zmianie kolejności i przywrócenie kopii w trzech układach | OK | OK |
| Intro na kopii Timberborn | czarny ekran | pasy kontrolne |

Test `node scripts/smoke-mods.cjs <katalog-testowy> <ścieżka-do-proton>` mierzył pełne wykonanie programu pomocniczego. Wyniki wyniosły około 5,0–5,2 s dla Wine i 1,8–1,9 s dla Protona. Test układu kopii zakładał już skopiowaną grę. W teście `WGM_TEST_MODS=1 node scripts/smoke-restart.cjs` Electron odzyskał aktywną sesję WineMine po awarii i pozwolił zagrać bez modów po jej zakończeniu.

Test 19.12.2026 objął 12 uruchomień pomocniczego programu w Firejail. Bubblewrap montuje istniejące foldery zapisów nad nakładką. Postęp pozostaje w oryginalnej lokalizacji, dostępnej bez modów i dla kopii zapasowych. Folder musi być wykryty przez skaner lub wskazany ręcznie. Gra z luźnym plikiem zapisu w katalogu głównym albo modem nadpisującym zapis nadal wymaga uruchomienia bez modów.

Poniżej zachowano pierwotny plan i kryteria odbioru. Otwarte pozostają testy FPS i ReShade oraz potwierdzenie zgodności konkretnych gier.

## Jak użytkownik doda mod

1. W szczegółach gry otwiera **Mody**, przeciąga ZIP lub folder albo wybiera **Dodaj ZIP** lub **Dodaj folder**. Zewnętrzne skrypty pozostają bez zmian.
2. Widzi nazwę, rozmiar i podgląd docelowych ścieżek. Dla paczki `BetterSky/Data/sky.dds` aplikacja proponuje pominięcie `BetterSky`, jeśli w grze istnieje `Data`. Przy niejednoznaczności użytkownik wybiera folder źródłowy i podfolder gry. Zapamiętujemy katalog główny gry.
3. Wybiera **Dodaj i włącz**. Lista pokazuje przełączniki, konflikty i kolejność. Ostatni włączony mod na liście wygrywa przy kolizji plików. Widok konfliktu pokazuje obie paczki i wynik. Kolejność plików nie steruje wewnętrzną kolejnością pluginów gry.
4. Zwykłe **Graj** stosuje wybór. **Graj bez modów** pomija nakładkę na jeden start. Wyłączenie zachowuje paczkę. Usunięcie dotyczy wyłącznie jej kopii w menedżerze. Przed zmianą zestawu ostrzegamy, że zapis może wymagać moda, i udostępniamy istniejące tworzenie kopii.

## M0 · Próba techniczna przed budową interfejsu

- Na kopii gry z kreatora sprawdzić najpierw Wine, następnie Proton. Porównać grę skopiowaną z HOME, instalację wewnątrz drive_c i EXE na dodatkowym dysku. Dla każdego wariantu zapisać wynik, ścieżki widziane w Firejail i czas startu.
- Kandydat do prototypu to [fuse-overlayfs](https://github.com/containers/fuse-overlayfs) bez sudo. Sprawdzić dostęp do FUSE, montaż, odczyt, zapis i odmontowanie na docelowym dysku. Alternatywą jest [OverlayFS jądra](https://docs.kernel.org/filesystems/overlayfs.html) w prywatnej przestrzeni montowań, jeśli współpracuje z Firejail bez podnoszenia uprawnień aplikacji.
- Katalog gry ustalić na podstawie EXE i potwierdzić w podglądzie, także dla zagnieżdżonego Binaries/Win64. Nigdy nie nakładać całego installDir, privateDir, prefixu ani drive_c. Odrzucać nakładające się ścieżki magazynu i gry.
- Sprawdzić widoczność osobnego punktu montowania przy obecnym --private, mapowanie EXE i workingDir oraz odczyt przez bezwzględną ścieżkę Windows. Dla gier wymagających oryginalnej ścieżki przetestować podmontowanie pod nią tylko w przestrzeni sesji. Samo przekierowanie EXE nie zabezpiecza bazy przed zapisem inną ścieżką. Sprawdzić próbą zapisu, czy oryginał jest chroniony.
- Warunek przejścia dla danego wariantu to widoczna zmiana zasobu, zachowanie zapisu po restarcie, identyczne sumy plików bazowych i brak pozostawionego montowania. Przy braku obsługi pokazać przyczynę i opcję startu bez modów. Bez automatycznego kopiowania do gry lub wyłączania Firejail.

## M1 · Import i konflikty

- Osobny moduł Electron i wąskie API w preload.cjs. Proces główny rozwiązuje ID gry i sprawdza ścieżki. W katalogu danych aplikacji poza instalacją przechowywać mods/<gameId>/ z wersjonowanym manifestem, paczkami o własnych ID i historią sesji. Manifest zawiera wersję paczki jeśli znana, sumy, mapowanie, kolejność i stan. Zapisywać atomowo.
- Rozpakować do katalogu tymczasowego. Odrzucać ścieżki absolutne, wyjścia przez .., dowiązania, pliki specjalne i niejednoznaczne nazwy Windows. Ograniczać liczbę plików i rzeczywisty rozmiar przy rozpakowaniu. Po błędzie lub anulowaniu zachować poprzedni stan.
- Zbudować indeks ścieżek z uwzględnieniem wielkości liter w Wine. Dopasować pisownię do bazy, blokować niejednoznaczności i kolizje plik–katalog. Pokazać osobno zastąpienia plików gry. MVP obejmuje zasoby, np. tekstury i paczki danych. Blokować instalatory, biblioteki DLL, skrypty i podmianę EXE. Nie uruchamiać kodu z paczki przy imporcie. Zalecać zaufane źródła.

## M2 · Uruchamianie i odzyskiwanie

- W electron/main.cjs po kontroli gry, przed przygotowaniem polecenia Wine lub Proton, zablokować katalog gry i utworzyć plan sesji. Przekazać tymczasowe ścieżki do obu metod startu bez zmiany profilu. Gry bez aktywnych modów zachowują obecną ścieżkę startu i nie wymagają FUSE.
- Zbudować jedną warstwę zwycięskich plików modów nad bazą, obie tylko do odczytu. Osobne upper i puste work na tym samym systemie plików dla każdej sesji. Gra widzi merged. Nie używać ponownie starego upper po zmianie zestawu lub aktualizacji gry, bo kopie i znaczniki usunięcia mogą zasłonić nowe pliki.
- Zachować prefix i jego zapisy poza nakładką. Dla zapisów i ustawień wewnątrz gry zapewnić trwały katalog per gra widoczny także bez modów oraz dla electron/save-backups.cjs. Przetestować przywracanie. Do czasu potwierdzenia mapowania blokować ten wariant. Zachować niewyjaśnione zmiany upper do przeglądu i odzyskania, pokazać zajęte miejsce. Nie scalać ich automatycznie z bazą.
- Powiązać dziennik montowania z active-session.cjs i process-tracker.cjs. Blokować równoległy start z tej samej instalacji, edycję, aktualizację, przywracanie i usuwanie podczas sesji. Po błędzie startu lub zakończeniu ostatniego procesu odmontować i zwolnić blokadę. Po awarii menedżera sprawdzić procesy i tożsamość montowania przed sprzątaniem. Przy zajętym montowaniu zachować dane i umożliwić ponowienie. Nigdy nie usuwać drzewa przez aktywny punkt montowania.

## M3 · Interfejs i odbiór

- Dodać zakładkę w src/main.tsx, komponent listy i importu oraz tłumaczenia w src/i18n.ts. Pokazać liczbę włączonych modów przy starcie. Po zmianie wersji gry przeliczyć konflikty przed kolejnym startem.
- Testy jednostkowe obejmą wadliwe archiwa, brak miejsca, anulowanie, kolejność, różnice pisowni, niezmienność oryginałów i odzyskanie sesji.
- W scripts/smoke-mods.cjs przetestować dwa mody zmieniające ten sam zasób, odwrócenie kolejności, wyłączenie, start bez modów i usunięcie. Sprawdzić restart menedżera w trakcie gry, błąd startu, zapis i odczyt postępu oraz działanie FPS i ReShade. Osobno potwierdzić efekt w działającej grze Wine i Proton. Zapisać wyniki przed oznaczeniem obsługi danego wariantu.

## Późniejsze rozszerzenia

7z i RAR, zestawy modów z osobnymi zapisami, aktualizacja paczek z cofnięciem wersji, obsługa konkretnych loaderów i ich kolejności, integracja Nexus Mods. Dla loaderów DLL osobno zaplanować konflikty z ReShade i DXVK.
