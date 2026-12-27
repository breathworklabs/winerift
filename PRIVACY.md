# Prywatność WineRift

**Kontakt do autora** — BartSo, hello@breathworklabs.com.

Biblioteka, ścieżki gier, historia sesji, ustawienia, logi i dopasowania tytułów są przechowywane na Twoim komputerze. Domyślna lokalizacja danych programu to `~/.config/wine-game-manager`. Gry, prefiksy i kopie zapisów mogą znajdować się również na innych dyskach. Kraj przechowywania danych lokalnych zależy od lokalizacji Twojego urządzenia i wybranych nośników. Odczyt lokalnych instalacji Steam działa bez połączenia z kontem.

Przy zmianach biblioteki aplikacja przechowuje lokalnie do pięciu poprzednich wersji w katalogu `library-history`. Mogą zawierać usunięte wpisy, ścieżki i historię gry. Przy odzyskiwaniu uszkodzony plik zachowuje się osobno pod nazwą zaczynającą się od `damaged-`. Kopie zapisów gier są przechowywane oddzielnie. Elementy przeniesione do kosza mogą nadal zajmować miejsce do czasu jego opróżnienia.

W katalogu `disk-usage` aplikacja przechowuje ostatni pomiar zajętego miejsca dla poszczególnych gier. Plik zawiera datę, rozmiary według kategorii i punktów montowania dysków, skrót konfiguracji ścieżek oraz znacznik zmian. W pliku `window-state.json` WineRift zapamiętuje położenie, rozmiar i stan maksymalizacji okna. Podczas przywracania zapisów w katalogu `save-backups` powstaje tymczasowy dziennik zawierający ścieżki i sumy kontrolne plików. Po zakończeniu operacji lub jej wycofaniu aplikacja usuwa dziennik.

## Konta GOG i Epic Games

Po wybraniu połączenia aplikacja pobiera z GitHuba Legendary lub gogdl. Sklep obsługuje logowanie w przeglądarce. WineRift przekazuje wklejony jednorazowy kod narzędziu sklepu. Konto i synchronizacja nie wymagają serwera WineRift. GitHub, sklepy, usługi narzędzi i serwery dystrybucji widzą adres IP. Sklep otrzymuje dane autoryzacji, identyfikatory konta, gier i wybranych pakietów. Po połączeniu aplikacja pobiera listę i grafiki tego sklepu niezależnie od ustawienia okładek Steam.

Trwała sesja używa magazynu kluczy systemu przez Electron. Przy niedostępnym magazynie sesja działa do zamknięcia aplikacji. Na czas działania narzędzia dane sesji trafiają do prywatnego katalogu w /dev/shm. Przy starcie online Epic przekazuje grze krótkotrwałe parametry uwierzytelnienia i w razie potrzeby plik potwierdzenia zakupu. Argumenty procesu mogą być widoczne lokalnie. Nie publikuj zrzutów procesów ani adresu zwrotnego logowania. Awaria może pozostawić pliki tymczasowe.

Opcja pamięci podręcznej steruje kopią listy gier. WineRift automatycznie zapisuje okładki GOG i Epic w katalogach `stores/gog/art` i `stores/epic/art`. Pozostają na dysku po rozłączeniu konta. Dla widocznych gier WineRift może odpytać sklep o rozmiar instalacji i pobierania. Przechowuje szacunki w katalogu `sizes` danego sklepu i korzysta z nich przez maksymalnie 7 dni. Przycisk **Wyczyść pamięć podręczną** usuwa pobrane okładki sklepów i szacunki. Narzędzia zachowują też własne metadane, manifesty oraz części pobrań. Rozłączenie usuwa lokalną sesję i kopię katalogu konta. Pozostają instalacje, wpisy kolejki, profile gry, kopie zapisów, historia i kolekcje. Rozłączenie nie wylogowuje przeglądarki. Zapisy nie są automatycznie przesyłane przez WineRift do sklepów.

## Diagnostyka i wersja aplikacji

Diagnostyka komputera działa lokalnie. Domyślnie przy uruchomieniu aplikacja pobiera listę wydań projektu z `api.github.com` najwyżej raz na 24 godziny. W katalogu danych aplikacji zapisuje czas ostatniej próby. Automatyczne sprawdzanie możesz wyłączyć w **Ustawieniach → System i aktualizacje**. Przycisk **Sprawdź aktualizacje WineRift** pozwala w dowolnej chwili wykonać to samo zapytanie ręcznie. GitHub widzi adres IP i nagłówki żądania, w tym nazwę WineRift. Aplikacja porównuje wersje lokalnie. Nie wysyła biblioteki, ścieżek, wyników diagnostyki ani numeru zainstalowanej wersji. Wybranie **Otwórz wydanie** otwiera stronę wydania GitHub w przeglądarce.

