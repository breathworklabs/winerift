# Prywatność WineRift

**Kontakt do autora** — BartSo, hello@breathworklabs.com.

Biblioteka, ścieżki gier, historia sesji, ustawienia, logi i dopasowania tytułów są przechowywane na Twoim komputerze. Domyślna lokalizacja danych programu to `~/.config/wine-game-manager`. Gry, prefiksy i kopie zapisów mogą znajdować się również na innych dyskach. Kraj przechowywania danych lokalnych zależy od lokalizacji Twojego urządzenia i wybranych nośników. Projekt nie prowadzi serwera do synchronizacji biblioteki.

Przy zmianach biblioteki aplikacja przechowuje lokalnie do pięciu poprzednich wersji w katalogu `library-history`. Mogą zawierać usunięte wpisy, ścieżki i historię gry. Przy odzyskiwaniu uszkodzony plik zachowuje się osobno pod nazwą zaczynającą się od `damaged-`. Kopie zapisów gier są przechowywane oddzielnie. Elementy przeniesione do kosza mogą nadal zajmować miejsce do czasu jego opróżnienia.

W katalogu `disk-usage` aplikacja przechowuje ostatni pomiar zajętego miejsca dla poszczególnych gier. Plik zawiera datę, rozmiary według kategorii i punktów montowania dysków, skrót konfiguracji ścieżek oraz znacznik zmian. W pliku `window-state.json` WineRift zapamiętuje położenie, rozmiar i stan maksymalizacji okna. Podczas przywracania zapisów w katalogu `save-backups` powstaje tymczasowy dziennik zawierający ścieżki i sumy kontrolne plików. Po zakończeniu operacji lub jej wycofaniu aplikacja usuwa dziennik.

## Diagnostyka i wersja aplikacji

Diagnostyka komputera działa lokalnie. Domyślnie przy uruchomieniu aplikacja pobiera listę wydań projektu z `api.github.com` najwyżej raz na 24 godziny. W katalogu danych aplikacji zapisuje czas ostatniej próby. Dotyczy to też wersji preview. Automatyczne sprawdzanie możesz wyłączyć w **Ustawieniach → System i aktualizacje**. Przycisk **Sprawdź aktualizacje WineRift** pozwala w dowolnej chwili wykonać to samo zapytanie ręcznie. GitHub widzi adres IP i nagłówki żądania, w tym nazwę WineRift. Aplikacja porównuje wersje lokalnie. Nie wysyła biblioteki, ścieżek, wyników diagnostyki ani numeru zainstalowanej wersji. Wybranie **Otwórz wydanie** otwiera stronę wydania GitHub w przeglądarce.

Skrót zapisany na pulpicie lub w menu aplikacji zawiera nazwę gry, ścieżkę programu i identyfikator utworzony na podstawie wpisu w bibliotece.

## Połączenia opcjonalne

Przy pierwszym uruchomieniu integracje biblioteki są wyłączone. Zmienisz je w **Ustawienia → Integracje zewnętrzne**. Po włączeniu usługi komputer łączy się bezpośrednio z dostawcą, który widzi adres IP, czas, parametry żądania i nagłówki.

| Opcja | Przekazywane dane | Dane lokalne |
| --- | --- | --- |
| Metadane Steam | Tytuł lub identyfikator AppID do Steam Store | Nazwa, AppID i adresy stron lub grafik |
| Okładki Steam | AppID lub adres pliku na serwerach Steam | Adresy obrazów oraz grafiki, gdy włączono pamięć na dysku |
| Aktualizacje | AppID do Steam News | Ogłoszenia i data pobrania przy włączonej pamięci na dysku |
| HowLongToBeat | Tytuł lub zapytanie po otwarciu niedopasowanej gry lub wyszukiwaniu | Dopasowanie, czasy ukończenia i data sprawdzenia |

Wyłączenie usług zatrzymuje ich zapytania. **Wyczyść pamięć podręczną** usuwa grafiki i wiadomości. Zachowuje wpisy biblioteki, dopasowania, historię i zapisy. Odinstalowanie programu zachowuje dane użytkownika. Przed udostępnieniem logów usuń prywatne ścieżki i inne poufne dane.

Po kliknięciu linku przeglądarka przekazuje adres docelowy, w tym ewentualny tytuł lub AppID, do strony zewnętrznej. Osobne czynności, takie jak sprawdzanie wersji środowisk, pobieranie bibliotek czy uruchamianie gier, mogą łączyć się z WineHQ, GitHub, Microsoft, Steam lub serwerami gry. Przełączniki biblioteki nie regulują tych połączeń. Zasady dostawców mogą różnić się od zasad aplikacji. Zobacz [prywatność Steam](https://store.steampowered.com/privacy_agreement/).

WineRift jest niezależnym projektem bez afiliacji z Valve. Dane z usług zewnętrznych są udostępniane w dostępnym stanie bez gwarancji kompletności, aktualności, dostępności ani przydatności do konkretnego celu.

## Wariant testowy bez integracji biblioteki

Pakiety budowane przez `npm run package:preview` blokują zapytania biblioteki do Steam i HowLongToBeat również na profilach, które udzieliły wcześniej zgody. Nie nadpisują zapisanych preferencji. Nie jest to globalny tryb offline. Kliknięte linki, pobieranie narzędzi i same gry nadal mogą korzystać z sieci.

W zakresie dozwolonym prawem dostawcy danych Steam, w tym Valve, wydawcy i ich dostawcy, nie gwarantują prawidłowości, jakości, przydatności ani ciągłości usług i nie odpowiadają za szkody wynikające z korzystania z tych danych, w tym utratę danych lub zysków. Obowiązują [warunki Steam Web API](https://steamcommunity.com/dev/apiterms).
