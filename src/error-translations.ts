// Translations of application-generated errors; external error details remain intact.
export const englishErrors: Record<string, string> = {
  'Zakończ grę przed aktualizacją APK.': 'Exit the game before updating the APK.',
  'Zakończ synchronizację Wi-Fi przed aktualizacją APK.': 'Finish Wi-Fi sync before updating the APK.',
  'Zakończ transfer przed aktualizacją APK.': 'Finish the transfer before updating the APK.',
  'Niezgodny podpis APK. Użyj pakietu z poprzednim podpisem. Nie usuwaj aplikacji ani jej danych.':
    'The APK signature differs. Use a package with the original signature. Keep the app and its data.',
  'Brak miejsca na APK w pamięci wewnętrznej urządzenia.': 'Insufficient internal storage for the APK.',
  'Android odmówił instalacji. Odblokuj urządzenie i potwierdź instalację przez USB.':
    'Android denied the installation. Unlock the device and confirm the USB installation.',
  'Podłącz jedno autoryzowane urządzenie USB.': 'Connect one authorized USB device.',
  'Brak lokalnego APK. Zbuduj wersję debug i uruchom scripts/install-cli.sh.':
    'Local APK missing. Build the Android debug app and run scripts/install-cli.sh.',
  'Zmieniono urządzenie lub wersję APK. Odśwież połączenie.':
    'The device or APK version has changed. Refresh the connection.',
  'Niezgodna suma kontrolna lokalnego APK. Ponów instalację narzędzia na PC.':
    'Local APK checksum mismatch. Reinstall the PC helper.',
  'Nie potwierdzono wersji po instalacji. Sprawdź połączenie USB i odśwież.':
    'Could not verify the installed version. Check the USB connection and refresh.',
  'Nie udało się odczytać wersji Androida.': 'Could not read the Android version.',
  'Nie udało się ustalić wersji WineRift na urządzeniu.':
    'Could not read the WineRift version on the device.',
  'Niekompletny lokalny pakiet WineRift Android.': 'The local WineRift Android package is incomplete.',
  'Niedokończone przywracanie zapisów. Zamknij gry i uruchom ponownie WineRift.':
    'Save restoration incomplete. Close games and restart WineRift.',
  'Nieprawidłowa ścieżka gry.': 'Invalid game path.',
  'Firejail ukrywa tę ścieżkę w HOME.': 'Firejail hides this path under HOME.',
  'Nieprawidłowy prywatny katalog gry.': 'Invalid private game directory.',
  'Nie można dopasować profilu Windows. Uruchom grę i sprawdź folder zapisów.':
    'Cannot match the Windows profile. Start the game and check the save folder.',
  'Nie można dopasować zapisów. Wskaż wydzielony folder zapisów i sprawdź nazwy plików.':
    'Unable to map saves. Select a dedicated save folder and check the file names.',
  'Sprawdź format i zgodność EXE oraz DLL ReShade (32 lub 64 bity).':
    'Check that the game EXE and ReShade DLL are valid and both 32-bit or both 64-bit.',
  'Nie udało się przywrócić wszystkich plików. Zachowano katalog:':
    'Could not restore all files. Retained directory:',
  'Nieobsługiwana biblioteka ReShade.': 'Unsupported ReShade library.',
  'Zamknij gry, Wine, Proton i Firejail przed zmianą modów.':
    'Close games, Wine, Proton and Firejail before changing mods.',
  'Sprawdź zapisy w katalogu gry. Wskaż osobny folder zapisów i wyłącz mody, które zmieniają jego pliki. Wybierz „Graj bez modów”, aby zachować postęp.':
    'Check the saves inside the game folder. Select a dedicated save folder and disable mods that change its files. Choose Play without mods to preserve your progress.',
  'Nie można bezpiecznie wyznaczyć katalogu gry.': 'Cannot safely identify the game directory.',
  'Wybierz osobny folder moda lub plik ZIP spoza katalogu gry.':
    'Choose a separate mod folder or ZIP outside the game directory.',
  'Nieprawidłowa ścieżka w paczce.': 'Invalid path in package.',
  'Paczka zawiera dowiązanie lub plik specjalny.': 'The package contains a link or a special file.',
  'Paczka zawiera kod wykonywalny.': 'The package contains executable code.',
  'Przekroczono limit paczki (2 GiB lub 10 000 wpisów).': 'Package limit exceeded (2 GiB or 10,000 entries).',
  'Powtórzona ścieżka w paczce.': 'Duplicate package path.',
  'Paczka jest pusta.': 'Empty package.',
  'Nieobsługiwany typ pliku': 'Unsupported file type',
  'Konflikt pliku i katalogu lub dowiązanie': 'File and directory conflict or link',
  'Niejednoznaczna pisownia ścieżki': 'Ambiguous path spelling',
  'Katalog gry zmienił się. Sprawdź ścieżkę pliku EXE.': 'Game folder changed. Check the EXE path.',
  'Nieprawidłowa konfiguracja Firejail.': 'Invalid Firejail configuration.',
  'Instalator jest już uruchomiony.': 'The installer is already running.',
  'Nieprawidłowa biblioteka DLL.': 'Invalid DLL.',
  'Niebezpieczna ścieżka katalogu Wine.': 'Unsafe Wine directory.',
  'Nieprawidłowy plik user.reg.': 'Invalid user.reg file.',
  'Brak kompletnego pakietu DXVK i VKD3D-Proton.': 'No complete DXVK and VKD3D-Proton package found.',
  'Nie udało się pobrać składnika z Microsoft.': 'Could not download the component from Microsoft.',
  'Nieprawidłowy pakiet Microsoft.': 'Invalid Microsoft package.',
  'Wymagana jest gra Wine z kreatora z włączonym Firejail i osobnym prefixem.':
    'Requires a wizard-managed Wine game with Firejail enabled and a dedicated prefix.',
  'Winetricks odnotował już instalację tego składnika.':
    'Winetricks has already recorded installation of this component.',
  'Winetricks nie potwierdził instalacji składnika.':
    'Winetricks did not confirm installation of the component.',

  'Nie udało się sprawdzić aktualizacji DXVK.': 'Could not check for DXVK updates.',
  'Nie można potwierdzić wydania DXVK.': 'Could not verify the DXVK release.',

  'Środowisko jest niedostępne. Odśwież listę.': 'Runtime unavailable. Refresh the list.',
  'Brak miejsca na nowe środowisko.': 'Insufficient space for a new runtime.',
  'Ta wersja jest już zachowana.': 'This version is already saved.',
  'Zamknij gry, Wine, Proton i Firejail przed zmianą środowiska.':
    'Close games, Wine, Proton and Firejail before changing runtimes.',
  'Nie udało się potwierdzić wiarygodności pakietu WineHQ.': 'Could not verify the WineHQ package.',
  'Nie udało się pobrać danych z WineHQ.': 'Could not download data from WineHQ.',
  'Instalacja WineHQ jest dostępna dla Ubuntu 26.04 amd64.':
    'WineHQ installation is available on Ubuntu 26.04 amd64.',

  'Niebezpieczna ścieżka zapisu lub dowiązanie.': 'Unsafe save path or symbolic link.',
  'Kopia jest niekompletna lub uszkodzona.': 'The backup is incomplete or corrupt.',
  'Brak miejsca na bezpieczne skopiowanie zapisów.': 'Not enough space to safely back up saves.',
  'Za dużo plików do sprawdzenia. Wybierz mniejszy katalog.':
    'Too many files to scan. Choose a smaller folder.',
  'Zamknij gry, Wine, Proton i Firejail przed zmianą zapisów.':
    'Close games, Wine, Proton and Firejail before changing saves.',
  'Nie znaleziono plików zapisów.': 'No save files found.',
  'Nieprawidłowa operacja na zapisach.': 'Invalid save operation.',
  'Lista zapisów zmieniła się. Sprawdź ją ponownie.': 'The save list changed. Review it again.',

  'Wybierz katalog docelowy poza katalogiem domowym.': 'Choose a destination outside your home directory.',
  'Anulowano import gry.': 'Game import cancelled.',
  'Wybierz osobny folder gry w katalogu domowym zawierający wybrany EXE.':
    'Choose a dedicated game folder in your home directory containing the selected EXE.',
  'Folder gry zawiera dowiązanie lub plik specjalny. Import zablokowany.':
    'The game folder contains a symbolic link or special file. Import blocked.',
  'Brak miejsca na kopię gry.': 'Not enough space for the game copy.',
  'Pliki gry zmieniły się podczas importu. Spróbuj ponownie.': 'Game files changed during import. Try again.',

  'Zamknij Wine, Proton i Firejail przed przeniesieniem plików do kosza.':
    'Close Wine, Proton and Firejail before moving files to the trash.',
  'Katalog zmienił się po potwierdzeniu. Sprawdź ścieżki i spróbuj ponownie.':
    'The directory changed after confirmation. Check the paths and try again.',
  'Nie ukończono usuwania. Przywróć z kosza przeniesione katalogi:':
    'Removal was interrupted. Restore these folders from the trash:',

  'Nieprawidłowe środowisko profilu.': 'Invalid profile runtime.',
  'Nieprawidłowe zależności profilu.': 'Invalid profile dependencies.',
  'Profil wymaga innego środowiska.': 'The profile requires another runtime.',

  'Nieprawidłowy plik DXVK lub dowiązanie symboliczne.': 'Invalid DXVK file or symbolic link.',

  'DXVK jest już zainstalowany.': 'DXVK is already installed.',
  'DXVK wymaga gry z kreatora Wine, aktywnego Firejail i dostępnego prefixu.':
    'DXVK requires a wizard-managed Wine game, enabled Firejail and an accessible prefix.',
  'Instalacja DXVK przekroczyła limit czasu.': 'DXVK installation timed out.',
  'Instalacja DXVK przez winetricks wymaga pobrania pakietu z internetu.':
    'Installing DXVK via Winetricks requires downloading a package.',
  'Istnieje już kopia DXVK. Przywróć ją przed ponowną instalacją.':
    'A DXVK backup already exists. Restore it before reinstalling.',
  'Kopia DXVK zawiera nieprawidłową ścieżkę.': 'Invalid path in DXVK backup.',
  'Kopia rejestru Wine jest uszkodzona.': 'Wine registry backup is damaged.',
  'Nie znaleziono Firejail lub winetricks.': 'Firejail or Winetricks not found.',
  'Nie znaleziono kopii DXVK do przywrócenia.': 'No DXVK backup to restore.',
  'Nieprawidłowa kopia DXVK.': 'Invalid DXVK backup.',
  'Plik kopii DXVK jest uszkodzony.': 'A DXVK backup file is damaged.',
  'Prefix Wine musi znajdować się w katalogu prefix gry.':
    'The Wine prefix must be in the game’s prefix directory.',
  'Prefix Wine nie ma pliku user.reg.': 'The Wine prefix is missing user.reg.',
  'Winetricks nie zainstalował DXVK lub nie ustawił nadpisania bibliotek.':
    'Winetricks did not install DXVK or did not set the DLL overrides.',
  'ReShadePreset.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.':
    'ReShadePreset.ini is not a regular file. Operation cancelled.',
  'Brak zweryfikowanej kopii DXVK w pamięci podręcznej.': 'No verified DXVK archive in the cache.',
  'Nie udało się pobrać pakietu DXVK.': 'Could not download DXVK.',
  'Pakiet DXVK jest zbyt duży.': 'DXVK package too large.',
  'Nieprawidłowa suma SHA-256 pakietu DXVK.': 'DXVK SHA-256 verification failed.',

  'Kopia konfiguracji ReShade nie jest zwykłym plikiem.':
    'The ReShade configuration backup is not a regular file.',
  'Znacznik kopii konfiguracji ReShade jest nieprawidłowy.': 'Invalid ReShade configuration backup marker.',
  'Znaleziono sprzeczne kopie konfiguracji ReShade.': 'Conflicting ReShade configuration backups found.',
  'Kopia konfiguracji wskazuje, że plik ReShade.ini wcześniej nie istniał.':
    'The backup indicates ReShade.ini did not previously exist.',
  'Kopia konfiguracji ReShade zawiera plik, którego obecnie brakuje.':
    'The ReShade backup contains a currently missing file.',
  'Nieprawidłowy klawisz ReShade. Użyj End, Home, Insert, Delete lub F1–F12. Dla efektów wpisz 0, aby wyłączyć skrót.':
    'Invalid ReShade key. Choose End, Home, Insert, Delete or F1–F12. Use 0 to disable the effects shortcut.',
  'Nie udało się naprawić ReShade.ini. Kopia ustawień:': 'Could not repair ReShade.ini. Settings backup:',

  'DXVK można zmienić tylko w prefixie Wine utworzonym przez kreator.':
    'DXVK can only be changed in a Wine prefix created by the wizard.',
  'Nie wykryto instalacji ReShade.': 'No ReShade installation detected.',
  'Nieznana operacja graficzna.': 'Unknown graphics operation.',
  'Potwierdź zmianę ustawień wybranej gry.': 'Confirm the settings change for the selected game.',
  'Trwa uruchamianie gry lub zmiana ustawień grafiki. Spróbuj ponownie.':
    'A game is starting or graphics settings are being changed. Try again.',
  'Nieprawidłowa ścieżka pliku EXE gry.': 'Invalid game executable path.',
  'Plik EXE gry nie jest zwykłym plikiem.': 'The game executable is not a regular file.',
  'Aktywny preset ma nieprawidłowy format.': 'Invalid active preset format.',
  'Aktywny preset wskazuje poza katalog gry.': 'The active preset points outside the game folder.',
  'Nie znaleziono ReShade.ini dla tej gry.': 'No ReShade.ini found for this game.',
  'Nieprawidłowy rozmiar pliku ReShade.ini.': 'Invalid ReShade.ini file size.',
  'Nie znaleziono aktywnego pliku presetu.': 'Active preset file not found.',
  'Nie znaleziono prawidłowej kopii konfiguracji ReShade.':
    'No valid backup of the ReShade configuration found.',
  'ReShade.ini nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.':
    'ReShade.ini is not a regular file. Operation cancelled.',
  'ReShadePreset.ini nie jest zwykłym plikiem.': 'ReShadePreset.ini is not a regular file.',

  'Brak środowiska użytego podczas instalacji. Przywróć je i odśwież listę.':
    'The installation runtime is missing. Restore it and refresh the list.',
  'Nie można otworzyć logu:': 'Could not open the log:',
  'Nieprawidłowy rejestr instalacji.': 'Invalid installation registry.',
  'Nie można odczytać rejestru instalacji:': 'Could not read the installation registry:',
  'Nieprawidłowa sesja instalacji.': 'Invalid installation session.',
  'Nie można porzucić instalacji, która jest aktualnie uruchomiona.':
    'Cannot discard a running installation.',
  'Nie znaleziono sesji instalacji.': 'Installation session not found.',
  'Nie znaleziono logu tej instalacji.': 'Installation log not found.',
  'Sesja instalacji nie jest już dostępna.': 'This installation session is no longer available.',
  'Ta instalacja nie jest gotowa do zapisania. Sprawdź log albo uruchom nową instalację.':
    'This installation is not ready to save. Check the log or start a new installation.',
  'Środowisko instalacji nie zostało w pełni przygotowane. Sprawdź log lub porzuć tę sesję.':
    'Installation setup is incomplete. Check the log or discard this session.',
  'Dysk lub katalog gry jest niedostępny. Podłącz właściwy dysk i spróbuj ponownie.':
    'Game drive or folder unavailable. Connect the correct drive and try again.',
  'Katalog gry jest niedostępny. Podłącz właściwy dysk i spróbuj ponownie.':
    'Game folder unavailable. Connect the correct drive and try again.',
  'Aplikacja została zamknięta podczas instalacji. Sprawdź log przed ponownym uruchomieniem instalatora.':
    'The app closed during installation. Check the log before restarting the installer.',
  'Nie udało się przygotować prefixu Wine:': 'Could not prepare the Wine prefix:',
  'Nie udało się zapisać pełnego logu:': 'Could not write the complete log:',
  'Nie udało się uruchomić wineboot:': 'Could not start wineboot:',
  'Prefix przygotowano, ale nie udało się zapisać gry:':
    'The prefix was prepared, but the game could not be saved:',
  'Nie można odczytać biblioteki gier; plik nie został zmieniony:':
    'Could not read the game library; the file was not changed:',
  'Instalacja nie powiodła się, a pełna kopia zapasowa została zachowana w':
    'Installation failed and the full backup was preserved at',
  'Przywrócenie wymaga ręcznej interwencji.': 'Restoration requires manual intervention.',
  'Odmowa usunięcia ścieżki współdzielonej lub zawierającej pliki innej gry:':
    'Refusing to remove a shared path or a path containing another game’s files:',
  'Katalog nie istnieje lub nie jest bezpiecznym katalogiem:': 'The directory does not exist or is not safe:',
  'Odmowa przeniesienia katalogu domowego lub jego zawartości do kosza:':
    'Refusing to move the home directory or its contents to the trash:',
  'Odmowa usunięcia danych aplikacji:': 'Refusing to remove application data:',
  'Nie można ustalić rzeczywistej ścieżki': 'Could not determine the real path',
  'Nie można ustalić ścieżki': 'Could not determine the path',
  'usuwanie plików zostało zablokowane.': 'file deletion has been blocked.',
  'dla gry': 'for game',

  'Prefix instalatora musi znajdować się wewnątrz katalogu gry.':
    'The installer prefix must be inside the game directory.',
  'Ścieżki instalatora, gry, Wine i HOME muszą być bezwzględne.':
    'Installer, game, Wine and HOME paths must be absolute.',
  'Wine nie jest zwykłym plikiem.': 'Wine is not a regular file.',
  'Firejail nie jest zwykłym plikiem.': 'Firejail is not a regular file.',
  'Prefix musi znajdować się wewnątrz nowego katalogu gry.':
    'The prefix must be inside the new game directory.',
  'Instalator znajduje się w katalogu HOME ukrytym przez prywatny HOME Firejail. Przenieś go poza HOME.':
    'The installer is in HOME, hidden by Firejail. Move it outside HOME.',
  'Ścieżki instalatora, gry, Protona i HOME muszą być bezwzględne.':
    'Installer, game, Proton and HOME paths must be absolute.',
  'Proton nie jest zwykłym plikiem.': 'Proton is not a regular file.',
  'Katalog compatdata Protona musi być nowym katalogiem proton-prefix w katalogu gry.':
    'Proton compatdata must be the new proton-prefix directory inside the game directory.',
  'Instalator znajduje się w katalogu HOME ukrytym przez Firejail. Przenieś go poza HOME.':
    'The installer is in HOME, hidden by Firejail. Move it outside HOME.',
  'Katalog klienta Protona musi być odizolowany wewnątrz katalogu gry.':
    'The Proton client directory must be isolated inside the game directory.',
  'Nieprawidłowy skrypt uruchamiania.': 'Invalid launch script.',
  'Nieobsługiwany format grafiki w cache.': 'Unsupported cached image format.',
  'Katalog gry i prefix nakładają się. Usuń je osobno po poprawieniu konfiguracji.':
    'The game directory and prefix overlap. Correct the configuration and remove them separately.',
  'Nieprawidłowy adres grafiki.': 'Invalid image URL.',
  'Do cache można pobierać wyłącznie grafiki z dozwolonych hostów Steam.':
    'Only images from allowed Steam hosts can be cached.',
  'Serwer nie zwrócił strumienia grafiki.': 'The server did not return an image stream.',
  'Grafika przekracza dozwolony rozmiar.': 'The image exceeds the allowed size.',
  'Nieprawidłowa konfiguracja cache obrazów.': 'Invalid image cache configuration.',
  'Zbyt wiele przekierowań pobierania grafiki.': 'Too many image download redirects.',
  'Serwer zwrócił nieprawidłowe przekierowanie.': 'The server returned an invalid redirect.',
  'Serwer zwrócił nieobsługiwany typ grafiki.': 'The server returned an unsupported image type.',
  'Pobrana grafika jest pusta.': 'The downloaded image is empty.',
  'to nie jest plik': 'not a file',

  'Nie można potwierdzić, że gra Wine jest zamknięta. Zamknij ją i ponów operację.':
    'Could not confirm that the Wine game is closed. Close it and try again.',
  'Wskazany plik gry .exe nie istnieje.': 'The selected game EXE does not exist.',
  'Brakuje plików ReShade lub shaderów.': 'ReShade or shader files are missing.',
  'Istnieje kopia ReShade lub kopia legacy; sprawdź jej zawartość przed zmianą.':
    'A ReShade or legacy backup already exists; inspect it before making changes.',
  'Domyślny preset musi być istniejącym plikiem INI.': 'The default preset must be an existing INI file.',
  'Kopia ReShade ma marker legacy lub nieznany; nie zostanie usunięta automatycznie.':
    'The ReShade backup has a legacy or unknown marker and will not be removed automatically.',
  'Nie znaleziono pliku EXE gry.': 'Game EXE not found.',
  'Plik docelowy nie jest zwykłym plikiem; przerwano dla bezpieczeństwa.':
    'The target is not a regular file; the operation was stopped for safety.',
  'Nazwa presetu jest nieprawidłowa.': 'Invalid preset name.',
  'Nie znaleziono ReShadePreset.ini dla tej gry.': 'ReShadePreset.ini was not found for this game.',
  'Plik presetu jest niedostępny lub ma nieprawidłowy format.':
    'The preset is unavailable or has an invalid format.',
  'Plik presetu musi być zwykłym plikiem.': 'The preset must be a regular file.',
  'Obsługiwane są presety INI.': 'Only INI presets are supported.',
  'Nie znaleziono pliku presetu.': 'Preset file not found.',
  'Log nie jest zwykłym plikiem.': 'The log is not a regular file.',
  'Nie można bezpiecznie sprawdzić, czy gra działa. Zmiany ReShade zostały zablokowane.':
    'Could not safely check whether a game is running. ReShade changes are blocked.',
  'Prefix musi znajdować się wewnątrz prywatnego katalogu Firejail.':
    'The prefix must be inside the Firejail private directory.',
  'Brak prawidłowego katalogu HOME widocznego w Firejail.': 'No valid HOME directory is visible in Firejail.',
  'Przygotowanie prefixu wymaga włączonego Firejail.': 'Preparing the prefix requires Firejail.',
  'Wybierz bezwzględną ścieżkę do Firejail.': 'Choose an absolute path to Firejail.',
  'W tym kroku prywatny katalog Firejail musi być nowym katalogiem gry.':
    'The Firejail private directory must be the new game directory.',
  'Ustawienie sieci Firejail musi być wartością logiczną.': 'The Firejail network setting must be a boolean.',
  'Katalog gry musi być podany jako bezwzględna ścieżka.': 'The game directory must be an absolute path.',
  'Wybierz wykryty runtime Wine. Inicjalizacja Protona nie jest obsługiwana przez ten krok.':
    'Select a detected Wine runtime. This step does not initialize Proton.',
  'Katalog gry nie jest katalogiem.': 'The game path is not a directory.',
  'Zapisano niepełny stan kreatora.': 'The wizard state is incomplete.',
  'Wybierz wykryty runtime Proton.': 'Select a detected Proton runtime.',
  'Prywatny katalog Firejail musi być katalogiem gry.':
    'The Firejail private directory must be the game directory.',
  'Runtime Proton znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz runtime poza HOME.':
    'The Proton runtime is in HOME, which Firejail hides. Select a runtime outside HOME.',
  'Argumenty Protona muszą być listą tekstów bez znaków NUL.':
    'Proton arguments must be a list of strings without NUL characters.',
  'AppID musi być dodatnią liczbą całkowitą.': 'The AppID must be a positive integer.',
  'Ustawienie sieci musi być wartością logiczną.': 'The network setting must be a boolean.',
  'Proton znajduje się w katalogu HOME ukrytym przez Firejail. Użyj runtime poza HOME.':
    'Proton is in HOME, which Firejail hides. Use a runtime outside HOME.',
  'Nie można potwierdzić, że gra Wine/Proton/Firejail jest zamknięta.':
    'Could not confirm that the Wine/Proton/Firejail game is closed.',
  'Nieprawidłowy preset.': 'Invalid preset.',
  'Potwierdź przywrócenie kopii ReShade.': 'Confirm that the ReShade backup should be restored.',
  'Potwierdź zachowanie istniejącej konfiguracji przed instalacją.':
    'Confirm preservation of the existing configuration before installation.',
  'Nieprawidłowa ścieżka EXE gry.': 'Invalid game EXE path.',
  'Nieprawidłowa ścieżka lokalnego zasobu.': 'Invalid local asset path.',
  'Ścieżki kreatora muszą być bezwzględne.': 'Wizard paths must be absolute.',
  'Ścieżka prefixu/compatdata musi być bezwzględna.': 'The prefix/compatdata path must be absolute.',
  'Nieprawidłowy format biblioteki gier. Plik pozostawiono bez zmian.':
    'Invalid game library format. The file was left unchanged.',
  'Nieprawidłowa biblioteka gier.': 'Invalid game library.',
  'Biblioteka została zmieniona. Odśwież widok przed zapisem.':
    'The library has changed. Refresh the view before saving.',
  'Nieprawidłowy lub powtórzony wpis gry.': 'Invalid or duplicate game entry.',
  'Nieprawidłowa ścieżka skryptu.': 'Invalid script path.',
  'Nieprawidłowe argumenty gry.': 'Invalid game arguments.',
  'Automatyczna instalacja wymaga gry uruchamianej bezpośrednio przez Wine i innej gry źródłowej.':
    'Automatic installation requires a game launched directly through Wine and a different source game.',
  'Nie znaleziono kompletnej instalacji ReShade i aktywnego presetu w grze źródłowej.':
    'No complete ReShade installation and active preset were found in the source game.',
  'ReShade jest już wykryty w tej grze.': 'ReShade is already detected in this game.',
  'Nieprawidłowy rodzaj pliku.': 'Invalid file type.',
  'Nieprawidłowe ustawienia kreatora.': 'Invalid wizard settings.',
  'Wskaż instalator Windows w formacie EXE.': 'Select a Windows EXE installer.',
  'Instalator nie jest zwykłym plikiem.': 'The installer is not a regular file.',
  'Instalator znajduje się w katalogu HOME ukrytym przez Firejail. Wybierz instalator poza katalogiem domowym.':
    'The installer is in HOME, which Firejail hides. Select an installer outside HOME.',
  'Nieprawidłowe dane zakończenia instalacji.': 'Invalid installation completion data.',
  'Sesja instalacji nie jest już dostępna. Uruchom dodawanie gry ponownie albo wskaż istniejącą grę.':
    'The installation session is no longer available. Start adding the game again or select an existing game.',
  'Wybierz plik EXE z katalogu tej instalacji.': 'Select an EXE from this installation directory.',
  'Wybrany plik nie jest plikiem EXE.': 'The selected file is not an EXE file.',
  'Wskaż plik EXE gry.': 'Select the game EXE.',
  'Plik EXE nie jest zwykłym plikiem.': 'The EXE is not a regular file.',
  'Plik EXE znajduje się w katalogu domowym ukrytym przez Firejail. Wybierz grę poza katalogiem domowym; obsługa tego przypadku jest w przygotowaniu.':
    'The EXE is in HOME, which Firejail hides. Select a game outside HOME; support for this case is in progress.',
  'Nie znaleziono gry.': 'Game not found.',
  'Nieprawidłowa fraza wyszukiwania.': 'Invalid search query.',
  'Nieprawidłowy Steam AppID.': 'Invalid Steam AppID.',
  'Nieprawidłowy link.': 'Invalid link.',
  'Ten adres nie jest obsługiwany.': 'This address is not supported.',
  'Nieprawidłowa gra.': 'Invalid game.',
  'Nie znaleziono zapisanej gry.': 'Saved game not found.',
  'Ta gra jest już śledzona jako uruchomiona.': 'This game is already being tracked as running.',
  'Ścieżka skryptu musi być bezwzględna.': 'The script path must be absolute.',
  'Skrypty gry muszą znajdować się w ~/.local/bin.': 'Game scripts must be located in ~/.local/bin.',
  'Skrypt gry wskazuje poza ~/.local/bin.': 'The game script resolves outside ~/.local/bin.',
  'Wskaż bezwzględną ścieżkę do EXE.': 'Select an absolute EXE path.',
  'Nieprawidłowa konfiguracja Protona w kreatorze.': 'Invalid Proton wizard configuration.',
  'Nieprawidłowy katalog compatdata Protona.': 'Invalid Proton compatdata directory.',
  'Nieprawidłowy katalog klienta Protona.': 'Invalid Proton client directory.',
  'Nieprawidłowy prefix kreatora.': 'Invalid wizard prefix.',
  'Nieprawidłowy czas gry.': 'Invalid playtime.',
  'Zakończ sesję gry przed zmianą czasu.': 'End the game session before changing playtime.',
  'Gra nie ma skryptu uruchamiającego.': 'The game has no launch script.',
  'Skrypt znajduje się poza katalogiem ~/.local/bin.': 'The script is outside ~/.local/bin.',
  'Skrypt jest zbyt duży do analizy.': 'The script is too large to inspect.',
  'Nieprawidłowe żądanie usunięcia.': 'Invalid deletion request.',
  'Nie można usuwać gry podczas jej uruchamiania. Zakończ grę i spróbuj ponownie.':
    'Cannot remove a game while it is launching or running. Close it and try again.',
  'Gra zaczęła działać w trakcie potwierdzania usunięcia.':
    'The game started while deletion was being confirmed.',
  'Wpis gry zmienił się podczas potwierdzania usunięcia.':
    'The game entry changed while deletion was being confirmed.',
  'Ścieżki zmieniły się podczas potwierdzania. Niczego nie usunięto; sprawdź konfigurację i spróbuj ponownie.':
    'The paths changed during confirmation. Nothing was removed; check the configuration and try again.',
  'Nieprawidłowa lokalizacja lub nazwa katalogu.': 'Invalid directory location or name.',
  'Nieprawidłowa sesja czasu gry.': 'Invalid playtime session.',
  'Nie znaleziono gry do zapisania czasu.': 'Could not find the game to save playtime.',
  'Nieprawidłowy wybór usuwania.': 'Invalid deletion selection.',
  'Gra nie ma skonfigurowanej wybranej ścieżki.': 'The selected path is not configured for this game.',
  'Nie można sprawdzić, czy inne gry korzystają z tych plików. Uzupełnij pole „Katalog instalacji” w ustawieniach wymienionych gier.':
    'WineRift cannot check whether other games use these files. Set the installation directory in Settings for each game listed below.',
  'Ścieżka do usunięcia musi być bezwzględna.': 'The path to remove must be absolute.',
  'Wybrany katalog zawiera drugi, niezaznaczony katalog tej gry. Popraw konfigurację przed usunięciem.':
    'The selected directory contains another unselected game directory. Fix the configuration before removal.',
  'Katalog gry zachowano:': 'Game directory preserved:',
  'Katalog instalacji zachowano:': 'Installation directory preserved:',
  'Katalog zachowano:': 'Directory preserved:',
  'Nie udało się uruchomić instalatora:': 'Could not start the installer:',
  'Nie udało się potwierdzić zakończenia procesów instalatora:':
    'Could not confirm installer processes have exited:',
  'Nie udało się zapisać pełnego logu instalatora:': 'Could not write the complete installer log:',
  'Odmowa usunięcia katalogu głównego:': 'Refusing to remove a root directory:',
  'Nie można bezpiecznie usunąć plików:': 'Cannot safely remove files:',
};