Skrót zapisany na pulpicie lub w menu aplikacji zawiera nazwę gry, ścieżkę programu i identyfikator utworzony na podstawie wpisu w bibliotece.

## Biblioteka i konto Steam

Aplikacja odczytuje lokalne foldery bibliotek, manifesty instalacji i grafiki klienta Steam. Zachowuje własne kolekcje, identyfikatory ulubionych i ustawienia widoku w lokalnym profilu. Instalację, pobieranie, usuwanie i domyślny start gry wykonuje klient Steam na komputerze użytkownika. Działania te dotyczą rzeczywistych instalacji. Konto wybrane w kliencie może różnić się od tego połączonego z WineRift.

Przy jednym wykrytym kliencie i jednym profilu Steam aplikacja może odczytać czas rozgrywki z lokalnego pliku **localconfig.vdf** dla zainstalowanych gier. Korzysta z tych czasów bez połączenia konta z WineRift. Nie importuje listy pozostałych tytułów z tego pliku. Po połączeniu konta korzysta z czasu udostępnionego przez Steam. Pomiar miejsca dla wyświetlanej gry obejmuje jej folder, dane Protona, shadery i pliki Warsztatu w tej bibliotece. Pomiary Steam pozostają w pamięci aplikacji.

Wybór trybu, pliku gry i wersji Protona pozostaje w `steam-launch.json`. Bezpośredni start gry Windows używa osobnego folderu `steam-direct/<AppID>` w profilu WineRift bez izolacji Firejail. W tym folderze mogą znaleźć się zapisy i ustawienia gry. Gra może sama nawiązać połączenie z siecią lub otworzyć Steam.

WineRift wykrywa sesje rozpoczęte w aplikacji na podstawie lokalnych procesów. Sprawdza m.in. ścieżkę programu, a dla Wine także katalog roboczy i początek wiersza poleceń użytkownika w `/proc`. Do identyfikacji programu używa najwyżej dwóch pierwszych argumentów. Nie utrwala ani nie wysyła wiersza poleceń. Plik `steam-sessions.json` zachowuje daty i długości sesji. Do rozliczenia przerwanej sesji aplikacja tymczasowo zapisuje też PID, identyfikator rozruchu systemu, czas startu procesu i czas ostatniego potwierdzenia.

Wykrywanie ReShade sprawdza lokalnie pliki w katalogu gry. Panel odczytuje konfigurację, informacje o presecie i log ReShade. Ręczny wybór EXE zostaje w `steam-effects.json`. Instalacja, zastosowanie presetu i przywrócenie kopii na żądanie użytkownika zmieniają pliki współdzielone z grą. Aplikacja nie edytuje opcji uruchamiania klienta Steam.

Panel **Streaming** odczytuje lokalnie listę sparowanych urządzeń z pliku `sunshine_state.json` w konfiguracji Sunshine (Flatpak lub instalacja natywna). Do interfejsu trafiają nazwy urządzeń i stan ich dostępu. Hasła, certyfikaty i identyfikatory parowań pozostają poza interfejsem. WineRift nie zapisuje kopii listy. Po skonfigurowaniu integracji sprawdza też obecność kafelka w `apps.json` i stan hosta przez lokalny adres `127.0.0.1:47989/serverinfo`. Panel nie skanuje sieci ani nie wysyła zapytań do odbiorników Moonlight.

Lista gier do transmisji w `streaming.json` zawiera identyfikatory wybranych gier i powiązania z konfiguracją uruchamiania. Bez konfiguracji Sunshine w profilu WineRift katalog do transmisji nie jest wysyłany. Po konfiguracji sparowany klient może uzyskać nazwę i identyfikator hosta, identyfikator kafelka, klucze i tytuły udostępnionych gier, ich lokalny czas i dostępne miniatury. Polecenia zamykania i wznawiania operują na identyfikatorze bieżącej sesji. W katalogu nie ma ścieżek do programów ani kluczy logowania Steam.

Synchronizacja jest opcjonalna. W lokalnej wersji bez skonfigurowanego serwera WineRift jest wyłączona. Po wybraniu **Połącz ze Steam** w skonfigurowanej wersji logowanie odbywa się w przeglądarce na stronie Steam. WineRift odbiera potwierdzenie OpenID na tymczasowym porcie na komputerze użytkownika. Potwierdzenie wraz ze SteamID trafia do serwera WineRift, który sprawdza je u Valve i pobiera listę widocznych gier wraz z czasem gry oraz datą ostatniej rozgrywki, jeśli są dostępne. Serwer otrzymuje adres IP połączenia. Nie otrzymuje hasła Steam, kodów Steam Guard ani ścieżek instalacji. Ten kod serwera nie zapisuje biblioteki w bazie ani w logach. Przechowuje tymczasowo znaczniki potwierdzeń logowania w pamięci, aby zapobiec ich ponownemu użyciu. Dostawca hostingu może prowadzić osobne logi połączeń.

