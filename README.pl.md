# WineRift

**Steam, GOG, Epic Games i lokalne gry Windows w jednej bibliotece na Linuksie.** Zobacz, co masz już na dysku, wybierz Wine lub Proton dla lokalnej gry i wróć do ostatniej sesji. WineRift jest darmowy, ma otwarty kod i działa bez konta WineRift.

[English](README.md) · **[Pobierz betę v0.1.0-beta.5](https://github.com/breathworklabs/winerift/releases/tag/v0.1.0-beta.5)** · [Instalacja](packaging/INSTALL-PL.md) · [Instrukcja](docs/GUIDE-PL.md) · [Współpraca](CONTRIBUTING.md) · [Licencja MIT](LICENSE)

**[Strona projektu](https://breathworklabs.github.io/winerift/pl.html)** · [Film 48 s](https://breathworklabs.github.io/winerift/pl.html#demo) · [Porównanie launcherów (EN)](docs/COMPARISON.md)

![Biblioteka WineRift beta.5 z grami lokalnymi, Steam, GOG i Epic Games oraz filtrami stanu instalacji](docs/screenshots/library-pl.png)

*Przykładowa biblioteka z 12 grami. Konta, przypisanie gier do sklepów, rozmiary, pobieranie i sesje są symulowane. Dostępność i zgodność gier mogą się różnić. [Autorzy okładek i licencje](ARTWORK_CREDITS.md).*

## Co oferuje wersja beta.5?

| Źródło | Jak działa w pakietach .deb i AppImage | Zrzut ekranu |
| --- | --- | --- |
| [Steam](docs/STEAM.md) | Wykryj gry z dysku bez logowania. Połącz konto w przeglądarce, żeby zsynchronizować widoczne gry i czas gry. Instalację potwierdzasz w kliencie Steam. | [Lista gier Steam](docs/screenshots/steam-pl.png) |
| [GOG](docs/STORES.md) | Wybierz język, Wine lub Proton i zdecyduj, czy pobrać posiadane dodatki. Sprawdź szacowany rozmiar pobierania i miejsce potrzebne na dysku. | [Instalacja z DLC](docs/screenshots/gog-pl.png) |
| [Epic Games](docs/STORES.md) | Dodawaj gry do kolejki, wstrzymuj i wznawiaj pobieranie. Sprawdzaj aktualizacje i naprawiaj pliki gry. | [Kolejka pobierania](docs/screenshots/epic-pl.png) |

W sekcji **Źródła** pierwsza liczba przy sklepie oznacza gry zainstalowane, a druga wszystkie tytuły. Filtry **Zainstalowane** i **Do instalacji** pozwalają przeglądać kilka sklepów naraz. Wciśnij **Ctrl+F**, żeby wyszukać grę. Własne kolekcje mogą łączyć gry z różnych źródeł.

<details>
<summary>Zobacz filtry biblioteki i widok listy Steam · GIF</summary>

![Przełączanie filtra zainstalowanych gier i widoku listy Steam](docs/media/library-pl.gif)

</details>

Synchronizacja Steam korzysta z `steam.breathworklabs.com`. Nie potrzebujesz własnego klucza API. Obsługa GOG i Epic Games jest eksperymentalna. Przy pierwszym połączeniu WineRift pobiera osobno gogdl lub Legendary. Nie musisz instalować Heroic. Zapisy gier GOG i Epic pozostają lokalne.

<details>
<summary>Różnice w wersji ze źródeł</summary>

Do synchronizacji Steam ze źródeł potrzebujesz [skonfigurowanej usługi](steam-service/README.md). Ta wersja udostępnia również pobieranie przez WineRift Native z zatwierdzeniem kodem QR w Steam Guard. Niektóre gry wymagają klienta Steam przy uruchamianiu.

</details>

## Co zyskujesz z WineRift?

**Zachowujesz ustawienia, które działają.** Jedna gra wymaga konkretnej wersji Wine, a druga działa pod Protonem z wyłączonym dostępem do sieci. Zapisz osobny profil dla każdej z nich. Sprawdzone ustawienia możesz wykorzystać jako szablon w kolejnej grze, zachowując jej własny plik EXE, katalog roboczy i prefiks.

**Wracasz do niedokończonej instalacji.** Instalator zakończył pracę, ale aplikacja została zamknięta przed wyborem pliku EXE? Otwórz **Dodaj grę → Niedokończone instalacje → Wznów**. Wskaż plik gry, a kreator wykorzysta przygotowane już środowisko Windows. Możesz też zaimportować grę zainstalowaną wcześniej przez Wine.

**Testujesz mody bez nadpisywania oryginałów.** W obsługiwanych grach WineRift nakłada pliki modów na czas rozgrywki. Sprawdź konflikty, zmień kolejność paczek lub uruchom grę bez modów. Ta funkcja beta wymaga Firejail, Bubblewrap z obsługą warstw i zgodnego systemu plików. [Możliwości i ograniczenia modów](docs/MODS.md)

**Chronisz postępy w grze.** Wskaż folder zapisów i zrób kopię przed eksperymentami z konfiguracją. W razie potrzeby przywrócisz ją w aplikacji. Sprawdź, gdzie gra zapisuje postępy, szczególnie gdy używasz modów.

**Łatwiej ustawiasz grafikę.** W obsługiwanych konfiguracjach Wine możesz zarządzać DXVK. Wybieraj presety ReShade i sprawdzaj w logu, które shadery udało się skompilować. W nowej konfiguracji ReShade klawisz **Delete** otwiera menu, a **End** przełącza efekty. Istniejące skróty pozostają bez zmian. [Instrukcja ReShade](docs/RESHade.md)

**Miejsce na dysku.** Posortuj gry według rozmiaru. W ustawieniach sprawdzisz, ile miejsca zajmują na poszczególnych dyskach. Symbol ≈ oznacza szacunek.

**Streaming.** Wybierz gry do udostępnienia przez Sunshine i uruchamiaj je na drugim urządzeniu z Moonlight. [Konfiguracja i ograniczenia](docs/GUIDE-PL.md#streaming-przez-sunshine-i-moonlight)

## Ile czasu spędzasz w grze?

Porównaj ostatnie 7 dni, 30 dni lub całą historię. W tabeli sesji znajdziesz datę, godzinę rozpoczęcia i długość rozgrywki. WineRift pokazuje czas raportowany przez Steam osobno, żeby nie sumować tych samych sesji dwa razy.

![Statystyki WineRift z osobnymi rankingami WineRift i Steam, wykresem tygodniowym i historią sesji](docs/screenshots/stats-pl.png)

<details>
<summary>Zobacz zmianę zakresu dat i historię sesji · GIF</summary>

![Przełączanie między ostatnim tygodniem a całą historią w WineRift](docs/media/stats-pl.gif)

</details>

## Pierwsze kroki na Linuksie x86-64

1. **Zainstaluj WineRift.** Na Ubuntu polecamy [pakiet .deb](packaging/INSTALL-PL.md). Możesz też użyć AppImage lub [uruchomić aplikację ze źródeł](docs/GUIDE-PL.md). Gry i środowiska Wine instalujesz osobno.
2. **Wybierz źródło.** Połącz konto w ustawieniach lub wybierz **Dodaj grę** i wskaż zaufany instalator Windows albo istniejącą grę.
3. **Sprawdź uprawnienia i zagraj.** Przed pierwszym startem sprawdź prywatny katalog gry i dostęp do sieci. Gdy ustalisz, gdzie gra zapisuje postępy, skonfiguruj kopie zapasowe.

### Połączenia sieciowe w becie

**Pakiety testowe beta.5** wyłączają wyszukiwanie w sklepie Steam, pobieranie zdalnych grafik i wiadomości wydawców ze Steam oraz zapytania do SteamCMD.net i HowLongToBeat. Dotyczy to także wcześniej włączonych integracji. W wersji ze źródeł możesz włączyć te usługi osobno. Gry, instalatory, linki w przeglądarce i pobieranie środowisk nadal mogą korzystać z sieci. WineRift sprawdza aktualizacje na GitHubie przy starcie, najwyżej raz na 24 godziny. Możesz to wyłączyć w **Ustawieniach → System i aktualizacje**.

Biblioteka i historia sesji zostają na Twoim komputerze, domyślnie w `~/.config/wine-game-manager`. Prefiksy i zapisy mogą znajdować się w innych katalogach. Warto zrobić ich osobną kopię.

[Prywatność](PRIVACY.md) · [Zasady dystrybucji](docs/DISTRIBUTION.md) · [Zgłoś błąd](https://github.com/breathworklabs/winerift/issues/new/choose) · [Bezpieczeństwo](SECURITY.md) · [Historia zmian](CHANGELOG.md) · [Licencje zależności](THIRD_PARTY_NOTICES.txt)
