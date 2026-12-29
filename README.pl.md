# WineRift

**Twoja biblioteka gier Windows na Linuksie.** Instaluj gry przez Wine lub Proton, zachowaj sprawdzoną konfigurację dla każdego tytułu i uruchamiaj wszystko z jednego miejsca. WineRift jest darmowy, ma otwarty kod i nie wymaga zakładania konta.

[English](README.md) · **[Pobierz betę v0.1.0-beta.5](https://github.com/breathworklabs/winerift/releases/tag/v0.1.0-beta.5)** · [Instalacja](packaging/INSTALL-PL.md) · [Instrukcja](docs/GUIDE-PL.md) · [Współpraca](CONTRIBUTING.md) · [Licencja MIT](LICENSE)

**[Strona projektu](https://breathworklabs.github.io/winerift/pl.html)** · [Film 48 s](https://breathworklabs.github.io/winerift/pl.html#demo) · [Porównanie launcherów (EN)](docs/COMPARISON.md)

![Biblioteka WineRift z ulubionymi grami, okładkami i menu sortowania](docs/screenshots/library-pl.png)

*Biblioteka demonstracyjna z 12 prawdziwymi tytułami i symulowanymi sesjami. Zrzuty nie potwierdzają zgodności gier. Okładki pochodzą z [osobno licencjonowanych grafik](ARTWORK_CREDITS.md). Beta nie pobiera ich ze Steam.*

**Beta.5 dla Linuksa x86-64** dodaje [bibliotekę Steam](docs/STEAM.md), wykrywanie lokalnych instalacji, kolekcje i pomiar czasu. Połącz konto w przeglądarce, żeby zobaczyć także gry do instalacji. Paczka łączy się z `steam.breathworklabs.com` i przekazuje instalację klientowi Steam. Nie potrzebujesz własnego klucza API.

Możesz też [połączyć konta GOG i Epic Games](docs/STORES.md), instalować, aktualizować i uruchamiać gry. WineRift pobiera osobno narzędzia gogdl i Legendary. Nie musisz instalować aplikacji Heroic.

Wersja ze źródeł wymaga [skonfigurowania usługi Steam](steam-service/README.md) do synchronizacji konta. Udostępnia także pobieranie przez WineRift Native z zatwierdzeniem kodem QR w Steam Guard. Niektóre gry wymagają klienta Steam przy uruchamianiu.

<details>
<summary>Zobacz ulubione i sortowanie · GIF</summary>

![Zobacz ulubione i sortowanie](docs/media/library.gif)

</details>

## Co zyskujesz z WineRift?

**Zachowujesz ustawienia, które działają.** Jedna gra wymaga konkretnej wersji Wine, a druga działa pod Protonem z wyłączonym dostępem do sieci. Zapisz osobny profil dla każdej z nich. Sprawdzone ustawienia możesz wykorzystać jako szablon w kolejnej grze, zachowując jej własny plik EXE, katalog roboczy i prefiks.

**Wracasz do niedokończonej instalacji.** Instalator zakończył pracę, ale aplikacja została zamknięta przed wyborem pliku EXE? Otwórz **Dodaj grę → Niedokończone instalacje → Wznów**. Wskaż plik gry, a kreator wykorzysta przygotowane już środowisko Windows. Możesz też zaimportować grę zainstalowaną wcześniej przez Wine.

**Testujesz mody bez nadpisywania oryginałów.** W obsługiwanych grach WineRift nakłada pliki modów na czas rozgrywki. Sprawdź konflikty, zmień kolejność paczek lub uruchom grę bez modów. Ta funkcja beta wymaga Firejail, Bubblewrap z obsługą warstw i zgodnego systemu plików. [Możliwości i ograniczenia modów](docs/MODS.md)

**Chronisz postępy w grze.** Wskaż folder zapisów i zrób kopię przed eksperymentami z konfiguracją. W razie potrzeby przywrócisz ją w aplikacji. Sprawdź, gdzie gra zapisuje postępy, szczególnie gdy używasz modów.

**Łatwiej ustawiasz grafikę.** W obsługiwanych konfiguracjach Wine możesz zarządzać DXVK. Wybieraj presety ReShade i sprawdzaj w logu, które shadery udało się skompilować. W nowej konfiguracji ReShade klawisz **Delete** otwiera menu, a **End** przełącza efekty. Istniejące skróty pozostają bez zmian. [Instrukcja ReShade](docs/RESHade.md)

## W co dziś zagrać?

Posortuj bibliotekę według ostatniego uruchomienia, żeby wrócić do przerwanej gry. Sortowanie według czasu gry pokaże, którym tytułom poświęcasz najwięcej czasu. W historii sesji sprawdzisz, kiedy i jak długo grasz.

![Statystyki rozgrywki w przykładowej bibliotece WineRift](docs/screenshots/stats-pl.png)

<details>
<summary>Zobacz historię sesji · GIF</summary>

![Zobacz historię sesji](docs/media/stats.gif)

</details>

## Pierwsze kroki na Linuksie x86-64

1. **Zainstaluj WineRift.** Na Ubuntu polecamy [pakiet .deb](packaging/INSTALL-PL.md). Możesz też użyć AppImage lub [uruchomić aplikację ze źródeł](docs/GUIDE-PL.md). Gry i środowiska Wine instalujesz osobno.
2. **Dodaj grę.** Wybierz zaufany instalator Windows lub istniejącą grę. Sprawdź plik EXE i katalog roboczy, a następnie wybierz zgodne środowisko.
3. **Sprawdź uprawnienia i zagraj.** Przed pierwszym startem sprawdź prywatny katalog gry i dostęp do sieci. Gdy ustalisz, gdzie gra zapisuje postępy, skonfiguruj kopie zapasowe.

### Połączenia sieciowe w becie

**Pakiety testowe beta.5** blokują wyszukiwanie gier, okładek i wiadomości wydawców w Steam oraz zapytania do HowLongToBeat. Dotyczy to także wcześniej włączonych integracji. W wersji ze źródeł możesz włączyć te usługi osobno. Gry, instalatory, linki w przeglądarce i pobieranie środowisk nadal mogą korzystać z sieci. WineRift sprawdza aktualizacje na GitHubie przy starcie, najwyżej raz na 24 godziny. Możesz to wyłączyć w **Ustawieniach → System i aktualizacje**.

Biblioteka i historia sesji zostają na Twoim komputerze, domyślnie w `~/.config/wine-game-manager`. Prefiksy i zapisy mogą znajdować się w innych katalogach. Warto zrobić ich osobną kopię.

[Prywatność](PRIVACY.md) · [Zasady dystrybucji](docs/DISTRIBUTION.md) · [Zgłoś błąd](https://github.com/breathworklabs/winerift/issues/new/choose) · [Bezpieczeństwo](SECURITY.md) · [Historia zmian](CHANGELOG.md) · [Licencje zależności](THIRD_PARTY_NOTICES.txt)
