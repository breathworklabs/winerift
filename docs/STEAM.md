# Steam w WineRift

Wybierz **Steam** w grupie **Źródła**, żeby wyświetlić gry zainstalowane w wykrytych bibliotekach klienta. Przejdź do **Biblioteki**, aby zobaczyć je razem z grami WineRift. Do odczytu lokalnych instalacji nie trzeba łączyć konta.

WineRift przechowuje dane w profilu `~/.config/wine-game-manager`. Instalacja, odinstalowanie i zmiany plików ReShade dotyczą rzeczywistych plików gry. Nie uruchamiaj tej samej gry równocześnie z dwóch programów.

## Biblioteka

- **Biblioteka** łączy lokalne gry WineRift z tytułami ze Steam, GOG i Epic Games. Osobne przyciski źródeł zawężają listę. Lokalna gra z przypisaną okładką Steam pozostaje oddzielna od instalacji klienta Steam.
- **Zainstalowane** obejmują też gry oczekujące na aktualizację. **Do instalacji** pokazuje szare okładki gier bez ukończonej instalacji. Niedostępny dysk oznacza ostrzeżenie i możliwość ponownego sprawdzenia.
- W widoku **Do instalacji** oznaczenie **≈** wskazuje przewidywany rozmiar gry na dysku. Gdy wersje Windows i Linux mają różne rozmiary, zobaczysz zakres. Sortowanie według rozmiaru uwzględnia większą wersję. Na stronie gry w sekcji **Miejsce na dysku** porównasz rozmiar pobierania i plików po instalacji.
- WineRift szacuje rozmiary na podstawie lokalnych danych klienta Steam. Uwzględnia publiczną wersję podstawowej gry dla systemu 64-bitowego z domyślnym językiem angielskim. DLC, pliki Protona, zapisy i pliki tymczasowe mogą wymagać dodatkowego miejsca. Przy braku danych zobaczysz kreskę lub rozmiar poprzedniej instalacji, jeśli pomiar jest dostępny.
- W wersji ze źródeł możesz uzupełnić brakujące dane. Włącz **Ustawienia → Integracje zewnętrzne → Metadane Steam** i wybierz **Sprawdź w SteamCMD.net** przy wybranej grze. Przy włączonej opcji **Pamięć podręczna na dysku** WineRift zapamiętuje taki wynik i pomiary ukończonych instalacji klienta przez maksymalnie 7 dni.
- Kliknij okładkę, aby otworzyć szczegóły. Najedź myszą lub ustaw fokus na karcie, aby wyświetlić akcję. W widoku listy przycisk jest stale widoczny. WineRift ponownie sprawdza stan po powrocie do okna, okresowo i po ręcznym odświeżeniu.
- **Ctrl+F** przenosi do wyszukiwarki. Możesz wyszukać tytuł bez polskich znaków, wybrać kolejność i przełączać widok między siatką i listą. Suwak zmienia rozmiar okładek.
- Kliknij grę prawym przyciskiem i wybierz **Dodaj do kolekcji**. Gra może być w kilku kolekcjach. Naciśnij **…** przy kolekcji, aby zmienić nazwę, kolor, ikonę lub ją usunąć. Usunięcie kolekcji zachowuje gry.
- **Filtry** uwzględniają źródło, stan, kolekcje, czas gry, funkcje, środowisko i dysk. Kilka wartości w jednej grupie oznacza dowolną z nich. Różne grupy muszą być spełnione jednocześnie. Znaczniki pod paskiem pozwalają zdjąć pojedyncze warunki.
- W statystykach WineRift liczy własne sesje, a czas raportowany przez Steam pokazuje osobno. Kreska oznacza brak danych. Filtry funkcji obejmują też wykryte instalacje ReShade i gry dodane do listy do transmisji.

## Instalacja gry

