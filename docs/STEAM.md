# Steam w WineRift

Wybierz **Steam** w grupie **Źródła**, żeby wyświetlić gry zainstalowane w wykrytych bibliotekach klienta. Przejdź do **Biblioteki**, aby zobaczyć je razem z grami WineRift. Do odczytu lokalnych instalacji nie trzeba łączyć konta.

WineRift przechowuje dane w profilu `~/.config/wine-game-manager`. Instalacja, odinstalowanie i zmiany plików ReShade dotyczą rzeczywistych plików gry. Nie uruchamiaj tej samej gry równocześnie z dwóch programów.

## Biblioteka

- **Biblioteka** łączy gry WineRift i Steam. Osobne przyciski źródeł zawężają listę. Lokalna gra z przypisaną okładką Steam pozostaje oddzielna od instalacji klienta Steam.
- **Zainstalowane** obejmują też gry oczekujące na aktualizację. **Do instalacji** pokazuje szare okładki gier bez ukończonej instalacji. Niedostępny dysk oznacza ostrzeżenie i możliwość ponownego sprawdzenia.
- Kliknij okładkę, aby otworzyć szczegóły. Najedź myszą lub ustaw fokus na karcie, aby wyświetlić akcję. W widoku listy przycisk jest stale widoczny. Domyślnie **Graj** otwiera grę przez Steam. Instalację i pobieranie zawsze obsługuje Steam. Przekazanie polecenia nie jest potwierdzeniem wykonania. WineRift ponownie czyta manifesty po powrocie do okna, okresowo i po ręcznym odświeżeniu.
- **Ctrl+F** przenosi do wyszukiwarki. Możesz wyszukać tytuł bez polskich znaków, wybrać kolejność i przełączać widok między siatką i listą. Suwak zmienia rozmiar okładek.
- Kliknij grę prawym przyciskiem i wybierz **Dodaj do kolekcji**. Gra może być w kilku kolekcjach. Naciśnij **…** przy kolekcji, aby zmienić nazwę, kolor, ikonę lub ją usunąć. Usunięcie kolekcji zachowuje gry.
- **Filtry** uwzględniają źródło, stan, kolekcje, czas gry, funkcje, środowisko i dysk. Kilka wartości w jednej grupie oznacza dowolną z nich. Różne grupy muszą być spełnione jednocześnie. Znaczniki pod paskiem pozwalają zdjąć pojedyncze warunki.
- W statystykach WineRift liczy własne sesje, a czas raportowany przez Steam pokazuje osobno. Kreska oznacza brak danych. Filtry funkcji obejmują też wykryte instalacje ReShade i gry dodane do listy do transmisji.

## Strona gry Steam

Wybierz grę na liście lub kliknij okładkę w siatce. Pasek gry pokazuje stan instalacji, dwa liczniki rozgrywki i datę ostatniej gry. Przy braku połączenia z kontem WineRift może odczytać czas gry z lokalnego klienta Steam, jeżeli wykryje jedną instalację klienta i jeden profil. Uwzględnia wyłącznie gry zainstalowane na dysku. Kreska oznacza brak danych.

- **Przegląd** pokazuje numer kompilacji Steam, czas ukończenia oraz rozmiar zapisany w manifeście instalacji. Kliknięcie karty rozmiaru otwiera folder gry. Po prawej znajdziesz odnośniki do Steam, sklepu oraz SteamDB. Przycisk **Usuń grę** jest na górnym pasku obok ustawień, tak jak w grach lokalnych. Po potwierdzeniu WineRift otwiera okno odinstalowania w Steam. Zachowuje własne ustawienia, historię i osobny folder Protona.
- **Miejsce na dysku** na dole przeglądu mierzy faktycznie zajęte miejsce w bibliotece danej gry. Obejmuje pliki instalacji, dane Protona w Steam oraz osobny folder trybu bezpośredniego, pamięć shaderów i pliki Warsztatu, jeśli istnieją. Dlatego wynik może się różnić od rozmiaru podanego przez Steam. WineRift wykonuje pomiar po wyświetleniu sekcji. Przycisk **Odśwież** powtarza go od razu. Wynik jest dostępny w pamięci procesu przez maksymalnie pięć minut przy ponownym otwarciu gry. Gry do instalacji i niedostępne dyski mają osobny komunikat.
- **Aktualizacje** odczytują stan i datę aktualizacji z pliku instalacji. Steam Build ID jest identyfikatorem kompilacji. Wersja ogłaszana przez wydawcę może mieć inny numer. Pobieranie ogłoszeń włącza się oddzielnie w ustawieniach integracji.
- **Czas ukończenia** pokazuje szacunki dla fabuły, fabuły z dodatkami i ukończenia w 100%. Po włączeniu HowLongToBeat aplikacja wyszukuje tytuł dopiero po otwarciu niedopasowanej gry. Jedno zgodne dopasowanie jest zapisywane automatycznie. Przy kilku wynikach wybierz właściwe wydanie lub wyszukaj krótszy tytuł. Jeśli serwis jest niedostępny, możesz skorzystać z odnośnika do przeglądarki i wpisać czasy ręcznie. Zapisane dane są przypisane do Steam AppID w profilu WineRift, niezależnie od wpisów WineRift.

