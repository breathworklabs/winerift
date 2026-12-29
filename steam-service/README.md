# Usługa konta Steam dla WineRift

Samodzielna usługa Node.js 22.13+ bez zewnętrznych zależności. WineRift nie uruchamia jej automatycznie. Na jednym komputerze można połączyć konto przez lokalną usługę bez Railway i opłat za hosting. Do [aktualizacji zainstalowanych gier](../docs/STEAM.md#aktualizacja-gry-steam) wystarcza klient Steam.

## Test bez klucza i bez połączenia z Valve

```bash
cd steam-service
npm test
```

W katalogu głównym projektu `node --test electron/steam-auth.test.cjs` sprawdza również powrót z przeglądarki na serwer i jednorazowy odbiór sesji i zachowanie klienta po restarcie. Testy używają danych syntetycznych.

## Uruchomienie przez opiekuna projektu

1. Zarejestruj aplikację w [panelu Valve](https://steamcommunity.com/dev/apikey) zgodnie z [warunkami Steam Web API](https://steamcommunity.com/dev/apiterms). Dla [oficjalnej strony WineRift](https://breathworklabs.github.io/winerift/) domeną jest `breathworklabs.github.io`. Jeśli panel pokazuje klucz innej aplikacji, pozostaw go bez zmian. Użytkownicy WineRift nie generują własnych kluczy.
2. W środowisku **procesu serwera** ustaw `STEAM_WEB_API_KEY` i niezależny losowy `SESSION_SECRET` o wysokiej entropii, minimum 32 znaki. Wartość można wygenerować za pomocą `openssl rand -hex 32`. Nie wklejaj żadnego z tych sekretów do kodu aplikacji, logów, frontendu ani czatu. Zmiana sekretu unieważnia wydane sesje.
3. W katalogu `steam-service` uruchom `npm start`. Domyślny adres to `http://127.0.0.1:8787`. Zmienna `PORT` zmienia port. `GET /health` potwierdza działanie procesu. Nie sprawdza klucza u Valve.
4. W osobnym środowisku bez sekretów serwera uruchom z katalogu WineRift `WINERIFT_STEAM_SERVICE=http://127.0.0.1:8787 npm start`. Zamknij wcześniej instancję WineRift, żeby nowe ustawienie trafiło do właściwego procesu. Dla zdalnej usługi dozwolony jest wyłącznie adres HTTPS bez danych logowania, ścieżki i parametrów.
5. W zakładce Steam wybierz **Połącz ze Steam**. Dokończ logowanie na stronie Steam. Konto można zmienić lub rozłączyć w ustawieniach aplikacji.

## Przepływ danych

WineRift używa [Steam OpenID](https://partner.steamgames.com/doc/features/auth) w systemowej przeglądarce. W publicznej konfiguracji adresem logowania jest `https://steam.breathworklabs.com/`. Klient nie nasłuchuje na porcie lokalnym.

- Podpisany `POST /v1/login/start` tworzy próbę ważną przez 4 minuty. Jeden proces utrzymuje w pamięci maksymalnie 512 prób. Restart wymaga ponowienia niedokończonego logowania.
- Przeglądarka otwiera `/openid/start/<id>` z tego samego adresu IP. Usługa ustawia jednorazowe cookie HttpOnly, w wersji HTTPS także Secure, i przekierowuje na stronę Steam. Domena usługi określa `openid.realm`. Po powrocie na `/openid/return/<id>` serwer sprawdza cookie, adres zwrotny, czas, jednorazowość i potwierdzenie u Valve. Przeglądarka otrzymuje stronę wyniku bez tokenu.
- Podpisany `POST /v1/login/poll` co 2,5 s sprawdza wynik. HTTP 202 oznacza oczekiwanie. Tylko instalacja rozpoczynająca próbę na tej samej domenie może raz odebrać SteamID i token na 90 dni. Podpisany `POST /v1/login/cancel` usuwa próbę. Dawny endpoint `/v1/session` został wyłączony.
- `POST /v1/games` przyjmuje token w nagłówku `Authorization`. SteamID pochodzi z potwierdzonej sesji. [GetOwnedGames](https://partner.steamgames.com/doc/webapi/iplayerservice?language=english) zwraca gry widoczne dla aplikacji. Serwer odsyła identyfikatory gier, nazwy, dostępne czasy i daty. Pusta odpowiedź bez listy skutkuje ograniczeniem widoku do gier lokalnych. Błąd połączenia ma osobny stan.
- Rozłączenie w aplikacji usuwa token lokalnie. Do odświeżenia potrzebny jest także klucz prywatny tej instalacji. Serwer zapisuje rejestr instalacji i liczniki, zgodnie z [informacją o prywatności](../PRIVACY.md). Nie utrwala katalogu gier.

## Wdrożenie WineRift na Railway

Pakiety beta.5 mają wbudowany adres `https://steam.breathworklabs.com` i ignorują zmienną `WINERIFT_STEAM_SERVICE`. W wersji ze źródeł ustaw w niej adres wybranej usługi. Sprawdzenie [stanu usługi](https://steam.breathworklabs.com/health) nie wykonuje żądania do Valve. Sesja jest przypisana do adresu serwera. Po zmianie adresu trzeba połączyć konto ponownie. Do testów używaj osobnego profilu.

Domena własna `steam.breathworklabs.com` i adres techniczny `steam-service-production.up.railway.app` prowadzą do tej samej usługi. Zmienna `STEAM_SERVICE_DOMAINS` zawiera dozwolone nazwy hostów oddzielone przecinkami, bez protokołu ani ścieżki. Dla każdego adresu podpis obejmuje konkretną domenę żądania. Przed przełączeniem skrótu WineRift potwierdź status domeny w Railway i sprawdź `https://steam.breathworklabs.com/health` z weryfikacją TLS. Nie przenoś kluczy ani sesji pomiędzy adresami.

Projekt `winerift`, środowisko `production`, usługa `steam-service`. W konfiguracji usługi ustawiono Railpack, start przez `node server.cjs`, sprawdzenie `/health` z limitem 60 s oraz jedną instancję w Amsterdamie. Wdrażaj wyłącznie `server.cjs`, `openid.cjs`, `security.cjs`, `admin.cjs`, `package.json` i `package-lock.json` jako katalog główny usługi. Zmienne `STEAM_WEB_API_KEY` i `SESSION_SECRET` są zapieczętowane w Railway. Nie zapisuj treści formularzy, nagłówków autoryzacji, tokenów ani adresów zapytań do Valve w logach.

## Dostęp i ochrona przed nadużyciami

Wymagany jest wolumin Railway `/data`, domena HTTPS Railway i jedna replika. Plik `steam-security.sqlite` jest na woluminie lub w katalogu usługi przy lokalnym uruchomieniu. Do testów używamy osobnych plików oraz bazy w pamięci. Nie udostępniaj portu przez TCP. Serwer ufa nagłówkowi `X-Real-IP` tylko za bramą HTTP Railway.

Klient podpisuje każde żądanie POST kluczem instalacji Ed25519. Podpis obejmuje wersję, metodę, adres usługi, ścieżkę, klucz publiczny, czas, jednorazową wartość, autoryzację i treść. Dopuszczalna różnica zegarów to 60 sekund. Wartość w adresie powrotnym OpenID wiąże logowanie z kluczem instalacji. Serwer weryfikuje potwierdzenie u Valve przed rejestracją. Podpis dowodzi posiadania klucza. Inny program może utworzyć własny klucz i poprosić użytkownika o logowanie Steam. Nie jest to weryfikacja oryginalności pliku wykonywalnego.

- W ciągu 24 godzin można powiązać 5 nowych instalacji z kontem i 3 nowe konta z instalacją. Ponowne logowanie istniejącej pary nie zużywa limitu nowych powiązań.
- W ciągu 60 sekund dopuszczamy 60 żądań na IP, w tym 20 prób logowania, 10 odświeżeń na konto i na instalację oraz 60 żądań łącznie do usług Valve. Na weryfikacje OpenID przypada najwyżej 30 z tych żądań. Brak podpisu nie zużywa globalnego limitu Valve.
- Do północy UTC obowiązuje limit 120 odświeżeń na konto, 200 na instalację i 90 000 łącznie. Inne usługi korzystające z klucza używają wspólnego limitu Valve poza tymi licznikami.
- HTTP 401 oznacza brak ważnego potwierdzenia lub sesji, 403 blokadę instalacji, 429 przekroczony limit. Starsze klienty bez podpisu wymagają aktualizacji, a istniejące sesje publiczne ponownego logowania.
- W logach Railway filtruj `steam-security`. Ostrzeżenia obejmują powtórzenia, użycie 80% budżetu, przekroczenia, odmowy po blokadzie i błędy usługi. Ten sam typ zdarzenia jest raportowany najwyżej raz na minutę.

## Zarządzanie instalacjami

W panelu Railway otwórz usługę `steam-service` i jej zakładkę Variables. Aby zablokować instalację, dodaj jej 43-znakowy klucz publiczny z pola `device` w logu do zmiennej `BLOCKED_INSTALLATIONS`. Zachowaj dotychczasowe wpisy, oddzielając je przecinkami. Zastosuj zmianę i poczekaj na udane wdrożenie. Usunięcie klucza z listy i ponowne wdrożenie pozwala na nowe logowanie. Stare sesje pozostają nieważne. Pojedynczy komunikat o limicie lub powtórzeniu żądania może wynikać z problemów sieciowych, więc przed blokadą sprawdź historię.

Alternatywnie w powłoce usługi Railway w katalogu aplikacji wykonaj `node admin.cjs list`, aby zobaczyć ostatnich 100 instalacji, ich klucze publiczne, czas aktywności i dzisiejsze użycie. Polecenie `node admin.cjs block KLUCZ_PUBLICZNY` blokuje przyszłe żądania i unieważnia stare sesje tej instalacji. Polecenie `node admin.cjs unblock KLUCZ_PUBLICZNY` umożliwia ponowne logowanie. Nie przywraca ważności poprzednich sesji. Blokady w SQLite i w zmiennej działają niezależnie. Lista z CLI pokazuje stan blokad w SQLite. Te operacje nie mają publicznego endpointu HTTP.
