# WineRift — instrukcja użytkownika

[Strona projektu](../README.pl.md)

WineRift łączy lokalne gry Windows z bibliotekami Steam, GOG i Epic Games na Linuksie. [Zainstaluj pakiet .deb lub AppImage](../packaging/INSTALL-PL.md), a następnie wybierz sklep w sekcji **Źródła** lub kliknij **Dodaj grę**.

Aby uruchomić wersję ze źródeł, po zainstalowaniu zależności użyj `npm start`. Polecenia `start:prototype` i `start:live` również korzystają z sandboxa Chromium. [Profil AppArmor i test sandboxa](SANDBOX.md).

Kod projektu udostępniany jest na [licencji MIT](../LICENSE). [Informacje o zależnościach](../THIRD_PARTY_NOTICES.txt) można odtworzyć poleceniem `node scripts/notices.cjs`. Do uruchomienia narzędzi użyj Node.js 24 i `npm ci`. W razie potrzeby zainstaluj binaria Electrona poleceniem `npx --no-install install-electron`.

## GOG i Epic Games

W sekcji **Źródła** wybierz sklep i połącz konto. [Instrukcja GOG i Epic Games](STORES.md) opisuje logowanie, pobieranie, aktualizacje, naprawę oraz usuwanie gier.

## Biblioteka Steam

W sekcji **Źródła** wybierz **Steam**. WineRift wykrywa gry zainstalowane przez klienta Steam bez logowania. Połącz konto w przeglądarce, żeby pobrać także listę dostępnych gier i czas gry. [Instrukcja Steam](STEAM.md) opisuje podłączanie konta, dwa sposoby uruchamiania, pomiar czasu, ReShade i transmisję przez Sunshine.

## Skróty, diagnostyka i aktualizacje

Kliknij prawym przyciskiem okładkę lub nazwę gry na pasku bocznym. Z menu możesz uruchomić grę, przejść do konfiguracji lub zapisów, zmienić ulubione oraz utworzyć skrót na pulpicie albo w menu aplikacji. Skrót uruchamia grę z bieżącą konfiguracją WineRift. Na GNOME może być konieczne wybranie **Zezwól na uruchamianie**. Po przeniesieniu AppImage lub zmianie nazwy gry ponownie wybierz utworzenie skrótu. WineRift aktualizuje własne skróty i chroni ręczne poprawki. Przy starszych skrótach bez sumy kontrolnej może poprosić o potwierdzenie.

Z tego samego menu otworzysz folder gry, prefix, zapisy lub logi w systemowym menedżerze plików. Jeśli WineRift zgłasza brak dysku, sprawdź pokazaną ścieżkę i po podłączeniu nośnika wróć do okna aplikacji. W przypadku starszych skryptów aplikacja odczytuje rozpoznane stałe ścieżki bez uruchamiania skryptu.

WineRift zapamiętuje rozmiar i pozycję okna przy zamykaniu. Jeśli używany wcześniej ekran jest niedostępny, okno otworzy się na głównym monitorze.

W **Ustawieniach → System i aktualizacje** możesz włączyć ikonę w zasobniku na czas gry, jeśli środowisko graficzne obsługuje takie ikony. **Diagnostyka komputera** odczytuje lokalne informacje o środowiskach i grafice. Szczegóły GPU i Vulkan mogą wymagać narzędzi `lspci` i `vulkaninfo`.

Przy starcie WineRift sprawdza wydania na GitHubie, jeśli od ostatniej próby minęły co najmniej 24 godziny. Gdy jest nowsza wersja, w prawym górnym rogu pojawia się powiadomienie z numerami obu wersji. Wybierz **Otwórz wydanie**, aby zobaczyć paczki w przeglądarce, albo **×**, aby zamknąć powiadomienie. Aktualizację instalujesz samodzielnie.

Wersję aplikacji i czas ostatniej próby sprawdzenia znajdziesz w sekcji **System i aktualizacje**. Automatyczne sprawdzanie wyłączysz w **Ustawieniach → System i aktualizacje**. Przycisk **Sprawdź aktualizacje WineRift** działa również po wyłączeniu tej opcji i po nieudanej próbie, np. w razie braku internetu.

Jeżeli gra zakończy się w tle i nie uda się utrwalić czasu sesji, WineRift otworzy okno z ostrzeżeniem. Zwolnij miejsce lub podłącz dysk i wybierz **Ponów zapis**. Do chwili zapisania wyniku usunięcie gry jest zablokowane. Gdy czas jest tylko w pamięci, wymuszenie zamknięcia aplikacji spowoduje utratę tego wyniku.

### Powtarzanie pomiarów biblioteki

W katalogu projektu wykonaj `npm run build`, a potem `npm run test:ui -- benchmark`. Potrzebujesz Xvfb i lokalnego Electrona. Pomiar otwiera osobny profil z fikcyjnymi wpisami WineRift, GOG, Epic i Steam. Nie musisz zamykać własnej biblioteki ani logować się do sklepów.

Wiersze `BENCHMARK` pokazują wyniki dla 170 i 600 gier w oknie 1280 × 720. `restoreMs` to mediana czasu od wyczyszczenia wyszukiwania do drugiej klatki interfejsu. `cards` i `sidebar` to liczby aktualnie utworzonych kafelków i wpisów paska bocznego. Porównuj kilka przebiegów na tym samym komputerze. Test sprawdza liczbę wyników i ograniczenie liczby elementów na ekranie, bez sztywnego limitu czasu zależnego od sprzętu.

## Pakiety Linux x86-64

[Instrukcja instalacji i usuwania](../packaging/INSTALL-PL.md) · [Budowanie i wyniki testów](PACKAGING.md)

Po `npm ci` polecenie `npm run package:linux` buduje pakiety .deb oraz AppImage w katalogu release. Dla Ubuntu z ograniczeniami AppArmor zalecany jest .deb. Pakiety są przeznaczone do testów lokalnych.

## Integracje zewnętrzne

