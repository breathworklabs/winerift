# Prywatność WineRift

**Kontakt do autora** — BartSo, hello@breathworklabs.com.

Biblioteka, ścieżki gier, historia sesji, ustawienia, logi i dopasowania tytułów są przechowywane na Twoim komputerze. Domyślna lokalizacja danych programu to `~/.config/wine-game-manager`. Gry, prefiksy i kopie zapisów mogą znajdować się również na innych dyskach. Kraj przechowywania danych lokalnych zależy od lokalizacji Twojego urządzenia i wybranych nośników. Odczyt lokalnych instalacji Steam działa bez połączenia z kontem.

Przy zmianach biblioteki aplikacja przechowuje lokalnie do pięciu poprzednich wersji w katalogu `library-history`. Mogą zawierać usunięte wpisy, ścieżki i historię gry. Przy odzyskiwaniu uszkodzony plik zachowuje się osobno pod nazwą zaczynającą się od `damaged-`. Kopie zapisów gier są przechowywane oddzielnie. Elementy przeniesione do kosza mogą nadal zajmować miejsce do czasu jego opróżnienia.

W katalogu `disk-usage` aplikacja przechowuje ostatni pomiar zajętego miejsca dla poszczególnych gier. Plik zawiera datę, rozmiary według kategorii i punktów montowania dysków, skrót konfiguracji ścieżek oraz znacznik zmian. W pliku `window-state.json` WineRift zapamiętuje położenie, rozmiar i stan maksymalizacji okna. Podczas przywracania zapisów w katalogu `save-backups` powstaje tymczasowy dziennik zawierający ścieżki i sumy kontrolne plików. Po zakończeniu operacji lub jej wycofaniu aplikacja usuwa dziennik.

## Konta GOG i Epic Games

Po wybraniu połączenia aplikacja pobiera z GitHuba Legendary lub gogdl. Sklep obsługuje logowanie w przeglądarce. WineRift przekazuje wklejony jednorazowy kod narzędziu sklepu. Konto i synchronizacja nie wymagają serwera WineRift. GitHub, sklepy, usługi narzędzi i serwery dystrybucji widzą adres IP. Sklep otrzymuje dane autoryzacji, identyfikatory konta, gier i wybranych pakietów. Po połączeniu aplikacja pobiera listę i grafiki tego sklepu niezależnie od ustawienia okładek Steam.

Trwała sesja używa magazynu kluczy systemu przez Electron. Przy niedostępnym magazynie sesja działa do zamknięcia aplikacji. Na czas działania narzędzia dane sesji trafiają do prywatnego katalogu w /dev/shm. Przy starcie online Epic przekazuje grze krótkotrwałe parametry uwierzytelnienia i w razie potrzeby plik potwierdzenia zakupu. Argumenty procesu mogą być widoczne lokalnie. Nie publikuj zrzutów procesów ani adresu zwrotnego logowania. Awaria może pozostawić pliki tymczasowe.

Opcja pamięci podręcznej steruje zapisem listy gier i szczegółów przypisanych do konta. Po jej włączeniu WineRift zapisuje w katalogu `details` sklepu wersję, dostępne języki, liczbę posiadanych dodatków i szacunki rozmiaru. Nazwę pliku tworzy ze skrótu identyfikatorów konta i gry. Rozłączenie konta lub wyłączenie pamięci podręcznej usuwa kopię listy i szczegóły. WineRift automatycznie zapisuje okładki GOG i Epic w katalogach `stores/gog/art` i `stores/epic/art`. Pozostają na dysku po rozłączeniu konta. Dla widocznych gier WineRift może odpytać sklep o rozmiar instalacji i pobierania. Przy wyłączonej pamięci podręcznej nadal zapisuje w katalogu `sizes` szacunki rozmiarów podstawowej gry, języki i wersję. Z szacunków korzysta do 7 dni. Przycisk **Wyczyść pamięć podręczną** usuwa pobrane okładki sklepów i szacunki. Narzędzia zachowują też własne metadane, manifesty oraz części pobrań. Rozłączenie usuwa lokalną sesję i kopię katalogu konta. Pozostają instalacje, wpisy kolejki, profile gry, kopie zapisów, historia i kolekcje. Rozłączenie nie wylogowuje przeglądarki. Zapisy nie są automatycznie przesyłane przez WineRift do sklepów.