WineRift po ponownym uruchomieniu odświeża listę dla zapamiętanego konta. Token usługi wygasa po 90 dniach. Aplikacja zapisuje go wyłącznie z użyciem dostępnego systemowego magazynu kluczy. W przeciwnym razie połączenie trwa do zamknięcia programu. Opcja **Pamięć podręczna na dysku** pozwala przy zapamiętanej sesji zapisać osobny plik z listą gier, czasem gry, datami i identyfikatorem konta. Wyłączenie tej opcji, wyczyszczenie pamięci podręcznej lub informacja o prywatnej bibliotece usuwa tę kopię. Przy przejściowym braku połączenia ostatnia dostępna kopia może być nieaktualna.

Przycisk **Rozłącz konto** usuwa zapisaną sesję i lokalną kopię listy. Osobno pozostają własne kolekcje, gwiazdki i odczytane z dysku instalacje. Wyłączenie usług z sekcji **Integracje zewnętrzne** nie rozłącza konta. Ustawieniami widoczności zarządza się [w serwisie Steam](https://steamcommunity.com/my/edit/settings).

## Połączenia opcjonalne

Przy pierwszym uruchomieniu integracje biblioteki są wyłączone. Zmienisz je w **Ustawienia → Integracje zewnętrzne**. Po włączeniu usługi komputer łączy się bezpośrednio z dostawcą, który widzi adres IP, czas, parametry żądania i nagłówki.

| Opcja | Przekazywane dane | Dane lokalne |
| --- | --- | --- |
| Metadane Steam | Tytuł lub identyfikator AppID do Steam Store | Nazwa, AppID i adresy stron lub grafik |
| Okładki Steam | AppID lub adres pliku na serwerach Steam | Adresy obrazów oraz grafiki, gdy włączono pamięć na dysku |
| Aktualizacje | AppID do Steam News | Ogłoszenia i data pobrania przy włączonej pamięci na dysku |
| HowLongToBeat | Tytuł lub zapytanie po otwarciu niedopasowanej gry lub wyszukiwaniu | Dopasowanie, czasy ukończenia i data sprawdzenia |

HowLongToBeat działa niezależnie od logowania Steam. Otwarcie biblioteki nie uruchamia wyszukiwania wszystkich gier. Po włączeniu integracji wyszukiwanie dotyczy tytułu otwartej gry bez dopasowania. W przypadku gry Steam wynik lub ręcznie wpisane czasy pozostają w profilu WineRift przy jej AppID, również po rozłączeniu konta. Aplikacja nie przekazuje serwisowi identyfikatora konta Steam, lokalnego czasu gry ani ścieżek.

Wyłączenie usług zatrzymuje ich zapytania. **Wyczyść pamięć podręczną** usuwa pobrane do pamięci podręcznej grafiki, wiadomości i kopię listy Steam. Pozostawia lokalne okładki w folderze `covers`. Zachowuje wpisy biblioteki, dopasowania, historię i zapisy. Odinstalowanie programu zachowuje dane użytkownika. Przed udostępnieniem logów usuń prywatne ścieżki i inne poufne dane.

Po kliknięciu linku przeglądarka przekazuje adres docelowy, w tym ewentualny tytuł lub AppID, do strony zewnętrznej. Osobne czynności, takie jak sprawdzanie wersji środowisk, pobieranie bibliotek czy uruchamianie gier, mogą łączyć się z WineHQ, GitHub, Microsoft, Steam lub serwerami gry. Przełączniki biblioteki nie regulują tych połączeń. Zasady dostawców mogą różnić się od zasad aplikacji. Zobacz [prywatność Steam](https://store.steampowered.com/privacy_agreement/).

WineRift jest niezależnym projektem bez afiliacji z Valve. Dane z usług zewnętrznych są udostępniane w dostępnym stanie bez gwarancji kompletności, aktualności, dostępności ani przydatności do konkretnego celu.

## Wariant testowy bez integracji biblioteki

W dystrybucji standardowej pakiety budowane przez `npm run package:preview` blokują zapytania biblioteki do Steam i HowLongToBeat również na profilach, które udzieliły wcześniej zgody. Nie nadpisują zapisanych preferencji. Nie jest to globalny tryb offline. Kliknięte linki, pobieranie narzędzi i same gry nadal mogą korzystać z sieci.

W zakresie dozwolonym prawem dostawcy danych Steam, w tym Valve, wydawcy i ich dostawcy, nie gwarantują prawidłowości, jakości, przydatności ani ciągłości usług i nie odpowiadają za szkody wynikające z korzystania z tych danych, w tym utratę danych lub zysków. Obowiązują [warunki Steam Web API](https://steamcommunity.com/dev/apiterms).
