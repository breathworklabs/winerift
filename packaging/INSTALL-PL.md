# WineRift 0.1.0 — lokalne wydanie testowe dla Linux x86-64

Wybierz jeden format. Zamknij aplikację przed instalacją lub aktualizacją. W katalogu wydania sprawdź spójność plików poleceniem `sha256sum -c SHA256SUMS`. Sumy kontrolne nie potwierdzają tożsamości autora. Wykonuj poniższe polecenia tylko dla plików z zaufanego źródła.

**Kontakt** — BartSo, hello@breathworklabs.com. Opis przetwarzania danych znajduje się w PRIVACY.md. Archiwum runtime-sources zawiera źródła programu startowego AppImage i instrukcję jego ponownego zbudowania. Nie jest potrzebne do uruchomienia gry.

Jeżeli wydaniu towarzyszą WineRift-public.asc i SHA256SUMS.asc, sprawdź odcisk klucza przez niezależny kanał przed użyciem. W tymczasowym katalogu GPG zaimportuj klucz i zweryfikuj podpis. Następnie zweryfikuj sumy wszystkich plików.

```sh
gpg --show-keys --fingerprint WineRift-public.asc
keyring=$(mktemp -d)
gpg --homedir "$keyring" --import WineRift-public.asc
gpg --homedir "$keyring" --verify SHA256SUMS.asc SHA256SUMS && sha256sum -c SHA256SUMS
```

## Ubuntu — zalecany pakiet .deb

Wersja ze źródeł i AppImage korzystają z pakietów `wmctrl` i `x11-utils`, aby przywrócić ukryte okna instalatora Wine na pasku zadań w zgodnych środowiskach X11.

W katalogu wydania wykonaj:

```sh
sudo apt install ./wine-game-manager_0.1.0-10_amd64.deb
winerift
```

Pakiet instaluje program w /opt/wine-library, skrót oraz profil AppArmor. Aktualizacja polega na instalacji nowszego pakietu. Odinstalowanie przez `sudo apt remove wine-game-manager` zachowuje bibliotekę i gry.

Jeżeli masz też lokalny prototyp, jego skrót w ~/.local/share/applications ma pierwszeństwo przed systemowym. Aby przetestować konkretnie pakiet, zamknij prototyp i uruchom /usr/bin/wine-game-manager.

## AppImage

Wymagane są FUSE, Firejail i Python 3 oraz środowisko Wine lub Proton. Dla modów potrzebny jest Bubblewrap z obsługą OverlayFS. Program korzysta z systemowych bibliotek graficznych.

Na systemach z dostępnymi przestrzeniami nazw użytkownika wykonaj:

```sh
chmod +x WineRift-0.1.0-x86_64.AppImage
./WineRift-0.1.0-x86_64.AppImage
```

Przy ograniczeniach AppArmor w Ubuntu 26.04 użyj pakietu .deb albo zainstaluj AppImage i dołączony profil pod stałymi ścieżkami. Poniższe polecenia zastępują poprzednią kopię pod tymi ścieżkami. Sprawdź zawartość profilu przed instalacją.

```sh
sudo install -Dm755 WineRift-0.1.0-x86_64.AppImage /opt/wine-library-appimage/Wine-Library.AppImage
sudo install -m644 wine-library-appimage /etc/apparmor.d/wine-library-appimage
sudo apparmor_parser -r /etc/apparmor.d/wine-library-appimage
/opt/wine-library-appimage/Wine-Library.AppImage
```

Przy aktualizacji zastąp zamknięty AppImage nowszym plikiem. Wariant przenośny usuwasz przez usunięcie samego pliku. Wariant z profilem z powyższej instalacji usuniesz po zamknięciu programu:

```sh
sudo apparmor_parser -R /etc/apparmor.d/wine-library-appimage
sudo unlink /etc/apparmor.d/wine-library-appimage
sudo unlink /opt/wine-library-appimage/Wine-Library.AppImage
sudo rmdir /opt/wine-library-appimage
```

Oba formaty korzystają z tej samej biblioteki w katalogu danych użytkownika (domyślnie ~/.config/wine-game-manager). AppImage nie przenosi biblioteki razem z plikiem. Przed testem na właściwej bibliotece wykonaj jej kopię i osobno zabezpiecz zapisy gier. Integracje sieciowe są opcjonalne. Nie uruchamiaj aplikacji jako root ani z wyłączonym sandboxem.