## Aktualizacja gry Steam

Wystarczy klient Steam z zalogowanym kontem. Nie trzeba łączyć konta z WineRift ani włączać pobierania ogłoszeń wydawców.

1. Wybierz **Steam → Aktualizacje** lub kliknij **Aktualizacje Steam** w głównej bibliotece. Licznik obejmuje gry Steam oczekujące na aktualizację i te, które są już aktualizowane. Wyszukiwanie i dodatkowe filtry zawężają wyniki. Widok pomija nowe instalacje i ogłoszenia wydawców gier lokalnych.
2. Kliknij **Aktualizuj w Steam** pod okładką. Ta sama opcja jest w widoku listy, w menu pod prawym przyciskiem myszy i na stronie gry. WineRift otworzy kartę gry w kliencie Steam. Samo kliknięcie nie uruchamia gry ani licznika czasu.
3. W Steam kliknij **Aktualizuj**. Aby przyspieszyć zaplanowane pobieranie lub wznowić wstrzymane, użyj przycisku **Pobieranie w Steam** i wybierz grę w [kolejce pobierania Steam](https://help.steampowered.com/pl/faqs/view/71AB-698D-57EB-178C).
4. Wróć do WineRift. Data przy ikonie kalendarza to planowany termin podany przez Steam w czasie lokalnym. W widoku listy kolumna **Do pobrania** pokazuje rozmiar transferu, a **Na dysku** rozmiar zainstalowanej gry. Kreska oznacza brak danych.

WineRift odświeża stan z lokalnych plików Steam. Postęp może pojawiać się z opóźnieniem. 100% pobrania oznacza, że Steam pobrał dane i może jeszcze instalować pliki. Kiedy Steam potwierdzi zakończenie aktualizacji, gra znika z widoku aktualizacji i na jej stronie wraca przycisk **Graj**. Wybierz **Wszystkie**, aby wrócić do pełnej listy.

## Uruchamianie i czas gry

Kliknij **Ustawienia** na pasku z przyciskiem **Graj**. Dla zainstalowanej gry Windows możesz wybrać jeden z dwóch trybów.

- **Steam w tle** to ustawienie domyślne. WineRift prosi standardowego klienta o cichy start. Przy innym programie obsługującym odnośniki Steam korzysta z ustawień systemu. Mogą się pojawić okna logowania lub aktualizacji. Pozostań przy tym trybie, gdy gra wymaga klienta, osiągnięć lub zapisów w chmurze.
- **Bezpośrednio przez Proton** wymaga wybrania Protona oraz właściwego pliku EXE w folderze gry. Kliknij **Zapisz**. WineRift uruchamia program bez Firejail i bez wywoływania klienta. Gra może sama wywołać klienta lub odmówić startu. Steam może nie zaliczyć czasu. Dane środowiska trafiają do `~/.config/wine-game-manager/steam-direct/<AppID>/pfx`. Gra może tu mieć inne zapisy. WineRift nie kopiuje zapisów ze Steam.

WineRift mierzy czas gry po uruchomieniu jej z biblioteki lub przez Moonlight. Czeka do dwóch minut na wykrycie procesu gry. Samo otwarcie klienta lub pobieranie nie uruchamia licznika. Zalicza sesje trwające co najmniej dwie sekundy, do ostatniego potwierdzenia działania gry. Zapisuje stan co około dziesięć sekund. Jeżeli nie uda się potwierdzić procesu, pokazuje ostrzeżenie. Po przerwaniu aplikacji może odtworzyć sesję na podstawie ostatniego zapisu i tożsamości procesu. Obu liczników nie należy sumować, bo mogą obejmować tę samą rozgrywkę.

## ReShade

Po zamknięciu gry i zakończeniu aktualizacji otwórz **ReShade**. WineRift sprawdza typowe foldery gier Windows. Jeżeli wykryje kilka programów lub nie znajdzie nakładki, wybierz **Wybierz plik EXE…** i wskaż program gry. Możesz użyć własnych plików ReShade lub skopiować nakładkę i preset z innej gry. Presety można zapisywać i stosować osobno. Gdy log jest dostępny, karta pokazuje wyniki kompilacji i wykryty skrót menu Delete.

Instalacja i zastosowanie presetu zmieniają wspólne pliki gry. Korzystaj z tej opcji tylko w tytułach, które na to pozwalają. WineRift zachowuje kopię instalacji w `.steam-reshade-backup` obok programu gry. Przywrócenie dotyczy kopii utworzonych przez WineRift. Zewnętrzną instalację przywrócisz w jej własnym instalatorze. Dla rozpoznanych instalacji tryb bezpośredni ustawia bibliotekę DLL tylko na czas uruchomienia gry. Panel **Jak włączyć ReShade w Steam?** pozwala skopiować propozycję opcji. WineRift nie zapisuje jej w Steam. Zachowaj dotychczasowe opcje uruchamiania.

## Streaming

Na karcie zamkniętej, zaktualizowanej gry Windows wybierz **Streaming → Skonfiguruj uruchamianie**, wskaż Protona i EXE, kliknij **Zapisz**, potem **Udostępnij**. Przy braku konfiguracji Sunshine możesz użyć **Dodaj do listy**. Jeśli wybrano je już dla trybu bezpośredniego, możesz od razu dodać grę. **Usuń z listy** cofa wybór.

Transmisja obsługuje wyłącznie gry działające bez klienta Steam. Ustawienia EXE i Protona oraz zapisy są wspólne z trybem bezpośrednim. Wybór trybu po kliknięciu **Graj** na komputerze pozostaje bez zmian. Po zmianie programu lub Protona trzeba ponownie dodać grę do listy. Start transmisji nie tworzy osobnego presetu ReShade w folderze gry i nie zmienia opcji Steam.

Jeśli korzystasz już z kafelka **WineRift** w Moonlight, możesz dodać grę do tej samej listy. Wybrane gry zobaczą wszystkie sparowane urządzenia z włączonym dostępem w Sunshine. Aby sprawdzić listę urządzeń, otwórz **Streaming** w górnym pasku biblioteki. Dodanie źródła Steam nie zmienia ustawień Sunshine i nie udostępnia żadnej gry automatycznie. Bez konfiguracji Sunshine lista pozostaje lokalna. Wykonaj [konfigurację hosta](GUIDE-PL.md#konfiguracja-na-tym-komputerze) dopiero wtedy, gdy chcesz uruchomić transmisję.

## Konto

Bez serwera WineRift wykrywa instalacje na dyskach i korzysta z okładek dostępnych w kliencie Steam. Przycisk **Połącz ze Steam** jest nieaktywny. Gry, których nie ma na dyskach, pojawią się po uruchomieniu [usługi konta](../steam-service/README.md) i połączeniu widocznej biblioteki. Profil prywatny wyświetli instalacje lokalne, objaśnienie i link do ustawień prywatności. Przy czasowym braku sieci można użyć ostatniej kopii listy, jeśli użytkownik zezwolił na pamięć podręczną.

Klient Steam wykonuje polecenia na koncie, które jest aktualnie zalogowane w tym kliencie. Logowanie w przeglądarce nie zmienia konta klienta. Połączenie nie wymaga podawania WineRift hasła ani osobistego klucza API. Szczegóły przetwarzania danych opisano w [informacji o prywatności](../PRIVACY.md).

## Weryfikacja

```bash
npm run build
npm run lint
npm test
npm run test:ui -- steam steam-detail steam-tools
```

Test Steam uruchamia Electron w Xvfb z tymczasowym profilem, 5000 przykładowych tytułów i przechwyconymi linkami. Test strony gry korzysta z tymczasowych manifestów, plików i odpowiedzi testowych. Sprawdza także działanie bez sieci, odczyt czasu gry, pomiary, wybór i zapis dopasowań, zmianę gier w trakcie wyszukiwania i nawigację. Test narzędzi sprawdza między innymi oba sposoby uruchamiania z symulacją procesów, zapis i ponowienie po błędzie, konfigurację listy do transmisji i odtworzenie plików ReShade na danych testowych. Testy usługi wykorzystują lokalny HTTP i symulowane odpowiedzi Valve. Przed publicznym wydaniem potrzebny jest osobny test na rzeczywistym koncie, z serwerem projektu, publicznymi i prywatnymi szczegółami gier oraz instalacją w kliencie Steam.

## Oznaczenie źródła

Znak Steam firmy Valve pochodzi z [pliku Steam icon logo.svg](https://commons.wikimedia.org/wiki/File:Steam_icon_logo.svg). WineRift wyświetla go lokalnie jako oznaczenie biblioteki. Na okładkach oba źródła mają kwadratowe znaczniki 24 × 24 px.
