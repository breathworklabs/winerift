# WineRift

[English](README.md) · [Instalacja](packaging/INSTALL-PL.md) · [Instrukcja](docs/GUIDE-PL.md) · [Bezpieczeństwo](SECURITY.md)

Uruchamiaj gry Windows na Linuksie z Wine i Firejail. W jednej bibliotece możesz skonfigurować każdą grę osobno i sprawdzić, ile czasu w niej spędzasz.

![Biblioteka WineRift z przykładowymi grami](docs/screenshots/library-pl.png)

**Wersja testowa · Linux x86-64 · [Licencja MIT](LICENSE)**

## Pierwsza gra

1. [Zainstaluj WineRift](packaging/INSTALL-PL.md) lub [uruchom ze źródeł](docs/GUIDE-PL.md).
2. Dodaj grę z zaufanego instalatora albo zaimportuj istniejącą grę Wine. Sprawdź plik wykonywalny, prefiks i środowisko uruchomieniowe.
3. Oznacz ulubione gry, posortuj je według czasu gry, ostatniego uruchomienia lub dostępności aktualizacji. W statystykach znajdziesz historię sesji.

Przed eksperymentami z [modami](docs/MODS.md) i [ReShade](docs/RESHade.md) zrób kopię zapisów gry.

<details>
<summary>Zobacz statystyki rozgrywki</summary>

![Czas gry i historia sesji](docs/screenshots/stats-pl.png)

</details>

Zrzuty pokazują fikcyjne gry i przykładowe sesje. Gry dodajesz samodzielnie.

## Dane i prywatność

Domyślny katalog biblioteki to `~/.config/wine-game-manager`. Integracje biblioteki są domyślnie wyłączone. Po ich włączeniu aplikacja wysyła zapytania bezpośrednio do dostawców, którzy widzą adres IP i treść zapytania. Gry, instalatory i pobieranie środowisk korzystają z sieci niezależnie.

[Prywatność](PRIVACY.md) · [Historia zmian](CHANGELOG.md) · [Współpraca](CONTRIBUTING.md) · [Licencje zależności](THIRD_PARTY_NOTICES.txt)

[Weryfikacja integracji i zasad dystrybucji (EN)](docs/DISTRIBUTION.md)