## Diagnostyka i wersja aplikacji

Diagnostyka komputera działa lokalnie. Domyślnie przy uruchomieniu aplikacja pobiera listę wydań projektu z `api.github.com` najwyżej raz na 24 godziny. W katalogu danych aplikacji zapisuje czas ostatniej próby. Automatyczne sprawdzanie możesz wyłączyć w **Ustawieniach → System i aktualizacje**. Przycisk **Sprawdź aktualizacje WineRift** pozwala w dowolnej chwili wykonać to samo zapytanie ręcznie. GitHub widzi adres IP i nagłówki żądania, w tym nazwę WineRift. Aplikacja porównuje wersje lokalnie. Nie wysyła biblioteki, ścieżek, wyników diagnostyki ani numeru zainstalowanej wersji. Wybranie **Otwórz wydanie** otwiera stronę wydania GitHub w przeglądarce.

Skrót zapisany na pulpicie lub w menu aplikacji zawiera nazwę gry, ścieżkę programu i identyfikator utworzony na podstawie wpisu w bibliotece.

## Biblioteka i konto Steam

Aplikacja odczytuje lokalne foldery bibliotek, manifesty instalacji i grafiki klienta Steam. Z lokalnych plików `appinfo` odczytuje informacje o pakietach gier, aby oszacować ich rozmiar przed instalacją. Zachowuje własne kolekcje, identyfikatory ulubionych i ustawienia widoku w lokalnym profilu. W trybie **Klient Steam** instalację, pobieranie, usuwanie i domyślny start gry wykonuje klient Steam na komputerze użytkownika. Konto wybrane w kliencie może różnić się od tego połączonego z WineRift.

