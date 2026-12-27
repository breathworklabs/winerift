# Usługa konta Steam dla WineRift

Samodzielna usługa Node.js 22+ bez zewnętrznych zależności. WineRift nie uruchamia jej automatycznie. Na jednym komputerze można połączyć konto przez lokalną usługę bez Railway i opłat za hosting. Do [aktualizacji zainstalowanych gier](../docs/STEAM.md#aktualizacja-gry-steam) wystarcza klient Steam.

## Test bez klucza i bez połączenia z Valve

```bash
cd steam-service
npm test
```

W katalogu głównym projektu `node --test electron/steam-auth.test.cjs` sprawdza również powrót z przeglądarki na tymczasowy port lokalny i zachowanie klienta po restarcie. Testy używają danych syntetycznych.

## Uruchomienie przez opiekuna projektu

1. Zarejestruj aplikację w [panelu Valve](https://steamcommunity.com/dev/apikey) zgodnie z [warunkami Steam Web API](https://steamcommunity.com/dev/apiterms). Dla [oficjalnej strony WineRift](https://breathworklabs.github.io/winerift/) domeną jest `breathworklabs.github.io`. Jeśli panel pokazuje klucz innej aplikacji, pozostaw go bez zmian. Użytkownicy WineRift nie generują własnych kluczy.
2. W środowisku **procesu serwera** ustaw `STEAM_WEB_API_KEY` i niezależny losowy `SESSION_SECRET` o wysokiej entropii, minimum 32 znaki. Wartość można wygenerować za pomocą `openssl rand -hex 32`. Nie wklejaj żadnego z tych sekretów do kodu aplikacji, logów, frontendu ani czatu. Zmiana sekretu unieważnia wydane sesje.
3. W katalogu `steam-service` uruchom `npm start`. Domyślny adres to `http://127.0.0.1:8787`. Zmienna `PORT` zmienia port. `GET /health` potwierdza działanie procesu. Nie sprawdza klucza u Valve.
4. W osobnym środowisku bez sekretów serwera uruchom z katalogu WineRift `WINERIFT_STEAM_SERVICE=http://127.0.0.1:8787 npm start`. Zamknij wcześniej instancję WineRift, żeby nowe ustawienie trafiło do właściwego procesu. Dla zdalnej usługi dozwolony jest wyłącznie adres HTTPS bez danych logowania, ścieżki i parametrów.
5. W zakładce Steam wybierz **Połącz ze Steam**. Dokończ logowanie na stronie Steam. Konto można zmienić lub rozłączyć w ustawieniach aplikacji.

## Przepływ danych

WineRift używa [Steam OpenID](https://partner.steamgames.com/doc/features/auth) w systemowej przeglądarce. Losowy adres odpowiedzi działa tylko na `127.0.0.1` i zostaje zamknięty po odpowiedzi, anulowaniu albo po czterech minutach.

- `POST /v1/session` otrzymuje pola `openid.*` w formularzu. Sprawdza pola podpisane, czas i jednorazowość potwierdzenia. Weryfikuje je bezpośrednio w Steam przez HTTPS. Po sukcesie zwraca SteamID oraz podpisany token ważny 90 dni.
- `POST /v1/games` przyjmuje token w nagłówku `Authorization`. SteamID pochodzi z potwierdzonej sesji. [GetOwnedGames](https://partner.steamgames.com/doc/webapi/iplayerservice?language=english) zwraca gry widoczne dla aplikacji. Serwer odsyła identyfikatory gier, nazwy, dostępne czasy i daty. Pusta odpowiedź bez listy skutkuje ograniczeniem widoku do gier lokalnych. Błąd połączenia ma osobny stan.
- Serwer nie prowadzi bazy użytkowników ani katalogu gier. Rozłączenie w aplikacji usuwa token lokalnie. Nie unieważnia ewentualnych kopii tokenu w innych miejscach przed upływem terminu ważności.

## Przed wdrożeniem

Serwer ogranicza liczbę żądań i pamięta wykorzystane potwierdzenia w pamięci pojedynczego procesu. Przy wielu instancjach potrzebne będą wspólne limity i rejestr jednorazowych potwierdzeń. Podczas wdrożenia zapewnij TLS, ograniczenia liczby żądań na wejściu i brak logowania treści formularzy, nagłówka autoryzacji oraz adresów zapytań do Valve z kluczem. Uzupełnij informację o prywatności o wybranego dostawcę hostingu i jego zasady retencji.

Katalog zawiera opcjonalną konfigurację Railway dla samej usługi. Kod desktopowy, biblioteka i dane testowe nie należą do wdrożenia. Konfiguracja nie tworzy projektu ani nie uruchamia opłat.