**Pakiety beta.5 (DEB i AppImage)** korzystają z klienta Steam. Połącz [konto](#konto), wybierz grę i kliknij **Zainstaluj**. Potwierdź instalację w kliencie. Pobieranie przez WineRift Native i sprawdzanie rozmiaru w SteamCMD.net są dostępne tylko w wersji z pełnymi integracjami.

W wersji ze źródeł na Linuksie x86-64 połącz [konto Steam](#konto) i wybierz **Steam → Do instalacji**. Kliknij **Zainstaluj** na okładce, w menu gry lub na stronie gry. Dostępne są dwa sposoby instalacji.

**WineRift Native** pobiera pliki do własnego folderu. Do pobierania wystarczy konto z licencją na grę. Wymagania przy uruchamianiu zależą od gry. Jeśli potrzebuje działającego klienta, po instalacji możesz włączyć **Steam w tle**.

1. Wybierz **Windows · Proton** lub **Linux** zgodnie z wersjami dostępnymi dla gry. Wersja Windows wymaga Protona do gry. Przed potwierdzeniem sprawdź wartości **Po instalacji**, **Do pobrania** i **Wolne miejsce**. Jeśli wybrana wersja może się nie zmieścić, WineRift pokaże ostrzeżenie. Przyciskiem **Zmień** wybierzesz folder na innym dysku. Przy wznawianiu wartość **Pełne pobranie** obejmuje też już pobrane pliki.
2. Kliknij **Zainstaluj**. Przy pierwszym użyciu WineRift pobierze [DepotDownloader 3.4.0 dla Linuksa x64](https://github.com/SteamRE/DepotDownloader/releases/tag/DepotDownloader_3.4.0) i sprawdzi sumy SHA-256 archiwum oraz programu. Narzędzie jest oddzielnym projektem na [licencji GPL-2.0](https://github.com/SteamRE/DepotDownloader/blob/DepotDownloader_3.4.0/LICENSE).
3. Przy pierwszym logowaniu otwórz Steam na telefonie i wybierz **Steam Guard**. Zeskanuj kod z okna WineRift, sprawdź prośbę i zatwierdź ją kontem z licencją na grę. Przy zaznaczonej opcji **Zapamiętaj logowanie do pobierania na tym komputerze** kolejne instalacje i wznowienia korzystają z zapisanej sesji, również po restarcie WineRift. Steam może poprosić o ponowne potwierdzenie, gdy sesja wygaśnie lub zostanie cofnięta.
4. **Pobieraj w tle** zwija panel do paska w prawym dolnym rogu okna. Kliknij go, aby wrócić do szczegółów. WineRift obsługuje jedną instalację Native naraz. **Anuluj pobieranie** zachowuje częściowo pobrane dane. Użyj **Wznów**, aby je sprawdzić i kontynuować pobieranie, albo wybierz ikonę kosza, aby usunąć nieukończoną instalację.
5. Po instalacji wybierz **Graj**. Gdy nie da się jednoznacznie wybrać programu, wskaż go w oknie ustawień gry. Wersja Linux uruchamia bezpośrednio wykonywalny plik ELF, a wersja Windows używa programu EXE i Protona. Uruchomienie odbywa się bez Firejail. Poziom obsługi funkcji Steam, w tym chmury i osiągnięć, zależy od gry. WineRift mierzy czas lokalnie.

**Zapomnij logowanie** znajdziesz w instalatorze oraz w **Ustawienia → Konto Steam**. Usuwa z tego komputera sesję pobierania. Biblioteka pozostaje połączona, gry i zapisy pozostają na dysku. Podczas instalacji zaczekaj na jej zakończenie lub anuluj pobieranie. Jeśli bezpieczny magazyn systemu jest niedostępny, WineRift pozwala zalogować się jednorazowo. [Jak przechowywane są dane](../PRIVACY.md#biblioteka-i-konto-steam).

**Steam w tle** włączysz po instalacji w ustawieniach uruchamiania wybranej gry Native. Jeżeli po kliknięciu **Graj** widzisz „Please launch from Steam client”, zaznacz tę opcję, kliknij **Zapisz** i ponów start. WineRift użyje otwartego klienta Steam w Linuksie albo poprosi standardową instalację systemową o cichy start. Steam może pokazać logowanie lub aktualizację. Gra korzysta z dotychczasowych plików i folderu Protona. Niektóre tytuły wymagają uruchamiania przez bibliotekę samego klienta. Opcja dotyczy lokalnej gry na PC.

**Postęp instalacji** uwzględnia rozmiary wszystkich pakietów z manifestów gry. Jeśli brakuje tych danych, panel pokazuje procent aktualnego pakietu. Na początku przygotowania narzędzia i podczas sprawdzania plików pasek może działać bez procentu. Pobranie samego narzędzia ma oddzielny wskaźnik.

**Na dysku** pokazuje szacowany rozmiar plików po rozpakowaniu wraz z wcześniej pobranymi danymi. WineRift szacuje prędkość i pozostały czas na podstawie zapisów instalatora na dysku. Szybkość połączenia sieciowego może być inna. Kreska oznacza, że brakuje danych do oszacowania wartości. Po pobraniu plików poczekaj na potwierdzenie instalacji.

Przy pierwszym uruchomieniu gry na Linuksa WineRift może nadać właścicielowi prawo uruchomienia wybranego pliku ELF. Starsze gry 32-bitowe mogą potrzebować bibliotek i386. WineRift uwzględnia również lokalne biblioteki w prywatnym podfolderze `steam-native/runtime/i386` profilu aplikacji wyłącznie przy uruchamianiu takich gier. Nie instaluje pakietów systemowych.

Pliki znajdują się w `WineRift Steam/<AppID>/game` w wybranym folderze. WineRift nie zmienia manifestów klienta. **Usuń grę** wymaga potwierdzenia i przenosi folder Native do kosza razem z zapisami w tym folderze. Oddzielny folder Protona pozostaje na dysku. Aby przejść z Native na instalację klienta, najpierw zabezpiecz zapisy i usuń kopię Native. Aktualizacje w kliencie dotyczą jego własnych instalacji.

**Klient Steam** przekazuje instalację zainstalowanemu klientowi. Wybierz tam dysk i potwierdź pobieranie. Jeśli przy pierwszym uruchomieniu Steam zgłosi brak połączenia, poczekaj na zalogowanie i ponów instalację. WineRift potwierdza instalację po odczytaniu lokalnego manifestu.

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

Kliknij **Ustawienia** na pasku z przyciskiem **Graj**. Gry zainstalowane przez **WineRift Native** domyślnie startują samodzielnie. Dla każdej z nich możesz osobno włączyć **Steam w tle**. Wersja Windows nadal używa wybranego Protona.

Dla gry Windows zainstalowanej przez **Klient Steam** możesz wybrać jeden z dwóch trybów.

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

Wybierz **Połącz ze Steam**. W publicznej konfiguracji Steam powinien wskazać domenę `steam.breathworklabs.com`. Loguj się tylko na stronie Steam. Potwierdź w ciągu 4 minut i wróć do aplikacji. WineRift odbierze wynik automatycznie. Jeśli przeglądarka korzysta z innego publicznego adresu IP niż aplikacja (np. przez VPN), początek logowania może się nie udać. Zacznij nową próbę w tej samej sieci.

W wersji ze źródeł bez skonfigurowanego serwera WineRift wykrywa instalacje na dyskach i korzysta z okładek dostępnych w kliencie Steam. Przycisk **Połącz ze Steam** jest nieaktywny. Gry, których nie ma na dyskach, pojawią się po uruchomieniu [usługi konta](../steam-service/README.md) i połączeniu widocznej biblioteki. Profil prywatny wyświetli instalacje lokalne, objaśnienie i link do ustawień prywatności. Przy czasowym braku sieci można użyć ostatniej kopii listy, jeśli użytkownik zezwolił na pamięć podręczną.

Po włączeniu pamięci podręcznej WineRift przy starcie używa kopii listy konta młodszej niż 6 godzin. Wybierz **Odśwież** przy koncie, żeby pobrać bieżącą listę. W wąskim oknie służy do tego ikona strzałek. Najedź na czas synchronizacji, żeby zobaczyć pełną datę. Przycisk **Rozłącz** z ikoną wtyczki wymaga potwierdzenia. W wersji ze źródeł ogłoszenia o grze również są ważne przez 6 godzin. Aby pobrać je wcześniej, kliknij **Odśwież** w zakładce **Aktualizacje**.

Klient Steam wykonuje polecenia na koncie, które jest aktualnie zalogowane w tym kliencie. Logowanie w przeglądarce nie zmienia konta klienta. Połączenie nie wymaga podawania WineRift hasła ani osobistego klucza API. Szczegóły przetwarzania danych opisano w [informacji o prywatności](../PRIVACY.md).

## Weryfikacja

```bash
npm run build
npm run lint
npm test
npm run test:ui -- steam steam-native steam-detail steam-tools
```

Test Steam uruchamia Electron w Xvfb z tymczasowym profilem, 5000 przykładowych tytułów i przechwyconymi linkami. Test strony gry korzysta z tymczasowych manifestów, plików i odpowiedzi testowych. Sprawdza także działanie bez sieci, odczyt czasu gry, pomiary, wybór i zapis dopasowań, zmianę gier w trakcie wyszukiwania i nawigację. Test narzędzi sprawdza między innymi oba sposoby uruchamiania z symulacją procesów, zapis i ponowienie po błędzie, konfigurację listy do transmisji i odtworzenie plików ReShade na danych testowych. Testy usługi wykorzystują lokalny HTTP i symulowane odpowiedzi Valve. Przed publicznym wydaniem potrzebny jest osobny test na rzeczywistym koncie, z serwerem projektu, publicznymi i prywatnymi szczegółami gier oraz instalacją w kliencie Steam.

## Oznaczenie źródła

Ikona Steam to uproszczona, konturowa wersja [znaku Steam firmy Valve](https://commons.wikimedia.org/wiki/File:Steam_icon_logo.svg). W menu źródeł ma 16 × 16 px i przyjmuje kolor aktywnej pozycji. Na okładkach mieści się w tym samym znaczniku 24 × 24 px co pozostałe źródła.
