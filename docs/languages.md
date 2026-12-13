# Języki interfejsu

`src/i18n.ts` zawiera listę języków, słowniki interfejsu oraz funkcje formatowania. Polski tekst jest językiem źródłowym; `englishText` przechowuje angielskie odpowiedniki dla `tr`. Kilka podstawowych etykiet korzysta z typowanych kluczy `translate`.

Aby dodać język, dopisz identyfikator i nazwę do `languages`, dodaj słownik dla kluczy `translate`, słownik tekstów do `interfaceText` oraz tłumaczenia błędów do `errorText`. Wartości dynamiczne formatuj osobno, zachowując ścieżki i nazwy gier. Używaj `tr(...)` dla etykiet i `localizeError(...)` dla błędów; nie tłumacz zawartości Steam News ani innych danych od wydawców.

Test `src/i18n.test.ts` sprawdza m.in. pokrycie statycznych wywołań `tr` dla angielskiego, odmianę liczb i tłumaczenie błędów. Napisy okien natywnych Electron są ustawiane w `electron/main.cjs` na podstawie wybranego języka. Zmieniając język, sprawdź również daty, dynamiczne komunikaty i okna natywne.