W wersji ze źródeł po rozpoczęciu instalacji **WineRift Native** aplikacja pobiera z GitHuba [DepotDownloader](https://github.com/SteamRE/DepotDownloader), jeśli brakuje zweryfikowanej wersji programu. Uruchamia go lokalnie z identyfikatorem gry, platformą i docelowym folderem. Narzędzie komunikuje się ze Steam i serwerami pobierania. Logowanie do pobierania jest niezależne od połączenia biblioteki. WineRift wyświetla kod QR tylko w oknie instalacji. Nie zachowuje kodu ani hasła i nie przekazuje danych logowania do pobierania serwerowi biblioteki. Nie udostępniaj zrzutów ekranu z kodem.

Opcja **Zapamiętaj logowanie do pobierania na tym komputerze** jest domyślnie zaznaczona, gdy system udostępnia bezpieczny magazyn kluczy i tymczasowy katalog w pamięci. WineRift zapisuje identyfikator połączonego konta oraz profil narzędzia z nazwą logowania i tokenem sesji Steam w zaszyfrowanym pliku `steam-download-session.bin`. Klucz chroni systemowy magazyn kluczy. Podczas kolejnego pobierania aplikacja odtwarza profil w prywatnym katalogu tymczasowym na tmpfs, a po zakończeniu pracy narzędzia usuwa katalog. Nazwa logowania może być widoczna lokalnie w argumentach procesu. Token pozostaje poza argumentami. Bez obsługi bezpiecznego zapisu lub po odznaczeniu opcji kolejne pobranie wymaga kodu QR.

**Zapomnij logowanie** w ustawieniach konta Steam lub w instalatorze usuwa lokalnie zapisaną sesję pobierania. Konto biblioteki pozostaje połączone. Rozłączenie konta w WineRift usuwa obie sesje z profilu. Te czynności nie wylogowują klienta Steam ani pozostałych urządzeń.

W trakcie pobierania WineRift lokalnie odczytuje rozmiary pakietów z manifestów gry i licznik zapisu procesu instalatora. Bieżąca prędkość i przewidywany czas pobierania pozostają w pamięci aplikacji.

Plik `steam-native.json` w profilu przechowuje informacje potrzebne do odnalezienia i wznowienia instalacji, w tym AppID, tytuł, folder, platformę, znacznik folderu oraz datę i rozmiar ukończonej instalacji. Zweryfikowane narzędzie znajduje się w `steam-native/tools`. Gry i pomocnicze dane pobierania pozostają w wybranym folderze po rozłączeniu konta. Usunięcie gry Native przenosi do kosza jej folder po potwierdzeniu. Gry linuksowe, podobnie jak programy uruchamiane bezpośrednio przez Proton, działają z uprawnieniami użytkownika bez Firejail.

Przy jednym wykrytym kliencie i jednym profilu Steam aplikacja może odczytać czas rozgrywki z lokalnego pliku **localconfig.vdf** dla zainstalowanych gier. Korzysta z tych czasów bez połączenia konta z WineRift. Nie importuje listy pozostałych tytułów z tego pliku. Po połączeniu konta korzysta z czasu udostępnionego przez Steam. Pomiar miejsca dla wyświetlanej gry obejmuje jej folder, dane Protona, shadery i pliki Warsztatu w tej bibliotece. Pomiary Steam pozostają w pamięci aplikacji.

Wybór trybu, pliku gry i wersji Protona pozostaje w `steam-launch.json`. Bezpośredni start gry Windows używa osobnego folderu `steam-direct/<AppID>` w profilu WineRift bez izolacji Firejail. W tym folderze mogą znaleźć się zapisy i ustawienia gry. Gra może sama nawiązać połączenie z siecią lub otworzyć Steam. Przy włączonej opcji **Steam w tle** dla gry Native WineRift sprawdza lokalnie proces klienta i jego kanał komunikacji, w razie potrzeby uruchamia klienta i przekazuje grze jej AppID. Steam może rejestrować czas gry na koncie zalogowanym w kliencie.

WineRift wykrywa sesje rozpoczęte w aplikacji na podstawie lokalnych procesów. Sprawdza m.in. ścieżkę programu, a dla Wine także katalog roboczy i początek wiersza poleceń użytkownika w `/proc`. Do identyfikacji programu używa najwyżej dwóch pierwszych argumentów. Nie utrwala ani nie wysyła wiersza poleceń. Plik `steam-sessions.json` zachowuje daty i długości sesji. Do rozliczenia przerwanej sesji aplikacja tymczasowo zapisuje też PID, identyfikator rozruchu systemu, czas startu procesu i czas ostatniego potwierdzenia.

Wykrywanie ReShade sprawdza lokalnie pliki w katalogu gry. Panel odczytuje konfigurację, informacje o presecie i log ReShade. Ręczny wybór EXE zostaje w `steam-effects.json`. Instalacja, zastosowanie presetu i przywrócenie kopii na żądanie użytkownika zmieniają pliki współdzielone z grą. Aplikacja nie edytuje opcji uruchamiania klienta Steam.

Panel **Streaming** odczytuje lokalnie listę sparowanych urządzeń z pliku `sunshine_state.json` w konfiguracji Sunshine (Flatpak lub instalacja natywna). Do interfejsu trafiają nazwy urządzeń i stan ich dostępu. Hasła, certyfikaty i identyfikatory parowań pozostają poza interfejsem. WineRift nie zapisuje kopii listy. Po skonfigurowaniu integracji sprawdza też obecność kafelka w `apps.json` i stan hosta przez lokalny adres `127.0.0.1:47989/serverinfo`. Panel nie skanuje sieci ani nie wysyła zapytań do odbiorników Moonlight.

Lista gier do transmisji w `streaming.json` zawiera identyfikatory wybranych gier i powiązania z konfiguracją uruchamiania. Bez konfiguracji Sunshine w profilu WineRift katalog do transmisji nie jest wysyłany. Po konfiguracji sparowany klient może uzyskać nazwę i identyfikator hosta, identyfikator kafelka, klucze i tytuły udostępnionych gier, ich lokalny czas i dostępne miniatury. Polecenia zamykania i wznawiania operują na identyfikatorze bieżącej sesji. W katalogu nie ma ścieżek do programów ani kluczy logowania Steam.

Synchronizacja jest opcjonalna. W lokalnej wersji bez skonfigurowanego serwera WineRift jest wyłączona. Po wybraniu **Połącz ze Steam** w skonfigurowanej wersji logowanie odbywa się w przeglądarce na stronie Steam. Po potwierdzeniu konta przeglądarka wraca do usługi WineRift przez HTTPS. Serwer odbiera potwierdzenie OpenID ze SteamID, sprawdza je u Valve i wydaje sesję aplikacji. Na jej żądanie pobiera listę widocznych gier wraz z czasem gry i datą ostatniej rozgrywki, jeśli są dostępne. Aplikacja nie otwiera lokalnego portu logowania. Serwer otrzymuje adres IP połączenia. Nie otrzymuje hasła Steam, kodów Steam Guard ani ścieżek instalacji. Ten kod serwera nie zapisuje biblioteki w bazie ani w logach. Dostawca hostingu może prowadzić osobne logi połączeń.

Publiczna usługa konta Steam (`steam.breathworklabs.com`, również pod adresem technicznym `steam-service-production.up.railway.app`) działa na platformie Railway w Amsterdamie (Holandia). Railway rejestruje metadane połączeń, w tym adres IP, ścieżkę żądania, czas i kod odpowiedzi. W aktualnym planie Hobby [Railway udostępnia logi z 7 dni](https://docs.railway.com/observability/logs). Lokalna usługa na `127.0.0.1` łączy się bezpośrednio z Valve i nie korzysta z Railway.

Podczas logowania usługa ustawia w przeglądarce tymczasowy plik cookie powiązany z jedną próbą. Wygasa po 4 minutach lub jest usuwany po poprawnym powrocie albo anulowaniu przez Steam. Przy otwieraniu strony usługa porównuje skróty adresów IP przeglądarki i aplikacji. W pamięci serwera na czas próby (maksymalnie 4 minuty) pozostają losowy identyfikator widoczny w ścieżce URL, wartość cookie, skrót adresu IP, klucz publiczny instalacji, stan próby i po weryfikacji SteamID. Tylko aplikacja podpisująca żądanie tym samym kluczem może odebrać wynik. Nie udostępniaj linków logowania.

Przy pierwszym połączeniu WineRift tworzy parę kluczy Ed25519 dla profilu i adresu usługi. Klucz prywatny służy do podpisywania żądań. Aplikacja przechowuje go w pliku `steam-installation-*.bin` zaszyfrowanym za pomocą systemowego magazynu kluczy. Gdy magazyn jest niedostępny, klucz pozostaje w pamięci do zamknięcia aplikacji. Ponowne uruchomienie może wtedy zużyć kolejny limit rejestracji. Rozłączenie konta usuwa lokalną sesję i jej kopię biblioteki, ale zachowuje zaszyfrowany klucz instalacji.

Po potwierdzeniu logowania przez Steam usługa Railway zapisuje w SQLite klucz publiczny, jego powiązanie z pseudonimowym skrótem SteamID oraz czas rejestracji i ostatniego użycia. Powiązanie wygasa po 90 dniach od ostatniego logowania. Nieużywane instalacje są usuwane po 91 dniach. Identyfikator zablokowanej instalacji pozostaje do odblokowania. Serwer nie zapisuje prywatnego klucza instalacji, treści żądań, tokenów sesji ani list gier w tej bazie.

Serwer używa skrótów adresu IP i SteamID oraz klucza publicznego do ograniczania ruchu. Przechowuje liczniki minutowe, liczniki dzienne do końca dnia UTC oraz skróty jednorazowych potwierdzeń przez maksymalnie około 10 minut. Usuwanie wygasłych wpisów odbywa się przy kolejnych żądaniach, najwyżej raz na minutę. Gdy wykryje np. powtórzone żądanie lub przekroczenie limitu, może zapisać w logach Railway rodzaj zdarzenia i klucz publiczny instalacji.

WineRift przy uruchomieniu odświeża listę zapamiętanego konta, jeśli nie ma kopii młodszej niż 6 godzin. Token usługi wygasa po 90 dniach. Aplikacja zapisuje go wyłącznie z użyciem dostępnego systemowego magazynu kluczy. W przeciwnym razie połączenie trwa do zamknięcia programu. Opcja **Pamięć podręczna na dysku** pozwala przy zapamiętanej sesji zapisać osobny plik z listą gier, czasem gry, datami i identyfikatorem konta. Wyłączenie tej opcji, wyczyszczenie pamięci podręcznej lub informacja o prywatnej bibliotece usuwa tę kopię. Przy przejściowym braku połączenia ostatnia dostępna kopia może być nieaktualna.

Przycisk **Rozłącz konto** usuwa zapisaną sesję i lokalną kopię listy. Osobno pozostają własne kolekcje, gwiazdki i odczytane z dysku instalacje. Wyłączenie usług z sekcji **Integracje zewnętrzne** nie rozłącza konta. Ustawieniami widoczności zarządza się [w serwisie Steam](https://steamcommunity.com/my/edit/settings).

## Połączenia opcjonalne

Przy pierwszym uruchomieniu integracje biblioteki są wyłączone. Zmienisz je w **Ustawienia → Integracje zewnętrzne**. Po włączeniu usługi komputer łączy się bezpośrednio z dostawcą, który widzi adres IP, czas, parametry żądania i nagłówki.

| Opcja | Przekazywane dane | Dane lokalne |
| --- | --- | --- |
| Metadane Steam | Tytuł lub identyfikator AppID do Steam Store | Nazwa, AppID i adresy stron lub grafik |
| Metadane Steam → Sprawdź w SteamCMD.net | AppID wybranej gry do zewnętrznego serwisu SteamCMD.net | Szacowane rozmiary pobierania i instalacji dla każdej wersji |
| Okładki Steam | AppID lub adres pliku na serwerach Steam | Adresy obrazów oraz grafiki, gdy włączono pamięć na dysku |
| Aktualizacje | AppID do Steam News | Ogłoszenia i data pobrania przy włączonej pamięci na dysku |
| HowLongToBeat | Tytuł lub zapytanie po otwarciu niedopasowanej gry lub wyszukiwaniu | Dopasowanie, czasy ukończenia i data sprawdzenia |

WineRift pyta SteamCMD.net o rozmiar dopiero po kliknięciu **Sprawdź w SteamCMD.net**. Serwis otrzymuje AppID tej jednej gry. WineRift nie przekazuje mu listy gier, danych logowania, identyfikatora konta ani lokalnych ścieżek. Gdy włączysz pamięć podręczną na dysku, WineRift zapisze oszacowane rozmiary w `metadata-cache` i będzie korzystać z wyniku przez maksymalnie 7 dni.

HowLongToBeat działa niezależnie od logowania Steam. Otwarcie biblioteki nie uruchamia wyszukiwania wszystkich gier. Po włączeniu integracji wyszukiwanie dotyczy tytułu otwartej gry bez dopasowania. W przypadku gry Steam wynik lub ręcznie wpisane czasy pozostają w profilu WineRift przy jej AppID, również po rozłączeniu konta. Aplikacja nie przekazuje serwisowi identyfikatora konta Steam, lokalnego czasu gry ani ścieżek.

Po włączeniu pamięci podręcznej katalog `metadata-cache` przechowuje wyniki wyszukiwań Steam i HowLongToBeat, dane o grach Steam, adresy okładek i wyniki odczytu wersji EXE. WineRift zapisuje tam również AppID, rozmiar w bajtach i datę odczytu ukończonych instalacji z lokalnych plików Steam. Te pomiary pozostają na komputerze i są niezależne od połączenia konta Steam. Nazwy plików to skróty kluczy wyszukiwania. Wyniki mogą zawierać tytuły gier. WineRift używa tych danych do 7 dni, a pustych wyników przez dobę. Pliki pozostają na dysku do nadpisania, wyłączenia opcji lub wyczyszczenia pamięci. Ogłoszenia Steam są odświeżane po 6 godzinach lub na żądanie.

Przy włączonej pamięci podręcznej w tym samym katalogu WineRift przechowuje przez maksymalnie 7 dni wyniki kontroli dla kart i filtrów biblioteki. Obejmują wykryte środowisko Wine lub Proton, lokalne ścieżki katalogu gry i pliku EXE odczytane ze skryptu, stan wykrycia ReShade oraz skróty metadanych plików. Aplikacja nie zapisuje tam treści skryptów. Dane służą do wyświetlania i pozostają na komputerze. Po zmianie plików WineRift ponawia kontrolę. Wyłączenie lub wyczyszczenie pamięci podręcznej usuwa te wyniki.

Wyłączenie usług zatrzymuje ich zapytania. **Wyczyść pamięć podręczną** usuwa grafiki i wiadomości z pamięci podręcznej, wyniki wyszukiwania, szczegóły gier i kopie list ze sklepów. Pozostawia lokalne okładki w folderze `covers`. Zachowuje wpisy biblioteki, dopasowania, historię i zapisy. Odinstalowanie programu zachowuje dane użytkownika. Przed udostępnieniem logów usuń prywatne ścieżki i inne poufne dane.

Po kliknięciu linku przeglądarka przekazuje adres docelowy, w tym ewentualny tytuł lub AppID, do strony zewnętrznej. Osobne czynności, takie jak sprawdzanie wersji środowisk, pobieranie bibliotek czy uruchamianie gier, mogą łączyć się z WineHQ, GitHub, Microsoft, Steam lub serwerami gry. Przełączniki biblioteki nie regulują tych połączeń. Zasady dostawców mogą różnić się od zasad aplikacji. Zobacz [prywatność Steam](https://store.steampowered.com/privacy_agreement/).

WineRift jest niezależnym projektem bez afiliacji z Valve. Dane z usług zewnętrznych są udostępniane w dostępnym stanie bez gwarancji kompletności, aktualności, dostępności ani przydatności do konkretnego celu.

## Pakiety testowe beta.5

W paczkach DEB i AppImage połączenie konta Steam korzysta z `https://steam.breathworklabs.com`. GOG i Epic Games korzystają z odrębnych narzędzi opisanych powyżej. Połączenie konta jest dobrowolne. Przy ponownym uruchomieniu aplikacja może odświeżyć listy wcześniej połączonych kont. Konto można rozłączyć w ustawieniach.

W tym wydaniu instalację gier Steam obsługuje klient Steam. WineRift Native, wyszukiwanie metadanych i okładek Steam, wiadomości wydawców, zapytania do SteamCMD.net oraz HowLongToBeat pozostają wyłączone, także po wcześniejszej zgodzie w wersji źródłowej. Lokalne grafiki klienta Steam nadal mogą być wyświetlane. W ustawieniach integracji dostępna jest pamięć podręczna. Pakiety zapisują ten wybór w `preview-cache.json` osobno od ustawień wersji źródłowej. Domyślnie opcja jest wyłączona. Listy kont i szczegóły gier w pamięci podręcznej mogą zostać usunięte również z profilu współdzielonego z wersją źródłową.

W zakresie dozwolonym prawem dostawcy danych Steam, w tym Valve, wydawcy i ich dostawcy, nie gwarantują prawidłowości, jakości, przydatności ani ciągłości usług i nie odpowiadają za szkody wynikające z korzystania z tych danych, w tym utratę danych lub zysków. Obowiązują [warunki Steam Web API](https://steamcommunity.com/dev/apiterms).