[Prywatność i kontakt](../PRIVACY.md) · [Podpisywanie wydania](PACKAGING.md#rewizja-4-i-podpis)

W kreatorze unikaj katalogu `/var/tmp` dla instalatora, plików gry i konfiguracji. Firejail może ukryć go podczas uruchamiania.

W paczkach beta.5 połączysz Steam, GOG i Epic Games w ustawieniach kont. W sekcji integracji możesz włączyć tylko pamięć podręczną. Gry Steam instaluje klient Steam. Opis wyszukiwania metadanych, grafik, wiadomości i czasów HowLongToBeat poniżej dotyczy wersji ze źródeł.

Przy pierwszym uruchomieniu wszystkie przełączniki są wyłączone. Wybierz usługi i kliknij **Zapisz wybór**. Wrócisz do nich przez **Ustawienia → Integracje zewnętrzne**. **Wyłącz wszystkie** zapisuje wybór od razu.

- **Metadane Steam** wyszukują grę według tytułu i zapisują powiązanie z AppID.
- **Okładki Steam** pobierają grafiki automatycznie po zapisaniu wyboru. Wystarczy powiązanie ze Steam lub zapisany adres obrazu. Gry bez powiązania możesz dopasować po włączeniu metadanych.
- **Aktualizacje gier** pobierają ogłoszenia Steam według AppID.
- **HowLongToBeat** pozwala na ręczne i automatyczne wyszukiwanie według tytułu. Wyłączenie zachowuje wcześniejsze wyniki i link do serwisu.
- **Pamięć podręczna na dysku** zachowuje grafiki, ogłoszenia, listy gier i wyniki wyszukiwań między uruchomieniami. Przy starcie WineRift używa list kont młodszych niż 6 godzin. Ogłoszenia Steam są ważne przez 6 godzin, szczegóły gier i wyniki wyszukiwania przez 7 dni, a puste wyniki przez dobę. Po zmianie pliku EXE WineRift ponownie odczyta jego wersję. Aby od razu pobrać nowe dane, skorzystaj z przycisku odświeżania lub wybierz **Wyczyść pamięć podręczną**. Dopasowania Steam i HowLongToBeat, historia, ręcznie wpisane wersje i zapisy gier pozostają w bibliotece.

Zapytania trafiają bezpośrednio do usług, które widzą adres IP. Ustawienia dotyczą integracji biblioteki. Pobieranie środowisk, dodatków i instalatorów oraz dostęp gier do sieci są obsługiwane oddzielnie. [Prywatność](../PRIVACY.md).

Przycisk „Importuj gry Wine” dodaje wpisy z `~/.local/bin/gry-wine-menu`, nie zmieniając skryptów. W ustawieniach można wskazać plik EXE i powiązać grę z wynikami Steam. Dane są przechowywane lokalnie w katalogu danych aplikacji Electron; szablony profili są zapisywane lokalnie w magazynie interfejsu.

Na stronie gry dostępne są diagnostyka, ręczna korekta czasu, oficjalne wiadomości Steam, ręcznie wpisywana wersja oraz eksperymentalna integracja HowLongToBeat. Integracja HowLongToBeat jest nieoficjalna i może się zmienić lub odmówić dostępu; link do serwisu działa niezależnie. Przed udostępnieniem aplikacji należy zweryfikować warunki jej wykorzystania. Aplikacja nie zakłada, że wyświetlane wiadomości dotyczą dokładnie zainstalowanej edycji.

W zakładce **ReShade i presety** znajdziesz diagnostykę, instalację DXVK dla gier Wine z kreatora oraz naprawę skrótów i ścieżek. Dla nowych konfiguracji **Delete** otwiera menu, a **End** przełącza efekty. W istniejących grach wybierz **Skróty klawiszowe → Domyślne · Delete / End → Zapisz skróty**. W sekcji **Naprawa i kopia ustawień** możesz również poprawić ścieżki lub przywrócić kopię. Zamknij gry Wine, Proton i Firejail przed zmianami. [Instrukcja ReShade i DXVK](RESHade.md).

Czas gry jest oszacowaniem na podstawie grupy procesów i może być niepełny, jeśli gra zmieni grupę procesów lub aplikacja zostanie zamknięta podczas sesji. Można go poprawić ręcznie. Bezpieczne usuwanie plików jest konserwatywne i może wymagać uzupełnienia ścieżek również dla innych gier. Wszystkie te funkcje pozostają prototypowe; testy na fikcyjnych danych nie dowodzą poprawności każdej instalacji gry.

W menu **Biblioteka** pierwsza liczba oznacza zainstalowane gry, a druga wszystkie wpisy. Wyszukiwanie i filtry zmieniają liczniki nad listą. Nagłówek zachowuje liczby dla całej biblioteki. Ten sam tytuł z dwóch źródeł może mieć dwa wpisy.

**Ctrl+F** przenosi kursor do wyszukiwarki. Wpisz tytuł i naciśnij **↓**, żeby wybrać pierwszy wynik. Strzałkami przechodzisz między grami, **Page Up** i **Page Down** przenoszą o stronę, a **Home** i **End** wybierają pierwszy i ostatni wynik. **Enter** na okładce otwiera szczegóły. Po powrocie przyciskiem **Wstecz** WineRift odnajduje poprzednią grę również po zmianie szerokości okna.

Najedź na okładkę gry GOG lub Epic do zainstalowania albo wybierz ją klawiaturą. Jeśli sklep udostępnił dane, zobaczysz osobno rozmiar pobierania i przybliżoną ilość miejsca potrzebną po instalacji. Wybór innego języka lub dodatków może zmienić te wartości.

Po włączeniu okładek i pamięci podręcznej WineRift zapisuje grafiki Steam w lokalnym katalogu `image-cache`. Tło gry wczytuje po otwarciu szczegółów. Karty i filtry przez 30 sekund korzystają ze wspólnych wyników kontroli skryptów i ReShade. Po powrocie do okna lub ze szczegółów sprawdzają je ponownie przy następnym użyciu. Z opcją **Pamięć podręczna na dysku** aktualne wyniki są dostępne także po ponownym uruchomieniu.

Po zminimalizowaniu WineRift wstrzymuje okresowe odświeżanie widoków Steam i odbiorników Sunshine. Odkłada też kolejne sprawdzenia wersji i rozmiarów instalacji w bibliotece. Nadal obsługuje polecenia sparowanej konsoli, skróty pulpitu i pomiar czasu. Po przywróceniu okna odświeża listy.

## Dodawanie gry

Wybierz **Dodaj grę**, a następnie **Instalator EXE** lub **Istniejąca gra**. Wybierz plik albo wklej jego ścieżkę. WineRift podpowie nazwę gry na podstawie folderu lub nazwy pliku. Wpisaną przez Ciebie nazwę zachowa nawet po zmianie EXE. Przycisk **Użyj wykrytej nazwy** przywraca podpowiedź. Jeśli nazwy nie da się ustalić, wpisz ją przed rozpoczęciem instalacji.

### Okno instalatora

Po przygotowaniu środowiska WineRift czeka na okno instalatora. Gdy zostaniesz w kreatorze, instalator pojawi się nad nim. Jeśli okno zniknie za innym programem lub je zminimalizujesz, kliknij **Pokaż instalator**. Przycisk przywołuje też bieżące pytanie instalatora, na przykład wybór języka.

Wykrywanie okien wymaga X11 lub XWayland oraz programów `wmctrl`, `xprop` i `xwininfo`. Jeśli wykrywanie jest niedostępne, przełącz okna skrótem **Alt + Tab**.

## Powrót do instalacji po restarcie

Otwórz **Dodaj grę → Niedokończone instalacje → Wznów**. Sprawdź proponowany plik EXE i wybierz **Dodaj grę**. Kreator użyje przygotowanego prefixu. Po zapisie otworzy kartę gry. Jeśli odświeżenie widoku się nie powiedzie, kliknij **Odśwież bibliotekę**.

Jeśli aplikacja zamknęła się podczas pracy instalatora, sprawdź log i stan plików. Po przerwaniu wybierz EXE ręcznie, nawet jeśli kreator znalazł tylko jeden plik. Wznowienie prowadzi do wyboru EXE, więc instalator musi wcześniej zakończyć kopiowanie plików. Gdy dysk jest niedostępny, podłącz go i wybierz **Odśwież**. **Porzuć** usuwa zapis sesji z `wizard-installations.json` w katalogu danych aplikacji. Pliki gry i prefix pozostają na dysku. Lista obejmuje instalacje rozpoczęte w wersji z trwałym zapisem sesji.

## Test wznowienia

Po `npm run build` uruchom `xvfb-run -a node scripts/smoke-wizard.cjs`. Test wymaga lokalnego Electrona, Xvfb, wykrywanego Wine i obecności Firejail. Uruchamia Electron pięć razy w trybie deweloperskim z tymczasową biblioteką. Tworzenie prefixu i instalator są symulowane. W logu pojawią się celowe błędy odczytu biblioteki i dostępu do sieci. Wynik pozytywny zawiera `PASS install`, `PASS resume`, `PASS profiles` i `PASS verify`.

## Pierwszy start i naprawa EXE

Na karcie gry dodanej przez kreator wybierz **Pokaż ścieżki**. Aplikacja sprawdza pliki, katalogi i dostęp do wybranego środowiska. Ponawia tę kontrolę po kliknięciu **Graj**. Jeśli dysk był odłączony, po podłączeniu kliknij **Sprawdź ponownie**.

Przycisk **Zmień EXE i katalog roboczy** zapisuje wybrany plik i jego folder, zachowując dotychczasowy prefix. Przy grze dodanej przez instalator wybierz EXE wewnątrz katalogu tej instalacji. Jeśli pliki są dostępne, a gra nadal się zamyka, wybierz **Diagnostyka**, aby sprawdzić logi. Kontrola dostępności ścieżek nie ocenia zgodności gry z Wine ani Protonem.

## Profile i zależności

Wybierz **Karta gry → Ustawienia → Profile i zależności**. Rozwiń propozycję Wine lub Proton, przejrzyj ustawienia i kliknij **Zastosuj**. Możesz zmienić środowisko w obrębie tego samego rodzaju, ustawienia izolacji i sieci oraz wybrać składniki do sprawdzania. Propozycje mają włączony Firejail i wyłączoną sieć. Każda gra zachowuje swoje EXE, katalog roboczy, prywatny katalog Firejail i prefix. Gry uruchamiane własnym skryptem korzystają z ustawień tego skryptu.

**Zapisz ustawienia** tworzy własny szablon pod podaną nazwą. Możesz oznaczyć go jako sprawdzony w konkretnej grze. **Zapisz zmiany** zatwierdza konfigurację gry. Aby cofnąć ostatnią zmianę, wybierz **Przywróć poprzednie ustawienia uruchamiania** i zapisz zmiany. Kopia pozostaje w bibliotece po restarcie. Obejmuje ustawienia uruchamiania i listę zależności. Instalacje pakietów i pliki presetów mają osobne mechanizmy przywracania.

Karta gry pokazuje stan zaznaczonych składników. DXVK i ReShade mają osobną diagnostykę w zakładce grafiki. Przy Visual C++ i D3DX9 aplikacja odczytuje historię Winetricks. Brak potwierdzenia nie blokuje startu. Profile nie instalują pakietów automatycznie.

## Usuwanie gry

Na karcie gry kliknij **Usuń grę** obok **Ustawień**. Możesz też kliknąć prawym przyciskiem myszy okładkę lub nazwę gry na pasku bocznym i wybrać **Usuń grę**. Otworzy się okno z nazwą gry i opcjami usuwania.

Domyślnie usuwasz tylko wpis z biblioteki. Zaznacz katalog gry lub prefix Wine albo Proton, jeśli chcesz przenieść go do systemowego kosza. Sprawdź lokalizację zapisów gry i pliku EXE, ponieważ mogą znajdować się wewnątrz prefixu. Jeśli wybrany katalog zawiera drugi widoczny w oknie, zaznacz oba. Menedżer przeniesie wspólny katalog nadrzędny jeden raz.

Zamknij gry, Wine, Proton i Firejail przed przenoszeniem plików. Menedżer blokuje przenoszenie, gdy ścieżki innych gier są współdzielone lub nie można potwierdzić ich położenia. Przywracanie plików z kosza w Nemo nie przywraca wpisu w bibliotece.

Po kompilacji uruchom `xvfb-run -a node scripts/smoke-delete.cjs`. Test używa osobnej biblioteki, katalogu domowego i kosza. Komunikat o podmianie katalogu jest oczekiwanym wynikiem próby zmiany ścieżki podczas potwierdzania.

## Gotowa gra z katalogu domowego

W kreatorze wybierz istniejący EXE i wbudowany katalog `~/Games/Wine` albo lokalizację poza HOME. W oknie wyboru folderu wskaż katalog zawierający wyłącznie grę, razem z danymi i podkatalogami. Jeśli EXE jest w podfolderze `bin`, wybierz folder nadrzędny gry. Nie wskazuj całego katalogu pobierania.

Sprawdź rozmiar oraz ścieżki i wybierz **Kopiuj grę**. Kopia trafi do podkatalogu `game` w nowym katalogu konfiguracji. To jej używa menedżer. Zmiany i aktualizacje w oryginale nie synchronizują się z kopią. Foldery z dowiązaniami lub plikami specjalnymi są blokowane. Instalatory EXE i sam Proton nadal wymagają lokalizacji poza HOME.

## Wersje i aktualizacje

Otwórz **Karta gry → Aktualizacje**. Dave the Diver korzysta z numeru Steam zapisanego w Player.log przy ostatnim uruchomieniu, Timberborn z VersionNumbers.json. Starsze wpisy bez informacji o źródle oraz wersje wpisane ręcznie pozostają zachowane. Aby wznowić automatyczny odczyt, wybierz **Zmień wersję**, wyczyść pole i zapisz.

Menedżer sprawdza osiem ostatnich ogłoszeń Steam. Pokazuje najnowszy rozpoznany numer Windows z tej listy i porównuje zgodne formaty liczbowe. Gdy wydawca podaje tylko datę, numer buildu albo wersję eksperymentalną, wynik może pozostać nieustalony. **Odśwież** ponawia sprawdzenie. Bez sieci widoczny jest ostatni zapisany wynik z datą. Aktualizacje nie są instalowane automatycznie.

Przy lokalnej grze WineRift etykieta **Aktualizacja** oznacza, że numer z ogłoszenia wydawcy jest wyższy od lokalnego. Najedź na okładkę albo wybierz ją klawiaturą, aby pod tytułem zobaczyć oba numery, np. **1.0.0 → 2.0.0**. W GOG i Epic numer po prawej pochodzi z katalogu sklepu. Steam zarządza kolejką aktualizacji własnych instalacji.

Szczegóły i datę sprawdzenia lokalnej gry znajdziesz w **Aktualizacjach**. Po powrocie do biblioteki WineRift wykorzystuje przez 30 sekund wynik odczytu lokalnej wersji. Po włączeniu pamięci podręcznej na dysku korzysta przez sześć godzin z zapisanego wyniku Steam, a przy braku sieci zachowuje ostatni wynik. Brak etykiety może także oznaczać brak danych.

Manor Lords i Disciples: Domination mają osobne pliki wersji. ENDLESS Legend 2 zapisuje wersję w Player.log. Dla Manor Lords menedżer rozpoznaje ogłoszenia o przejściu na główną gałąź, a dla ENDLESS Legend 2 numer oznaczony jako wersja w opisie poprawki. Skrypty startowe są analizowane bez uruchamiania.

## Wybór Wine lub Protona

Lista w kreatorze pokazuje wspólne środowiska z systemu, /opt i bibliotek Steam. Przy dodawaniu gry kreator pomija prywatne kopie środowisk z katalogów innych gier. Już zapisane gry zachowują swoje ścieżki. Przy wznawianiu instalacji aplikacja nadal sprawdza dostępność wcześniej wybranej kopii.

Przy zamknięciu gry z Protonem w ciągu 15 sekund aplikacja sprawdza log pod kątem błędu ładowania biblioteki klienta Steam i braku miejsca. W razie wykrycia jednego z tych błędów pomija zapis czasu sesji.

## WineRift Android przez USB i Wi-Fi

W prawym górnym rogu biblioteki, obok **Streaming**, wskaźnik Androida pokazuje model wykrytego urządzenia i aktywne połączenia. W bibliotece na RP6 przy zegarze pojawia się wskaźnik połączenia z PC. Po rozłączeniu jego zmiana może potrwać kilkanaście sekund.

1. Podłącz jedno urządzenie przez USB, włącz debugowanie USB i zaakceptuj komputer na konsoli. Kliknij **Android** lub nazwę urządzenia na górnym pasku. Panel pokazuje wersję Androida i numer kompilacji WineRift. Jeśli obok nazwy widzisz **APK**, wybierz **Zainstaluj APK** albo **Aktualizuj APK**. Zakończ grę i poczekaj na zakończenie synchronizacji lub transferu. Odłącz kabel dopiero po potwierdzeniu instalacji.
2. Kliknij wskaźnik Androida na PC i wybierz **Sparuj Wi-Fi**. Gdy zapali się zielony wskaźnik Wi-Fi, możesz odłączyć USB. Połączenie działa w tej samej sieci lokalnej, przy otwartej bibliotece i włączonym ekranie RP6. Debugowanie bezprzewodowe pozostaje wyłączone.
3. Zamknij grę na obu urządzeniach. W szczegółach gry na PC otwórz **Android** obok przycisku ulubionych. Jeśli oba połączenia są aktywne, możesz wybrać **USB** lub **Wi-Fi**. Po zmianie połączenia ponownie porównaj zapisy.
4. Żeby cofnąć dostęp, wybierz wskaźnik PC na konsoli i **Usuń parowanie**. Opcja **Zapomnij** na PC usuwa lokalne dane połączenia. Plik `retroid-sync/wifi-pair.json` jest prywatny i nie powinien być udostępniany.

Do przesyłania gier, zmian nośnika i pobierania raportów potrzebujesz USB. Synchronizacja zapisów i czasu gry działa także przez Wi-Fi.

### Instalacja i aktualizacja APK

Panel korzysta z lokalnego pakietu debug dla ARM64 i Androida 8 lub nowszego. W projekcie WineRift Android po zbudowaniu `:app:assembleDebug` uruchom `./scripts/install-cli.sh` na PC. Skrypt przygotowuje narzędzie, APK i informację o wersji. Po zmianie wersji aplikacji PC zakończ ją również z zasobnika i otwórz ponownie. Samo podłączenie kabla nie instaluje aplikacji.

Przed wysłaniem pakietu WineRift ponownie sprawdza wybrane urządzenie, wersję i sumę kontrolną APK. Po instalacji sprawdza numer wersji oraz dostęp przez USB. Jeśli na konsoli jest nowsza wersja, panel nie proponuje obniżenia wersji. Przy niezgodnym podpisie użyj APK podpisanego tym samym kluczem. **Nie odinstalowuj WineRift ani nie czyść jego danych.** Grozi to utratą gier i zapisów również na karcie SD.

### Kopiowanie z PC

1. Kliknij prawym przyciskiem okładkę lub tytuł w lewym menu i wybierz **Kopiuj na Androida**. Możesz podłączyć kabel USB już po otwarciu okna.
2. Sprawdź rozmiar gry i wolne miejsce. Wybierz **Pamięć wewnętrzna** lub **Karta SD**. Rozwiń **Pliki z PC**, żeby sprawdzić katalog i plik EXE. Jeśli WineRift wykryje lokalny ReShade x64, możesz dołączyć preset.
3. Potwierdź przyciskiem **Kopiuj na Androida**. Po przerwaniu połączenia ponów kopiowanie na ten sam nośnik. WineRift sprawdzi przesłane pliki i wznowi transfer. Oryginał zostaje na PC. Gdy gra jest już zainstalowana, panel oferuje **Aktualizuj grę**.
4. Wybierz **Synchronizuj**, jeśli chcesz osobno porównać zapisy i czas gry.

WineRift obsługuje wpisy z EXE i rozpoznane skrypty Wine lub Proton z jednoznaczną ścieżką do gry. Kopiuje pliki gry dla Windows. Nie uruchamia skryptu i nie przenosi środowiska PC. Weryfikacja plików nie gwarantuje uruchomienia gry na Androidzie.

### Zarządzanie kopią na konsoli

- **Przenieś grę** przenosi istniejącą instalację między nośnikami konsoli. Po weryfikacji uruchom grę z nowego miejsca, sprawdź zapisy, wyjdź i odśwież panel PC. Dopiero wtedy można potwierdzić usunięcie poprzedniej kopii.
- **Synchronizuj** pokazuje zapis z PC i RP6, daty, rozmiary, skróty SHA-256 oraz nowe sesje. Przy konflikcie domyślne jest **Pomiń**. Strzałka wskazuje kierunek zapisu. Aby połączyć wyłącznie czas gry, pozostaw wszystkie różne pliki na **Pomiń** i naciśnij **Zastosuj synchronizację**. Ponowna synchronizacja nie dodaje ponownie znanych sesji.
- Na RP6 **X** otwiera ustawienia gry, a **Y** listę sesji. Wybierz sesję, aby zobaczyć szczegóły i zdarzenia lub zapisać ZIP na konsoli.
- **Pobierz raport** pobiera logi ostatniej sesji do katalogu `retroid-reports` obok biblioteki. Przejrzyj je przed udostępnieniem. Mogą zawierać ścieżki i dane z gry.

W **FF Resonance** opcja **Android → Synchronizuj** porównuje czas gry i numerowane zapisy postępu `GameSaveData<numer>.sav` z jednego konta Steam. Ustawienia grafiki i sterowania pozostają osobne. Jeśli na RP6 brakuje profilu Wine, pierwsze porównanie wykonaj przez USB. Kolejne mogą działać przez Wi-Fi. Różne konta lub kilka profili wstrzymują kopiowanie. Dla istniejącego wpisu ze skryptem Protona dostępne są synchronizacja i pobieranie raportów z konsoli. Sam skrypt nie jest uruchamiany podczas synchronizacji.

Przed nadpisaniem obie wersje są kopiowane do `retroid-sync/<gra>/history/<operacja>` obok pliku `library.json`. Podgląd rozpoznaje pliki bezpośrednio w folderach `SteamData`, `Saves` i `SaveGames` oraz powiązaną kopię Unity w Dave the Diver. Brak plików w podglądzie nie gwarantuje, że gra nie ma zapisów w innym miejscu. Odinstalowanie aplikacji na konsoli może usunąć również dane z karty SD.

W grze kliknij obie gałki **L3 + R3**, aby otworzyć lub zamknąć panel ReShade. **SELECT + L3** przełącza efekty. Android Wstecz otwiera menu WineRift.

## Streaming przez Sunshine i Moonlight

W prawym górnym rogu biblioteki na PC kliknij **Streaming**. Liczba obok ikony oznacza urządzenia z włączonym dostępem w Sunshine. Panel pokazuje stan komputera i wszystkie sparowane urządzenia, także te z wyłączonym dostępem. Nazwy pochodzą z parowań w Sunshine. Samo parowanie nie potwierdza obecności urządzenia w sieci.

Na odbiorniku otwórz Moonlight, wybierz komputer i kafelek **WineRift**. Przy pierwszym parowaniu wpisz PIN z Moonlight w Sunshine na PC. Kliknij **Odśwież** w panelu lub poczekaj do 15 sekund przy widocznej bibliotece. Możesz korzystać z Moonlight także bez WineRift Android. Osobny wskaźnik Androida informuje o połączeniu do przesyłania gier i synchronizacji.

W szczegółach lokalnej gry WineRift wybierz **Udostępnij**. Turkusowa ikona transmisji pojawi się w prawym górnym rogu okładki i przy tytule w lewym menu. W ulubionych grach znajdziesz ją pod gwiazdką. **Udostępniono** wyłącza udostępnianie. Kafelek **WineRift** w Sunshine udostępnia wybrane gry wszystkim sparowanym klientom Moonlight z włączonym dostępem. Zmiana listy gier nie wymaga restartu Sunshine.

W grze Steam wybierz **Streaming → Skonfiguruj uruchamianie**. Wskaż plik EXE i Protona, zapisz wybór i kliknij **Udostępnij**. Transmisja gier Steam wymaga tytułu działającego bez klienta i używa osobnego folderu Protona, wspólnego z bezpośrednim startem na komputerze. Nie tworzy dodatkowego profilu ReShade w grze. [Szczegóły](STEAM.md#streaming).

Na RP6 otwórz bibliotekę WineRift w tej samej sieci. Na komputerze zostaw otwarte WineRift i Sunshine. Karty z oznaczeniem **PC** mają przycisk **Graj z PC**. Gra działa na komputerze i tam zapisuje postęp. Czas sesji mierzy komputer. Po powrocie do biblioteki konsola pobierze nowy czas. Jeśli masz również instalację na RP6, przycisk **Graj** uruchamia ją lokalnie. Obie wersje pozostają na jednej karcie. Do porównania lokalnych zapisów nadal służy **Android → Synchronizuj**.

**Ekran i pad.** Każda gra uruchomiona przez **Graj z PC** dostaje ten sam wirtualny monitor przez Wayland i X11. Działa to także ze skryptami, które wyłączają X11 i korzystają z `WAYLAND_DISPLAY`. Własny skrypt powinien zachować adres ekranu przekazany przez WineRift. Wpisanie na stałe `wayland-0` lub `:0` może skierować grę na pulpit komputera.

WineRift czeka do trzech sekund na pad Sunshine, żeby gra mogła go wykryć już podczas startu. Po wznowieniu transmisji Wine może ponownie wykryć kontroler w izolacji Firejail. Jeśli tytuł sprawdza pady tylko raz, połącz kontroler z RP6 przed wyborem **Graj z PC**. Zwykłe uruchomienie na komputerze zachowuje dotychczasowe ustawienia.

**ReShade na ekranie OLED w lokalnych grach WineRift.** Przy starcie przez WineRift w Sunshine gra z lokalnym ReShade i dostępnym shaderem CAS otrzymuje osobny profil **WineRift-Stream**. Działa w nim tylko wyostrzanie CAS z siłą 1,0. Filtry kolorów Levels, DPX i Technicolor2 pozostają w profilu PC. Uruchomienie gry bezpośrednio z biblioteki na komputerze korzysta z dotychczasowego presetu. Wznowienie trwającej gry w Moonlight zachowuje profil wybrany przy starcie.

Profil transmisji powstaje obok właściwego pliku EXE i jest odtwarzany przy każdym starcie z PC przez Sunshine. W podkatalogu **WineRift-Stream** znajdziesz konfigurację, preset i log ReShade. WineRift zachowuje własne ustawienia ścieżki bazowej użytkownika. Gdy nie rozpozna skryptu, biblioteki proxy lub katalogu z shaderami, pozostawia oryginalną konfigurację. Nie instaluje ReShade w grach bez tej nakładki.

Parowanie Moonlight z Sunshine i parowanie WineRift przez USB są niezależne. Pierwsze obsługuje obraz, dźwięk i sterowanie. Drugie pozwala wymieniać katalog, wybór gry i dane synchronizacji przez Wi-Fi. Katalog zawiera nazwę komputera, identyfikatory hosta i kafelka oraz tytuły, czas i miniatury wybranych gier. WineRift przechowuje wybór obok biblioteki w pliku `streaming.json`. Skrót Moonlight trafia do `sunshine.json`.

**Powrót do biblioteki.** Zapisz postęp w grze. Na RP6 użyj systemowego **Wstecz** albo przytrzymaj **L1 + R1**, dołóż **Start + Select** i puść wszystkie cztery przyciski. To rozłącza obraz. Jeśli Moonlight pokaże listę komputerów, naciśnij jeszcze raz **Wstecz**. Otwórz kartę gry w WineRift i poczekaj na połączenie Wi-Fi z PC.

- **Wznów** wraca do działającej gry.
- **Zakończ grę** prosi grę na komputerze o zamknięcie. W potwierdzeniu domyślnie wybrane jest **Anuluj**. Wybierz przyciskiem w prawo **Zakończ grę** i zatwierdź **A**. Po zakończeniu gry WineRift rozliczy czas, zakończy sesję Sunshine i zwolni utworzony dla niej ekran.
- Gdy gra nadal działa po 12 sekundach, wybierz **Wznów**, aby sprawdzić, czy czeka na zapis lub potwierdzenie wyjścia. **Wymuś zamknięcie** wymaga osobnej zgody i może spowodować utratę niezapisanego postępu.
- Jeśli wyjdziesz z gry przez jej własne menu, na karcie zobaczysz **Zakończ sesję**. Przycisk zamyka pozostawioną sesję Sunshine.

Sterowanie działa przez sparowane WineRift i dotyczy tylko aktualnej transmisji udostępnionej gry. Jeśli PC jest offline lub masz starszą konfigurację kafelka, po wyjściu z gry możesz zakończyć sesję bezpośrednio w Moonlight. Wybierz komputer, przytrzymaj **WineRift**, następnie wybierz **Quit Session** i potwierdź.

### Konfiguracja na tym komputerze

Polecenie `python3 -B scripts/install-sunshine.py --plan` wyświetla parametry kafelka WineRift bez zapisu ani połączenia z hostem. Istniejący kafelek obsługuje oba źródła gier.

Integracja jest przygotowana dla GNOME, głównego monitora G27Q20 na DP-3, wirtualnego Sunshine DP1 na DP-1 i Sunshine z Flatpaka. Skrypt zachowuje tryb głównego monitora. Po prawej uruchamia tymczasowo ekran 1920 × 1080 przy 60 Hz. Do wyboru ekranu używa gdctl, XWayland, xrandr, xwininfo, xdotool, SDL2 i Gamescope. Ścieżka lokalnego środowiska Electron to `/opt/wine-game-manager/wine-game-manager`.

Przed pierwszą konfiguracją lub aktualizacją kafelka włącz DP-1 skryptem `./scripts/sunshine-monitor.py wlacz`. W ustawieniach Sunshine wybierz DP-1. Jeżeli GNOME wyświetli wybór ekranu do przechwytywania, wskaż wirtualny monitor. Przy działającym Sunshine i zakończonych transmisjach uruchom `./scripts/install-sunshine.py`. Instalator zachowuje kopię listy aplikacji, dodaje kafelek lub aktualizuje jego poprzednią standardową wersję i ustawia uruchamianie WineRift przez XWayland. Po zmianie kafelka uruchom ponownie Sunshine i WineRift. Wyłącz ręcznie włączony ekran poleceniem `~/.local/bin/winerift-monitor wylacz`. Kolejne uruchomienia z biblioteki RP6 włączą go automatycznie. Do zwykłego zamykania okna gry służy pakiet `python3-xlib` na PC.

Instalator korzysta z systemowych programów `sway` i `swaymsg`. Gdy ich brakuje, pobiera pakiet Sway przez APT i umieszcza te dwa programy z informacją o licencji w `~/.local/lib/winerift/sway`. Potrzebne są też biblioteki pakietu i Xwayland. Środowisko działa tylko wewnątrz okna transmisji. Można je przygotować osobno poleceniem `./scripts/install-stream-runtime.sh`.

Na tym komputerze instalator dodaje do istniejącej usługi Flatpaka plik `~/.config/systemd/user/app-dev.lizardbyte.app.Sunshine.service.d/60-winerift-display.conf`. Przy starcie Sunshine włącza DP-1 na czas sprawdzania przechwytywania obrazu. Zwalnia ekran, gdy usługa odpowiada i żadna sesja go nie przejęła. Ekran włączony wcześniej ręcznie pozostaje aktywny. Aby wycofać tę zmianę, usuń tylko ten plik i wykonaj `systemctl --user daemon-reload`.

**Diagnostyka.** Sprawdź `~/.cache/winerift/sunshine.log`, log gry w WineRift i dziennik usługi `sunshine.service`. Polecenie `~/.local/bin/winerift-monitor status` pokaże położenie monitorów. Przy włączonym DP-1 polecenie `python3 electron/stream-game.py --check` sprawdzi widoczność ekranu dla SDL i obecność programów Sway. Przed startem gry WineRift sprawdza położenie okna Gamescope i prywatne ekrany. W logu zapisuje tryb ekranu, stan pada przy starcie oraz osobno wynik gry i Gamescope.

Jeżeli po zalogowaniu Moonlight zgłasza błąd 503, sprawdź, czy na PC pojawiło się systemowe pytanie o udostępnianie. Wybierz **DP-1, 1920 × 1080**. Monitor może być opisany jako Xiaomi 27″. Jeżeli zgoda wygasła, po zakończeniu transmisji uruchom `systemctl --user restart sunshine.service` i potwierdź wybór w GNOME.

Jeśli widzisz okno **Gamescope WSI Layer Error** z tekstem „Hooking has failed somewhere”, sprawdź, czy w logu gry pojawia się „Failed to connect to gamescope socket”. W takim przypadku Firejail może nie widzieć gniazda Gamescope. WineRift uruchamia gry z PC przez osobny ekran XWayland i wyłącza warstwę Gamescope WSI tylko w procesie gry oraz jego procesach potomnych. Po aktualizacji wystarczy ponownie uruchomić grę. Lokalny start z biblioteki PC zachowuje dotychczasowe ustawienia.

## Kopie zapisów gier

1. Otwórz **Karta gry → Zapisy → Pokaż pliki**. Sprawdź listę przed pierwszą kopią. Menedżer szuka typowych katalogów i rozszerzeń plików w profilach Wine i Protona oraz przy EXE. W przypadku skryptów odczytuje rozpoznane ścieżki bez uruchamiania skryptu.
2. Jeżeli czegoś brakuje, kliknij **Wybierz folder**. Wskaż katalog zawierający wyłącznie zapisy danej gry. Kopia obejmie też wszystkie zwykłe pliki w jego podkatalogach. Możesz wskazać jeden dodatkowy folder. **Odłącz folder** usuwa powiązanie bez kasowania plików.
3. Zamknij gry, Wine, Proton i Firejail. Wybierz **Utwórz kopię**. Sprawdź datę, liczbę plików i rozmiar w historii. Opcja **Sprawdź kopię** weryfikuje manifest, rozmiary i sumy kontrolne plików bez przywracania.
4. Aby wrócić do poprzedniego stanu, wybierz **Przywróć** obok kopii i potwierdź. Menedżer sprawdzi sumy SHA-256, zabezpieczy aktualnie wykryte zapisy i zastąpi pliki z kopii w pierwotnych lokalizacjach. Dodatkowe pliki, których nie ma w kopii, pozostaną na miejscu. Jeśli kopia zawierała ręcznie wskazany folder, musi być nadal podłączony.

Jeżeli aplikacja zamknie się podczas przywracania, zamknij gry i uruchom WineRift ponownie. Aplikacja wycofa niedokończoną podmianę plików lub posprząta po zakończonej operacji. Jeżeli zawartość plików zmieniła się poza aplikacją, odzyskiwanie się zatrzyma. Zachowaj wówczas kopię katalogu zapisów i dziennika w `save-backups` przed dalszymi zmianami.

**Przed usunięciem** menedżer automatycznie kopiuje wykryte pliki, gdy przenosisz katalog gry lub prefix do kosza. Błąd kopiowania zatrzymuje operację. Przy pustej liście zobaczysz ostrzeżenie o usuwaniu bez kopii. Samo usunięcie wpisu z biblioteki nie tworzy kopii.

**Po reinstalacji** dodaj grę do biblioteki, następnie otwórz **Ustawienia → Kopie zapisów wszystkich gier**. Wybierz grę docelową i kliknij **Przywróć do gry** przy odpowiedniej kopii. Przed potwierdzeniem porównaj ścieżki. Program najpierw zabezpieczy aktualne zapisy. Gdy starej kopii nie da się dopasować, wskaż wydzielony folder zapisów albo użyj **Otwórz folder** i sprawdź ścieżki w `manifest.json`. Skanowanie obejmuje również katalog projektu Unreal z `Saved/SaveGames` przy rozpoznanym pliku Shipping.

Przy zmianie Wine na Proton lub odwrotnie najpierw uruchom grę i zamknij ją, aby utworzyć profil docelowy. WineRift dopasuje katalog `steamuser` lub profil użytkownika Wine. Jeżeli korzystasz z ręcznie wskazanego folderu, wybierz także folder docelowy w nowej grze.

**Miejsce na dysku** na dole zakładki **Przegląd** pokazuje ostatni pomiar dla wybranej gry. Przy jednej kategorii widzisz tylko nagłówek z rozmiarem i przyciskiem **Odśwież**. Najedź na rozmiar, aby zobaczyć nazwę kategorii i datę pomiaru. Pierwszy pomiar zaczyna się, gdy sekcja pojawi się na ekranie. Wynik i data pozostają zapisane lokalnie po zamknięciu aplikacji. Po zmianie plików, zapisów lub modów wybierz **Odśwież**. Zmiana ścieżki instalacji, EXE, skryptu lub prefixu w bibliotece powoduje nowy pomiar przy kolejnym wyświetleniu sekcji.

Jeśli gra jest zainstalowana w prefixie, ich łączny rozmiar znajdziesz pod nazwą **Gra i prefix**. Przy istniejącym EXE bez wskazanego katalogu instalacji **Folder EXE** oznacza rozmiar folderu zawierającego program. Może nie uwzględniać danych z sąsiednich katalogów. Pasek pokazuje udział poszczególnych składników w zajętym miejscu. Kopie zapisów, mody, sesje modów i kopie DXVK są wyszczególnione, gdy aplikacja rozpoznaje ich lokalizacje.

W **Ustawieniach → Miejsce na dysku** zobaczysz sumę ostatnich pomiarów, podział według punktów montowania i gry od największej. Kreska oznacza brak pomiaru. **Odśwież pomiary gier** mierzy gry po kolei. **Przerwij** kończy pracę po bieżącej grze. Jeśli dysk jest niedostępny, pozostaje poprzedni wynik. Dla starszego pomiaru bez informacji o dysku wybierz odświeżenie. Suma uwzględnia pomiary poszczególnych gier, więc współdzielone pliki mogą zostać policzone wielokrotnie.

W bibliotece wybierz sortowanie **Najwięcej miejsca na dysku**. Sortowanie korzysta wyłącznie z zapamiętanych rozmiarów. Gry bez pomiaru znajdziesz na końcu. Po zmianach modów, zapisów lub DXVK WineRift może oznaczyć wynik jako nieaktualny. Odśwież wybraną grę w **Przeglądzie**.

**Historia biblioteki** w ustawieniach zawiera do pięciu poprzednich wersji biblioteki, w tym ścieżki, ustawienia i czas gry. Przed zatwierdzeniem zobaczysz liczbę dodanych, usuniętych i zmienionych wpisów wraz z przykładami. Przywrócenie nie odtwarza usuniętych plików gry. W sekcji **Miejsce na dysku** wybierz **Sprawdź zajęte miejsce**. Do kosza można przenieść wybraną kopię zapisów, pozostałości zakończonej sesji modów lub kopię aktualizacji DXVK. Podstawowa kopia DXVK jest chroniona.

**Zmiana katalogu gry** wymaga potwierdzenia w zakładce Mody. Sprawdź obie ścieżki przed użyciem **Przypisz mody do nowego katalogu**. Przy zmianie katalogu nowych instalacji w ustawieniach wybierz lokalizację poza katalogiem domowym dla WineHQ i kopii Protona. Istniejące gry pozostają w dotychczasowych lokalizacjach.

**Zamknięcie okna** podczas gry pozostawia pomiar czasu w tle. Przy awarii i zakończeniu gry przed ponownym uruchomieniem aplikacji WineRift może odzyskać czas do ostatniego potwierdzonego pomiaru, zapisywanego co około 15 sekund. Ręczne zatrzymanie licznika ma pierwszeństwo.

Kopie znajdują się w `save-backups` w katalogu danych aplikacji, domyślnie `~/.config/wine-game-manager/save-backups`. To kopie lokalne, bez synchronizacji z chmurą. Wykrywanie może pominąć nietypowe ścieżki, zapisy w rejestrze i pliki za dowiązaniami. Może też objąć ustawienia oraz zapisy innych gier ze wspólnego prefixu. Zawsze sprawdź listę plików.

Testy kopii na danych tymczasowych uruchom po kompilacji. Polecenie `xvfb-run -a node scripts/smoke-saves.cjs` wymaga Wine pod ścieżką `/usr/local/bin/wine` i Firejail. Polecenie `xvfb-run -a node scripts/smoke-delete.cjs` obejmuje historię w ustawieniach oraz celową symulację braku miejsca przed usuwaniem.

## Wersje Wine i Protona

W **Ustawieniach → Wine & Proton** rozwiń **Dostępne środowiska**, aby zobaczyć ścieżki. Wspólne instalacje trafiają do `.runtimes` w katalogu gier. Zmienna `WGM_GAMES_ROOT` pozwala wskazać bezwzględną ścieżkę poza HOME widoczną dla Firejail. Zmianę wersji dla gry zapisz osobno w jej ustawieniach.

- **WineHQ → Sprawdź wersje** pobiera katalog dla Ubuntu 26.04 amd64. Wybierz **Zainstaluj** przy wybranym wydaniu. Aplikacja sprawdza podpis indeksu i sumę SHA-256 pakietu, po czym rozpakowuje go bez uprawnień administratora. Starsze wydania pozostają dostępne. Wymagane są gpg, gpgv, dpkg-deb i systemowe biblioteki potrzebne Wine.
- **Steam** obsługuje Proton Experimental, 10.0 i 9.0. Zamknij gry i Wine. Przed weryfikacją wybierz **Zachowaj kopię**, aby zachować dostęp do konkretnego wydania oznaczonego numerem kompilacji. **Sprawdź w Steam** zleca weryfikację plików. O pobraniu aktualizacji decyduje Steam. Przy instalacji wybierz bibliotekę poza katalogiem domowym ze względu na izolację Firejail. Po zakończeniu kliknij **Odśwież**.
- Kopia Protona obejmuje samo narzędzie. Przed zmianą wersji wykonaj osobną kopię zapisów gry.

## Aktualizacje DXVK

Wybierz grę z kreatora Wine i otwórz **ReShade i presety → DXVK → Sprawdź aktualizacje DXVK**. Aplikacja na żądanie porównuje wykrytą wersję z najnowszym stabilnym wydaniem w repozytorium doitsujin/dxvk. Przycisk aktualizacji pojawia się, gdy obie biblioteki w system32 mają zgodną wersję, dostępne są Wine, Firejail i Winetricks, a GitHub podaje sumę SHA-256 pakietu.

Zamknij gry i Wine przed zmianą. Po potwierdzeniu aplikacja sprawdza wydanie ponownie, weryfikuje pakiet i zapisuje kopię w katalogu prywatnym gry. **Cofnij aktualizację DXVK** przywraca kolejno wcześniejsze wersje, również bez internetu. Po cofnięciu wszystkich aktualizacji można użyć **Cofnij instalację DXVK**, jeśli zachowała się kopia sprzed instalacji. Każda kopia zajmuje dodatkowe miejsce do czasu przywrócenia.

W grach Proton wersję DXVK zmieniasz razem z Protonem. Aplikacja nie podmienia bibliotek w jego prefixie.

## Opcjonalna instalacja przez Winetricks

Dla gry Wine z kreatora z osobnym prefixem i włączonym Firejail otwórz **Ustawienia gry → Profile i zależności → Opcjonalna instalacja przez Winetricks**. Jeśli zmieniasz ścieżki lub Wine, najpierw zapisz te ustawienia. Zamknij gry i procesy Wine. Wybierz Visual C++ 2015–2022, Visual C++ 2013 lub DirectX 9 (D3DX9). Po kliknięciu **Zainstaluj** sprawdź nazwę gry i prefix w oknie potwierdzenia.

Aplikacja pobiera pliki z Microsoft, weryfikuje SHA-256 i uruchamia Winetricks bez sieci w Firejail. Tymczasowa kopia Winetricks uwzględnia sumy pobieranych wydań. Skrypt systemowy pozostaje bez zmian. Aplikacja sprawdza dokładną nazwę pakietu w historii Winetricks. Instalatory gier mogą dostarczyć biblioteki bez takiego wpisu. Jeśli gra działa, nie musisz nic doinstalowywać.

Instalacja zmienia zapisany prefix od razu. Cofnięcie profilu nie cofa instalacji. Zaznaczenie składników do sprawdzania, zapis profilu i dodanie gry nie uruchamiają tej funkcji.

## Analiza ostatniego uruchomienia

Na karcie gry w **Przeglądzie** pojawia się wskazówka tylko wtedy, gdy aplikacja rozpozna konkretny problem. W zakładce **Diagnostyka** rozwiń fragment logu, żeby sprawdzić podstawę sugestii. **Odśwież** ponownie odczytuje pliki. Analiza odbywa się lokalnie. Nie instaluje pakietów ani nie zmienia profilu.

Aplikacja analizuje ostatnie 64 KiB logu uruchamiania, aktualny log ReShade i, w przypadku obsługiwanych skryptów, końcówkę ich bieżącego game.log. Dla nowych sesji zapisuje czas uruchomienia, długość sesji, kod lub sygnał zakończenia i skrót konfiguracji obok logu. Po zmianie środowiska uruchom grę ponownie. Starsze sesje bez tych danych nie pozwalają ocenić czasu do wystąpienia błędu.

- Błąd DXGI razem z nieudaną próbą utworzenia tekstury i brakiem skompilowanych efektów może wskazywać na problem z ReShade. Instalacja DXVK jest proponowana tylko dla obsługiwanych prefixów Wine bez wykrytego DXVK.
- Komunikaty Wine o brakujących bibliotekach mogą wskazać Visual C++ 2013, Visual C++ 2015–2022, D3DX9 lub D3DCompiler 43. Przed użyciem Winetricks sprawdź, czy potrzebnego instalatora nie ma w katalogu gry.
- **Braid z GOG** w 32-bitowej wersji gry uruchamianej przez Wine w profilu z kreatora może kończyć pracę z błędem kompilacji efektów DirectX 9. Przy starcie WineRift sprawdza, czy w folderze gry jest biblioteka `d3dcompiler_43.dll`. Jeśli jej brakuje, szuka w lokalnych bibliotekach Steam pakietu DirectX z czerwca 2010 r. i używa `cabextract`. Sprawdza sumy SHA-256 pakietu i pliku DLL, zachowuje istniejące pliki i stosuje ustawienie tylko podczas uruchamiania tej gry. Jeśli nie ma pakietu, po rozpoznaniu błędu otwórz **Diagnostykę** i sprawdź opcję instalacji D3DCompiler 43 przez Winetricks. Błąd E5017 z końcowym komunikatem o nieudanej inicjalizacji efektów w pierwszych 30 sekundach wyklucza próbę z pomiaru czasu gry.
  - Przy pełnym ekranie WineRift przekazuje grze rozdzielczość głównego monitora 16∶9 od 1280 × 720 do 3840 × 2160. Dla transmisji Sunshine dobiera 1920 × 1080. Własne parametry gry `-windowed`, `-width`, `-height` lub `-half` mają pierwszeństwo. Wybrany automatycznie tryb znajdziesz w dzienniku uruchomienia.
- Pozostałe wskazówki dotyczą m.in. błędów Vulkan, kompilacji shaderów, prefixu Wine i szybkiego zakończenia z błędem. Brak rozpoznanych problemów nie gwarantuje poprawnego działania gry.

## Licznik FPS

Otwórz kartę gry i kliknij **Ustawienia** obok przycisku ulubionych. Zaznacz **Pokaż FPS** nad sekcją **Środowisko uruchamiania**, kliknij **Zapisz zmiany** i uruchom grę ponownie. W lewym górnym rogu pojawi się sama liczba FPS. Domyślny skrót MangoHud do ukrycia i pokazania licznika to prawy Shift + F12.

Ustawienie jest domyślnie wyłączone i zapisywane osobno dla każdej gry. Menedżer korzysta z systemowego MangoHud. W grach z własnym skryptem włącza tylko warstwę Vulkan, a skrypt może zmienić zmienne środowiskowe. Brak programu /usr/bin/mangohud nie blokuje uruchomienia gry.

## Sortowanie biblioteki

Wybór nad okładkami zmienia kolejność gier w siatce i na pasku bocznym. Aplikacja pamięta ustawienie. Najdłuższy czas gry lub najnowsza data uruchomienia trafiają na początek. Gry bez daty są na końcu. Tryb aktualizacji pokazuje najpierw gry oznaczone na okładce jako „Nowsza wersja”. Domyślna kolejność przywraca układ zapisany w bibliotece.

## Statystyki i historia sesji

Otwórz „Statystyki” na pasku bocznym dla całej biblioteki lub w zakładkach konkretnej gry. Kliknięcie tytułu w rankingu albo historii otwiera jej statystyki.

„Cały okres” uwzględnia dotychczasowy licznik i ręczne korekty czasu. Średnia, rekord i historia obejmują tylko zapisane sesje. Widoki 7 i 30 dni obejmują dzień bieżący i przypisują całą sesję do lokalnej daty rozpoczęcia, także gdy kończy się po północy.

**Zakończ pomiar** zatrzymuje licznik. Gra nadal działa, a przycisk **Wymuś zatrzymanie** pozostaje dostępny. Czas do chwili zatrzymania licznika zapisze się po wyjściu z gry.

Menedżer zapisuje czas rozpoczęcia i długość rozgrywki w pliku biblioteki po zakończeniu wiarygodnie zmierzonej sesji trwającej co najmniej 2 sekundy. Starsze liczniki nie są zamieniane na fikcyjne sesje. Usunięcie gry z biblioteki usuwa także jej historię.

## Mody (beta)

W grze dodanej przez kreator z Firejail otwórz **Mody** i zrób kopię zapisów. Przeciągnij ZIP lub folder z zaufanego źródła, sprawdź ścieżki i wybierz **Dodaj i włącz**. Przy konflikcie wygrywa ostatni włączony mod na liście. **Graj bez modów** pomija zestaw na jeden start.

Jeśli gra zapisuje postęp w instalacji, sprawdź zakładkę kopii zapisów. WineRift udostępnia grze z modami te same foldery zapisów, np. `Saves`, co przy zwykłym starcie. Dla niestandardowej lokalizacji użyj opcji **Wybierz folder** i wskaż istniejący podkatalog przeznaczony wyłącznie na zapisy. Przy konflikcie z modem lub wykryciu luźnych zapisów poza tymi folderami wybierz **Graj bez modów**. Pozostałe zmiany w instalacji trafiają do sekcji **Zmiany pozostawione przez grę** i nie przechodzą automatycznie do następnej sesji.

Jeżeli podczas pierwszej sesji z modami gra utworzyła zapisy w swojej instalacji, sprawdź **Mody → Zmiany pozostawione przez grę**. Gwiazdka oznacza prawdopodobny zapis. WineRift porównuje też zawartość plików o tej samej nazwie i ostrzega przed wyrzuceniem sesji z różniącymi się zapisami. Wersja w sesji może być starsza od tej w grze. Przy zamkniętej grze wybierz **Przywróć** przy pliku i sprawdź ścieżkę. Przed zastąpieniem rozpoznanego zapisu powstaje kopia. Pozostałe obsługiwane pliki można odzyskać tylko w wolne miejsce. Lista obejmuje do 500 plików na sesję. Kliknięcie daty otwiera cały katalog zmian.

Import wymaga Python 3, a uruchomienie z modami wymaga Bubblewrap z obsługą OverlayFS. Beta obsługuje zasoby, np. tekstury i paczki PAK. Odrzuca DLL, EXE i skrypty. Nie sprawdza zawartości wewnętrznej PAK. Gry uruchamiane z zewnętrznych skryptów pozostają poza obsługą modów. [Wyniki testów i ograniczenia](MODS.md).
