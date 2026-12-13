# ReShade i DXVK

## Jak sprawdzić grę

1. Otwórz kartę gry i wybierz **ReShade i presety**. Diagnostyka wymaga zapisanego EXE. Przy grze uruchamianej skryptem można ręcznie wskazać EXE w ustawieniach. Aplikacja nie edytuje skryptów.
2. **Diagnostyka grafiki → Sprawdź logi** odczytuje lokalne pliki. Wersja pochodzi z ReShade.log. Konfiguracja skrótów pochodzi z ReShade.ini. Nazwa presetu z biblioteki pojawia się przy identycznej zawartości plików. Po zmianach w grze możesz zobaczyć samą nazwę pliku docelowego.
3. Przy starszym logu uruchom grę, zamknij ją i ponów sprawdzenie. Licznik pokazuje, ile plików FX wymaganych przez wybrany preset występuje we wpisach o udanej kompilacji. Znak zapytania oznacza brak potwierdzenia. W grze otwórz menu i przełącz efekty, aby sprawdzić obraz.

## Konfiguracja

Nowy plik INI otrzymuje **Delete** do otwierania menu i **End** do przełączania efektów. Istniejący INI zachowuje swoje ustawienia podczas instalacji. W sekcji **Skróty klawiszowe** wybierz klawisze i kliknij **Zapisz skróty**. Przycisk **Domyślne · Delete / End** ustawia obie listy. Zapis zmienia tylko skróty w sekcji INPUT. Opcja **Naprawa i kopia ustawień → Napraw konfigurację** ustawia również lokalne katalogi shaderów, tekstur i plik ReShadePreset.ini, jeśli istnieją. **Przywróć ReShade.ini** odtwarza stan sprzed pierwszej zmiany konfiguracji. Kopia zostaje zachowana do przywrócenia. Dotyczy wyłącznie pliku INI ustawień.

**Zastosuj preset** kopiuje wybrany plik do katalogu gry oraz ustawia CurrentPresetPath i PresetPath. Poprzedni plik presetu pozostaje obok jako ReShadePreset.ini.before-… . **Zapisz preset tej gry** pozwala nadać własną nazwę aktywnemu presetowi. Zachowaj własny preset przed eksperymentami.

| Preset | Zawartość |
| --- | --- |
| Natural | Delikatny CAS i niewielka korekta DPX |
| Balanced | CAS, Levels 5–250 i DPX |
| Vivid | Oryginalny wariant Domyślny z CAS, Levels 16–235, DPX i Technicolor2 |
| Sharp | Wyłącznie CAS |

ReShade można skopiować z innej gry albo wskazać zaufany lokalny ReShade64.dll oraz bibliotekę z katalogami Shaders i Textures. Własne instalacje aplikacji mają znacznik w .steam-reshade-backup. Przy wykryciu znacznika i dxgi.dll aplikacja dodaje dxgi=n,b do środowiska procesu Wine lub Proton dla gry z kreatora. Nie zmienia globalnych ustawień Wine. Instalacja i usuwanie ReShade mają osobną kopię plików sprzed instalacji.

## DXVK

Przycisk **Instaluj DXVK** jest przeznaczony dla gier z kreatora Wine z włączonym Firejail, osobnym prefixem Windows 64-bit i dostępnym systemowym Winetricks. Proton zarządza własnymi bibliotekami. Wykrywanie dla Wine sprawdza system32/d3d11.dll, system32/dxgi.dll oraz ich nadpisania w user.reg. Nie potwierdza użycia bibliotek przez działającą grę.

Po potwierdzeniu aplikacja sprawdza archiwum w ~/.cache/winetricks/dxvk. Jeśli brakuje zgodnego pliku, pobiera [DXVK 3.2.1](https://github.com/doitsujin/dxvk/releases/tag/v3.2.1) z oficjalnego repozytorium. Przed instalacją sprawdza SHA-256 zapisany w electron/dxvk-package.cjs. Winetricks działa w Firejail bez sieci. Integrację sprawdzono na lokalnym Winetricks 20250102 z funkcją helper_dxvk.

**Cofnij instalację DXVK** jest dostępne dla kopii utworzonej przez menedżer w katalogu .dxvk-backup. Przywracanie sprawdza sumy plików, przywraca biblioteki i wpisy DXVK, zachowując inne ustawienia rejestru. Jeśli instalacja się nie powiedzie, menedżer próbuje przywrócić poprzedni stan. Nie usuwaj katalogu kopii przed sprawdzeniem wyniku.

## Testy

Uruchom `npm test`, `npm run build` oraz `xvfb-run -a node scripts/smoke-graphics.cjs`. Test interfejsu działa na tymczasowej bibliotece i sprawdza odczyt logu, naprawę skrótów, przywrócenie ustawień i wybór presetu. Nie uruchamia gry.

## Weryfikacja w grach 13.12.2026

- Dave the Diver 1.0.6.2018 na kopii prefixu Wine 11.23 z DXVK 3.2.1 i Firejail bez sieci. Gra dwa razy dotarła do menu, a Delete otworzył panel w obu sesjach. Po ustawieniu KeyEffects na 35 w kopii klawisz End przełączał efekty. Oryginał miał KeyEffects ustawione na 0 i pozostał bez zmian.
- Timberborn na Proton Experimental 11.0 z dodatkowej biblioteki Steam. Delete otworzył panel, a End wyłączył i ponownie włączył efekty na ekranie języka.
- Kopia Dave na Proton Experimental z osobnym prefixem kończyła pracę przed menu. Log wskazywał brak steamclient64.dll podczas SteamAPI_Init. Sama inicjalizacja ReShade w logu nie potwierdza działania gry.
