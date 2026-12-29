import { englishErrors } from './error-translations.ts';
export const languages = [
  { id: 'pl', label: 'Polski' },
  { id: 'en', label: 'English' },
] as const;
export type Language = (typeof languages)[number]['id'];
const pl = {
  settings: 'Ustawienia',
  appearance: 'Wygląd',
  theme: 'Motyw',
  dark: 'Ciemny',
  light: 'Jasny',
  language: 'Język',
  languageHelp: 'Wybierz język interfejsu.',
  themeHelp: 'Zmiana jest zapisywana automatycznie.',
  partial: 'Tłumaczenie pozostałych ekranów jest w przygotowaniu.',
  library: 'Biblioteka',
  favorites: 'Ulubione',
  yourGames: 'TWOJE GRY',
  search: 'Szukaj w bibliotece',
  importGames: 'Importuj gry Wine',
  collection: 'Twoja kolekcja',
  settingsIntro: 'Dostosuj wygląd i język aplikacji.',
} as const;
type Key = keyof typeof pl;
const en: Record<Key, string> = {
  settings: 'Settings',
  appearance: 'Appearance',
  theme: 'Theme',
  dark: 'Dark',
  light: 'Light',
  language: 'Language',
  languageHelp: 'Choose the interface language.',
  themeHelp: 'Changes are saved automatically.',
  partial: 'Translation of the remaining screens is in progress.',
  library: 'Library',
  favorites: 'Favorites',
  yourGames: 'YOUR GAMES',
  search: 'Search library',
  importGames: 'Import Wine games',
  collection: 'Your collection',
  settingsIntro: 'Customize the appearance and language of the application.',
};
const dictionaries: Record<Language, Record<Key, string>> = { pl, en };
export function translate(language: Language, key: Key): string {
  return dictionaries[language][key] || pl[key];
}
export function readLanguage(value: string | null): Language {
  return languages.some((item) => item.id === value) ? (value as Language) : 'pl';
}

// Static interface strings not yet migrated to semantic keys.
const englishText: Record<string, string> = {
  'Kod QR logowania Steam': 'Steam sign-in QR code',
  'Steam nie przyznał dostępu do plików. Sprawdź konto i licencję gry.':
    'Steam denied access to the files. Check your account and game license.',
  'Steam nie udostępnił plików dla tej platformy. Wybierz inną wersję.':
    'Steam did not provide files for this platform. Choose a different version.',
  'Logowanie wygasło. Spróbuj ponownie, aby uzyskać nowy kod.':
    'Sign-in expired. Try again to get a new code.',
  'Nie udało się pobrać lub uruchomić DepotDownloadera. Sprawdź połączenie i uprawnienia.':
    'Could not download or start DepotDownloader. Check your connection and permissions.',
  'Suma kontrolna jest niezgodna. WineRift nie uruchomił pobranego narzędzia.':
    'Checksum mismatch. WineRift did not run the downloaded tool.',
  'Folder jest niedostępny lub zawiera inną instalację. Sprawdź dysk albo zmień lokalizację.':
    'The folder is unavailable or contains another installation. Check the drive or change the location.',
  'Za mało miejsca na dysku.': 'Not enough disk space.',
  'Nie udało się odczytać kodu QR. Spróbuj ponownie.': 'Could not read the QR code. Try again.',
  'Wybierz ponownie folder i wersję gry.': 'Select the folder and game version again.',
  'Pobieranie nie zostało ukończone. Sprawdź połączenie i spróbuj ponownie.':
    'The download did not finish. Check your connection and try again.',
  'Przygotowywanie DepotDownloadera…': 'Preparing DepotDownloader…',
  'Łączenie ze Steam…': 'Connecting to Steam…',
  'Zeskanuj kod w Steam Guard': 'Scan with Steam Guard',
  'Pobieranie plików gry': 'Downloading game files',
  'Pobieranie pakietu': 'Downloading depot',
  'Prędkość zapisu': 'Write speed',
  'Prędkość pobierania': 'Download speed',
  Pozostało: 'Time left',
  'Rozmiar plików po rozpakowaniu. Prędkość i czas obliczamy na podstawie zapisu na dysku.':
    'Uncompressed file size. Speed and remaining time are estimates based on disk writes.',
  'Szacowany czas do końca': 'Estimated time remaining',
  'Postęp instalacji': 'Installation progress',
  'Anuluj pobieranie i zachowaj pobrane pliki': 'Cancel the download and keep existing files',
  'Kończenie instalacji…': 'Finishing installation…',
  'Przenoszenie do kosza…': 'Moving to trash…',
  'Nie udało się otworzyć instalatora Steam.': 'Could not open the Steam installer.',
  'Instalacja przerwana': 'Installation interrupted',
  'Anulowano pobieranie.': 'Download cancelled.',
  'Pobieraj w tle': 'Download in background',
  'Anulowanie…': 'Cancelling…',
  'Otwórz Steam na telefonie, wybierz Steam Guard i zeskanuj kod. Potwierdź tylko własne logowanie.':
    'Open Steam on your phone, select Steam Guard and scan the code. Only approve your own sign-in.',
  'Logowanie dotyczy tego pobrania. WineRift nie zapisze hasła ani kodu QR.':
    'Sign in for this download only. WineRift will not save your password or QR code.',
  Pakiet: 'Depot',
  'Gra jest zainstalowana': 'Game installed',
  'Wybierz program uruchamiający w ustawieniach gry.': 'Choose the executable in the game settings.',
  'Możesz ją uruchomić z biblioteki WineRift.': 'You can now start it from your WineRift library.',
  'Wybierz sposób instalacji': 'Choose an installation method',
  'Pobieranie w WineRift. Logowanie kodem QR.': 'Download in WineRift. Sign in with a QR code.',
  'Zapamiętaj logowanie do pobierania na tym komputerze': 'Remember my download sign-in on this computer',
  'Logowanie do pobierania zapisane': 'Download sign-in saved',
  'Zapamiętano logowanie do pobierania gier.': 'Your sign-in is saved for future downloads.',
  'Zapomnij logowanie': 'Forget sign-in',
  'Jednorazowy QR. Brak bezpiecznego magazynu sesji.':
    'One-time QR sign-in. Secure session storage is unavailable.',
  'Magazyn kluczy jest zablokowany.': 'The system keyring is locked.',
  'Pobieranie z zapamiętaną sesją Steam.': 'Download with your saved Steam sign-in.',
  'Logowanie do pobierania gier jest zaszyfrowane na tym komputerze.':
    'Your game download sign-in is encrypted on this computer.',
  'Nie udało się zapamiętać logowania. Kolejne pobranie wymaga kodu QR.':
    'Could not save your sign-in. Your next download will need a QR code.',
  'Usunięto logowanie do pobierania. Biblioteka pozostaje połączona.':
    'Download sign-in removed. Your library is still connected.',
  'Sesja pobierania zostanie zaszyfrowana na tym komputerze. Usuniesz ją w ustawieniach konta Steam.':
    'Your download session will be encrypted on this computer. You can forget it in Steam account settings.',
  'Jeśli gra wymaga Steam, włącz „Steam w tle” w ustawieniach gry.':
    'If the game requires Steam, enable Steam in the background in its game settings.',
  'Instalacja i aktualizacje w aplikacji Steam.': 'Install and update in the Steam app.',
  'Nie wykryto klienta Steam.': 'Steam client not detected.',
  'W Steam wybierzesz dysk i potwierdzisz instalację. Jeśli klient dopiero się uruchamia, poczekaj na zalogowanie.':
    'Choose a drive and confirm installation in Steam. If the client is starting up, wait until it signs in.',
  'WineRift sprawdzi pobrane pliki i wznowi instalację.':
    'WineRift will check the existing files and resume the download.',
  'Aby wznowić pobieranie, połącz konto z tą grą.': 'To resume, link the account that owns this game.',
  'Nie wykryto Protona. Przed grą zainstaluj go w ustawieniach WineRift.':
    'Proton was not detected. Install it in WineRift settings before playing.',
  'Niektóre gry wymagają klienta Steam przy uruchamianiu.': 'Some games require the Steam client to run.',
  'Przy pierwszym użyciu WineRift pobierze DepotDownloader z GitHuba.':
    'On first use WineRift will download DepotDownloader from GitHub.',
  'Anuluj pobieranie': 'Cancel download',
  'Usuń pobrane pliki': 'Remove downloaded files',
  'Spróbuj ponownie': 'Try again',
  'Przenieś do kosza': 'Move to trash',
  'Do wyboru': 'Choose at install',
  'Wybierz program Linux z folderu tej gry.': 'Choose a Linux executable in the game folder.',
  'WineRift Native uruchomi grę przez Proton.': 'WineRift Native will run this game with Proton.',
  'Wybierz program…': 'Choose program…',
  'Gra może wymagać zainstalowanego klienta Steam.': 'This game may require the Steam client.',
  'Uruchamianie gry w systemie Linux…': 'Starting game on Linux…',
  'Folder gry przeniesiono do kosza.': 'Game folder moved to trash.',
  'Rozmiar zostanie sprawdzony przed pobieraniem.': 'Size will be checked before downloading.',
  Aktualizuj: 'Update',
  gier: 'games',
  Synchronizacja: 'Last sync',
  'Tylko ta sesja': 'This session only',
  'WineRift pobierze narzędzie z GitHuba i listę gier ze sklepu. Okładki zapisze na dysku.':
    'WineRift downloads a tool from GitHub and your game list from the store. Covers are saved to disk.',
  Rozłącz: 'Disconnect',
  'Łączenie…': 'Connecting\u2026',
  'Zaloguj się w przeglądarce i wklej kod authorizationCode z odpowiedzi Epic.':
    'Sign in in your browser and paste the authorizationCode returned by Epic.',
  'Zaloguj się w przeglądarce i wklej adres strony po zalogowaniu lub sam kod GOG.':
    'Sign in in your browser, then paste the final page URL or the GOG code.',
  'Kod logowania': 'Sign-in code',
  Zaloguj: 'Sign in',
  'Nie udało się odświeżyć biblioteki. Sprawdź połączenie lub zaloguj się ponownie.':
    'Library refresh failed. Check your connection or sign in again.',
  'Usuń z kolejki': 'Remove from queue',
  'Kolejka jest pusta.': 'The queue is empty.',
  Wersja: 'Version',
  'Ta gra wymaga innego klienta lub nie ma wersji Windows.':
    'This game requires another launcher or has no Windows version.',
  'Język gry': 'Game language',
  'Zainstaluj Wine lub Proton w ustawieniach.': 'Install Wine or Proton in Settings.',
  'Dostęp gry do sieci': 'Game network access',
  'Pobierz posiadane DLC': 'Download owned DLC',
  'Zapisy są lokalne. Synchronizacja z chmurą jest wyłączona.': 'Saves are local. Cloud sync is off.',
  'Połącz konto i odśwież bibliotekę.': 'Connect your account and refresh the library.',
  'Sprawdź aktualizacje': 'Check for updates',
  Napraw: 'Repair',
  Wstrzymaj: 'Pause',
  'W kolejce': 'Queued',
  'Brak oczekujących aktualizacji': 'No pending updates',

  'Zmień ustawienia': 'Change settings',
  'Zewnętrzna instalacja. Oryginalną kopię przywrócisz w jej instalatorze.':
    'External installation. Use the original installer to restore its backup.',
  'Zaznacz i skopiuj polecenie ręcznie.': 'Select the command and copy it manually.',
  'Zamknij grę i zakończ aktualizacje w Steam.': 'Close the game and finish updating it in Steam.',
  'Zainstalować ReShade i preset z wybranej gry? WineRift utworzy kopię poprzednich plików.':
    'Install ReShade and the preset from the selected game? WineRift will back up the previous files.',
  'Wybrane gry widzą wszystkie urządzenia z dostępem w Sunshine.':
    'All devices allowed in Sunshine can access these games.',
  'Wybierz właściwy plik gry, pomijając program startowy. Zmiany dotyczą wspólnych plików Steam. Używaj wyłącznie w grach, które na to pozwalają.':
    'Choose the game executable and skip the launcher. Changes affect shared Steam files. Only use ReShade in games that allow it.',
  'Wybierz Protona': 'Choose Proton',
  'Wybierz EXE i Protona': 'Choose an EXE and Proton',
  'WineRift mierzy własne sesje w obu trybach.': 'WineRift tracks sessions in both modes.',
  'Wersja Protona': 'Proton version',
  'Usuń z listy': 'Remove from list',
  'Uruchamianie…': 'Starting…',
  'Uruchamianie przez Proton…': 'Starting via Proton…',
  Udostępnij: 'Share',
  'Transmisja używa ustawień trybu bezpośredniego. Sposób uruchamiania na komputerze pozostanie bez zmian.':
    'Streaming uses the direct launch settings. Your desktop launch mode stays the same.',
  'Proton uruchomi grę bez Firejail. Gra lokalna w trybie bezpośrednim i transmisja korzystają z tego samego osobnego folderu Protona. Zapisy ze Steam mogą być niedostępne, a Steam może nie naliczyć czasu gry.':
    'Proton runs the game without Firejail. Desktop direct play and streaming share a separate Proton folder. Steam saves may be unavailable and Steam may not track your playtime.',
  'Sunshine skonfigurowany': 'Sunshine configured',
  'Sunshine działa': 'Sunshine is running',
  'Otwarta sesja WineRift': 'WineRift session open',
  'Inna sesja Sunshine': 'Another Sunshine session',
  'Sunshine nie odpowiada': 'Sunshine is not responding',
  'Brak kafelka WineRift': 'WineRift tile missing',
  'Inny host Sunshine': 'Different Sunshine host',
  'Wymaga konfiguracji': 'Setup required',
  'Błąd konfiguracji': 'Configuration error',
  'Brak dostępu do listy': 'List unavailable',
  'Urządzenie bez nazwy': 'Unnamed device',
  'Brak urządzeń z dostępem': 'No devices with access',
  'Skonfiguruj kafelek WineRift w Sunshine na tym komputerze.':
    'Set up the WineRift tile in Sunshine on this PC.',
  'Uruchom profil Sunshine powiązany z WineRift i odśwież listę.':
    'Start the Sunshine profile linked to WineRift and refresh the list.',
  'Nie udało się odczytać parowań Sunshine. Sprawdź dostęp do lokalnej konfiguracji.':
    'Could not read Sunshine pairings. Check access to the local configuration.',
  'Zakończ obecną sesję w Moonlight, aby uruchomić WineRift.':
    'End the current session in Moonlight to launch WineRift.',
  'Uruchom Sunshine na tym komputerze i odśwież listę.': 'Start Sunshine on this PC and refresh the list.',
  'W Moonlight wybierz ten komputer. Wpisz wyświetlony PIN w Sunshine i odśwież listę.':
    'Select this PC in Moonlight. Enter the displayed PIN in Sunshine and refresh the list.',
  'Włącz dostęp dla wybranego urządzenia w Sunshine.': 'Enable access for your device in Sunshine.',
  'Na urządzeniu otwórz Moonlight, wybierz ten komputer i uruchom kafelek WineRift.':
    'Open Moonlight on your device, select this PC and launch the WineRift tile.',
  'Odbiorniki Moonlight': 'Moonlight devices',
  'Ten komputer': 'This PC',
  'Urządzenia z dostępem': 'Devices with access',
  Sparowano: 'Paired',
  'Dostęp wyłączony': 'Access disabled',
  'Brak sparowanych urządzeń Moonlight.': 'No paired Moonlight devices.',
  'Sparowanie nie potwierdza, że urządzenie jest teraz włączone.': 'Paired devices may be offline.',
  'Udostępnij przez Sunshine': 'Share via Sunshine',
  'Steam w tle': 'Steam in the background',
  'Łączenie ze Steam w tle…': 'Connecting to Steam in the background…',
  'Uruchamianie gry ze Steam w tle…': 'Starting the game with Steam in the background…',
  'Dla gier wymagających Steam. WineRift użyje działającego klienta lub uruchomi go po cichu. Steam może poprosić o zalogowanie.':
    'For games that require Steam. WineRift uses the running client or starts it in the background. Steam may ask you to sign in.',
  'Gra wystartuje z obecnego folderu. Nie trzeba ponownie pobierać jej w Steam.':
    'The game runs from its current folder. You won’t need to download it again in Steam.',
  'WineRift uruchomi grę samodzielnie. Jeśli gra prosi o uruchomienie przez Steam, włącz „Steam w tle”.':
    'WineRift launches the game directly. If the game asks you to launch it from Steam, enable Steam in the background.',
  'Steam obsługuje czas gry, osiągnięcia i chmurę. Może pokazać okno logowania lub aktualizacji.':
    'Steam handles playtime, achievements and cloud saves. Sign-in or update windows may appear.',
  'Sprawdź, czy plik EXE w ustawieniach uruchamiania odpowiada wybranej grze.':
    'Check that your launch settings point to the correct game EXE.',
  'Sposób uruchamiania': 'Launch mode',
  Skopiowano: 'Copied',
  'Skonfiguruj uruchamianie': 'Configure launch',
  'ReShade jest dostępny dla zainstalowanych gier Windows uruchamianych przez Proton.':
    'ReShade is available for installed Windows games running through Proton.',
  'Przy starcie przez Proton WineRift ustawia bibliotekę ReShade dla rozpoznanych instalacji.':
    'When launching through Proton, WineRift sets the ReShade DLL override for recognized installations.',
  'Proton w WineRift': 'Proton in WineRift',
  'Proton do transmisji': 'Proton for streaming',
  'Możesz przygotować listę już teraz. Po skonfigurowaniu Sunshine wybrane gry zobaczą wszystkie urządzenia z dostępem.':
    'You can prepare the list now. Once Sunshine is configured, all allowed devices will have access to the selected games.',
  'Po kliknięciu „Graj”': 'When you select Play',
  'Osobny folder Protona może używać innych zapisów. WineRift zmierzy czas sesji.':
    'The separate Proton folder may use different saves. WineRift will time the session.',
  'Nie wykryto uruchomionej gry. WineRift nie doliczył czasu.':
    'No running game detected. WineRift did not add any time.',
  'Nie wykryto Protona': 'No Proton runtime found',
  'Nie wybrano pliku EXE': 'No EXE selected',
  'Nie udało się zmienić listy. Odśwież grę i spróbuj ponownie.':
    'Could not update the list. Refresh the game and try again.',
  'Nie udało się zapisać sesji. WineRift ponowi próbę.': 'Could not save the session. WineRift will retry.',
  'Nie można potwierdzić działania gry. Pomiar WineRift jest wstrzymany.':
    'Could not confirm the game is running. WineRift timing is paused.',
  'Na liście do transmisji': 'On the streaming list',
  Menu: 'Menu',
  'Lista lokalna': 'Local list',
  Kopiuj: 'Copy',
  'Jeśli ReShade się nie włącza, sprawdź Właściwości gry w Steam i Opcje uruchamiania. Gdy pole jest puste, możesz wkleić poniższy wpis. Zachowaj własne polecenia i istniejące ustawienia DLL.':
    'If ReShade does not load, check Properties and Launch Options in Steam. If the field is empty, paste this line. Keep your custom commands and any existing DLL settings.',
  'Jak włączyć ReShade w Steam?': 'How do I enable ReShade in Steam?',
  'Gra działa na komputerze. Moonlight odbiera obraz i przesyła sterowanie. Transmisja wymaga gry działającej bez klienta Steam.':
    'The game runs on your PC. Moonlight receives video and sends controls. The game must run without the Steam client.',
  'Efekty skompilowane': 'Compiled effects',
  'Dodaj do listy': 'Add to list',
  'Do transmisji potrzebna jest zainstalowana, zaktualizowana i zamknięta gra.':
    'To stream, install the game, finish all updates and close the game.',
  'Dla gier działających bez klienta Steam. Gra może sama uruchomić klienta.':
    'For games that run without Steam. A game may still open the client.',
  'Czas ze Steam pokazujemy osobno. Statystyki WineRift obejmują własny licznik.':
    'Steam time is shown separately. WineRift statistics use the local timer.',
  Błędy: 'Errors',
  'Brak aktualnego logu ReShade.': 'No recent ReShade log.',
  'Bezpośrednio przez Proton': 'Directly via Proton',
  'Ogłoszenia są wyłączone. Włącz „Aktualizacje gier” w ustawieniach integracji.':
    'Announcements are off. Enable game updates in integration settings.',
  'Dane Protona': 'Proton data',
  'Pamięć shaderów': 'Shader cache',
  'Warsztat Steam': 'Steam Workshop',
  'Pominięto niedostępne foldery lub dowiązania.': 'Inaccessible folders or symbolic links were skipped.',
  'Serwis nie udostępnił wyników aplikacji. Otwórz HowLongToBeat w przeglądarce.':
    'The site did not return results to the app. Open HowLongToBeat in your browser.',
  'Nie udało się połączyć z HowLongToBeat. Spróbuj ponownie później.':
    'Could not reach HowLongToBeat. Try again later.',
  'Sprawdź w serwisie': 'Check website',
  średnio: 'average',
  'Wszystkie style gry': 'All play styles',
  Zapisano: 'Saved',
  'Czasy zapisane ręcznie w tym profilu.': 'Times entered manually in this profile.',
  'Wpisz czasy ręcznie': 'Enter times manually',
  'Edytuj czasy': 'Edit times',
  'Nieprawidłowe dane czasu ukończenia.': 'Invalid completion data.',
  'Nie udało się zapisać czasu ukończenia.': 'Could not save completion time.',
  'Podaj liczbę godzin, np. 12,5.': 'Enter hours as a number, e.g. 12.5.',
  'Wpisz przynajmniej jeden czas.': 'Enter at least one time.',
  'Podaj godziny. Nieznane wartości zostaw puste.': 'Enter times in hours. Leave unknown values blank.',
  'np. 12,5': 'e.g. 12.5',
  'Zapisano czasy ukończenia.': 'Saved completion times.',
  'Instalacją i aktualizacjami gry zarządza klient Steam.': 'Steam manages game installation and updates.',
  'Ostatnia aktualizacja': 'Last update',
  'Numer kompilacji Steam może różnić się od wersji podanej przez wydawcę.':
    'The Steam build ID can differ from the publisher’s version number.',
  'Steam nie podał czasu gry.': 'Steam did not provide playtime.',
  'Rozmiar według Steam': 'Size reported by Steam',
  'Biblioteka Steam': 'Steam library',
  'Klient Steam': 'Steam client',
  'Pomiar będzie dostępny po zakończeniu instalacji.': 'Disk usage will be available after installation.',
  'Gra nie jest zainstalowana. Steam pokaże wymagane miejsce przed instalacją.':
    'This game is not installed. Steam will show the space required before installation.',
  'Bez kolekcji': 'Uncategorized',
  'Steam nie potwierdził logowania. Spróbuj ponownie.':
    'Steam could not verify this sign-in. Please try again.',
  'Gry z dysków • synchronizacja niedostępna': 'Local games • sync unavailable',
  Zainstalowana: 'Installed',
  'Połączenie tylko na tę sesję. Brak systemowego magazynu kluczy.':
    'Connected for this session only. System keyring unavailable.',
  'Aby zobaczyć całą bibliotekę, ustaw publiczną widoczność „Szczegółów gier” i odśwież.':
    'To see your full library, set Game details to Public and refresh.',
  Aktualizacja: 'Update',
  'Aktualizuj w Steam': 'Update in Steam',
  'Na karcie gry w Steam kliknij „Aktualizuj”.': 'Click Update on the game’s Steam page.',
  'Otwórz kartę gry i potwierdź aktualizację w Steam.': 'Open the game’s Steam page and confirm the update.',
  'Pobieranie w Steam': 'Steam downloads',
  'Otwórz kolejkę pobierania w Steam': 'Open the download queue in Steam',
  'Brak oczekujących aktualizacji Steam': 'No pending Steam updates',
  'Pokaż wszystkie gry': 'Show all games',
  'Pobieranie wstrzymane': 'Download paused',
  Wstrzymano: 'Paused',
  'Wznów pobieranie w kolejce Steam.': 'Resume the download in the Steam queue.',
  'Zaplanowano w Steam': 'Scheduled in Steam',
  'Zainstalowane / wszystkie': 'Installed / total',
  Sklep: 'Store',
  'Po instalacji': 'Installed size',
  'Rozmiar poprzedniej instalacji': 'Previous install size',
  'Rozmiar niedostępny': 'Size unavailable',
  'Szacowany rozmiar gry': 'Estimated game size',
  'Sprawdź w SteamCMD.net': 'Check on SteamCMD.net',
  'SteamCMD.net nie podał brakujących danych.': 'SteamCMD.net did not provide the missing sizes.',
  'Wyślij AppID tej gry do SteamCMD.net, aby sprawdzić rozmiar.':
    'Send this game’s AppID to SteamCMD.net to check its size.',
  'Nie udało się ustalić rozmiaru.': 'Could not determine the size.',
  'Szacunek dla podstawowej gry, bez DLC i plików Protona.':
    'Base game estimate, excluding DLC and Proton files.',
  'Aby sprawdzić online, włącz „Metadane Steam” w ustawieniach.':
    'Enable Steam metadata in Settings to check online.',
  'Brak rozmiaru pobierania.': 'Download size unavailable.',
  'Brak danych dla tej wersji.': 'No size data for this version.',
  'Pełne pobranie': 'Full download',
  'Może zabraknąć miejsca. Wybierz inny dysk lub zwolnij około':
    'Space may be tight. Choose another drive or free up about',
  'Do pobrania': 'Download size',
  'Na dysku': 'On disk',
  Pobrano: 'Downloaded',
  'Steam kończy aktualizację.': 'Steam is finishing the update.',
  Aktualizowanie: 'Updating',
  Biblioteka: 'Library',
  'Brak dostępu do biblioteki': 'Library unavailable',
  'Brak pasujących gier': 'No matching games',
  'Brak połączenia z usługą Steam.': 'Unable to connect to the Steam service.',
  'Do instalacji': 'Not installed',
  'Dodaj do kolekcji': 'Add to collection',
  'Dokończ logowanie w przeglądarce.': 'Finish signing in with your browser.',
  'Dysk systemowy': 'System drive',
  'Edytuj kolekcję': 'Edit collection',
  Filtry: 'Filters',
  Instalowanie: 'Installing',
  'Kliknij grę prawym przyciskiem i wybierz „Dodaj do kolekcji”.':
    'Right-click a game and choose “Add to collection”.',
  Kolekcje: 'Collections',
  Kolor: 'Color',
  'Konto Steam': 'Steam account',
  'Konto GOG': 'GOG account',
  'Konto Epic Games': 'Epic Games account',
  'Konto połączone': 'Account connected',
  Lista: 'List',
  'Logowanie odbywa się w Steam. Serwer WineRift weryfikuje SteamID i przekazuje publiczną listę gier oraz czas gry. Kopię offline włącza opcja pamięci podręcznej.':
    'You sign in on Steam. The WineRift service verifies your SteamID and forwards your public game list and playtime. Enable disk caching to keep an offline copy.',
  'Nazwa kolekcji': 'Collection name',
  'Nie masz jeszcze ulubionych gier.': 'No favorites yet.',
  'Nie udało się odczytać części manifestów Steam.': 'Some Steam manifests could not be read.',
  'Nie udało się zapisać kolekcji.': 'Could not save collections.',
  'Nie wykryto gier Steam': 'No Steam games found',
  'Nowa kolekcja': 'New collection',
  'Odinstaluj przez Steam': 'Uninstall via Steam',
  'Ostatnia gra': 'Last played',
  'Zapisana biblioteka Steam': 'Saved Steam library',
  'Ostatnia synchronizacja': 'Last sync',
  'Ostatnio grane': 'Recently played',
  'Otwórz w Steam': 'Open in Steam',
  'Oznacz grę gwiazdką, aby pojawiła się tutaj.': 'Star a game to add it here.',
  Pobieranie: 'Downloads',
  'Pokaż wyniki': 'Show results',
  'Połącz konto, aby zobaczyć również gry do instalacji.':
    'Connect your account to see games you can install.',
  'Prywatność Steam': 'Steam privacy',
  Rozmiar: 'Size',
  'Rozmiar na dysku': 'Size on disk',
  'Rozmiar okładek': 'Cover size',
  'Rozłącz konto': 'Disconnect',
  'Rozłączyć konto i usunąć lokalną kopię listy gier?':
    'Disconnect and delete the local copy of your game list?',
  'Sesja wygasła. Połącz konto ponownie.': 'Session expired. Reconnect your account.',
  Siatka: 'Grid',
  'Sprawdź, czy Steam jest zainstalowany i czy wszystkie dyski są podłączone.':
    'Check that Steam is installed and all drives are connected.',
  'Stan gry': 'Game status',
  'Steam nie udostępnia listy gier. Widać tylko instalacje z dysków.':
    'Steam is not sharing your library. Only local installations are shown.',
  'Strona sklepu': 'Store page',
  'Szukaj w bibliotece': 'Search library',
  'Ta kolekcja jest pusta': 'This collection is empty',
  'Ta nazwa jest już zajęta.': 'This name is already taken.',
  'Twoje gry': 'Your games',
  Ulubione: 'Favorites',
  'Usunąć kolekcję?': 'Delete collection?',
  'Usuń kolekcję': 'Delete collection',
  Utwórz: 'Create',
  'Synchronizacja konta wymaga skonfigurowanego serwera WineRift.':
    'Account sync requires a configured WineRift server.',
  Wszystkie: 'All',
  'Wszystkie gry pozostaną w bibliotece.': 'All games will stay in your library.',
  Wyczyść: 'Clear',
  'Wyczyść wszystko': 'Clear all',
  Zainstalowane: 'Installed',
  'Zmień konto': 'Switch account',
  'np. Do ogrania': 'e.g. Backlog',
  Źródła: 'Sources',
  Źródło: 'Source',
  Funkcje: 'Features',
  Środowisko: 'Runtime',
  Dysk: 'Drive',
  Uruchomione: 'Running',
  'W trakcie instalacji': 'Downloading or updating',
  'Dostępna aktualizacja': 'Update available',
  Niedostępne: 'Unavailable',
  'Nigdy nieuruchamiane': 'Never played',
  'Poniżej 2 godzin': 'Under 2 hours',
  '2–10 godzin': '2–10 hours',
  '10–50 godzin': '10–50 hours',
  'Powyżej 50 godzin': 'Over 50 hours',
  'Z ReShade': 'With ReShade',
  'Z aktywnymi modami': 'With enabled mods',
  'Udostępnione przez Sunshine': 'Shared via Sunshine',
  'Natywne Linux': 'Native Linux',
  Folder: 'Folder',
  Cel: 'Target',
  Ukończone: 'Completed',
  Serce: 'Heart',
  Miecze: 'Swords',
  Rakieta: 'Rocket',
  'Nazwa A–Z': 'Name A–Z',
  'Nazwa Z–A': 'Name Z–A',
  'Najkrótszy czas gry': 'Shortest playtime',
  'Najpierw zainstalowane': 'Installed first',
  'Anulowano logowanie.': 'Sign-in cancelled.',
  'Dostęp tej instalacji do usługi Steam został zablokowany.':
    'This installation has been blocked from the Steam library service.',
  'Sprawdź systemowy magazyn kluczy i dostęp do profilu WineRift.':
    'Check your system keyring and access to the WineRift profile.',
  'Osiągnięto limit zapytań. Spróbuj później.': 'Rate limit reached. Try again later.',
  'Nie udało się otworzyć przeglądarki.': 'Could not open the browser.',
  'Nie udało się połączyć z usługą Steam.': 'Could not connect to the Steam service.',
  'Przekazano do klienta Steam.': 'Sent to the Steam client.',
  'Nie udało się odczytać kolekcji. Zachowano poprzednie dane.':
    'Unable to load collections. Existing data was preserved.',
  'Nie udało się zapisać ustawień widoku.': 'Could not save view settings.',
  'Wolne miejsce': 'Free space',
  'System i aktualizacje': 'System and updates',
  'Dostępna aktualizacja WineRift': 'WineRift update available',
  'Sprawdzaj aktualizacje WineRift przy starcie, najwyżej raz na 24 godziny':
    'Check for WineRift updates on startup, at most once every 24 hours',
  'Pokazuj ikonę w zasobniku podczas gry': 'Show a tray icon while playing',
  'Sprawdzenie wersji łączy się z GitHubem. Aktualizację instalujesz samodzielnie.':
    'Checking for updates contacts GitHub. Install updates manually.',
  'Diagnostyka komputera': 'System diagnostics',
  'Sprawdź aktualizacje WineRift': 'Check for WineRift updates',
  'Otwórz wydanie': 'Open release',
  'Brak nowszego wydania': 'No newer release',
  'Nie wykryto lub brak narzędzia diagnostycznego': 'Not detected or diagnostic tool unavailable',
  Graj: 'Play',
  'Szczegóły gry': 'Game details',
  'Kopiuj na Androida': 'Copy to Android',
  'Usuń z ulubionych': 'Remove from favorites',
  'Skrót na pulpicie': 'Desktop shortcut',
  'Skrót w menu aplikacji': 'Applications menu shortcut',
  'Przywrócono plik': 'File restored',
  Niedostępna: 'Unavailable',
  'Sprawdzono pliki kopii': 'Backup files verified',
  'Sprawdź kopię': 'Verify backup',
  'Zapisy w sesji modów różnią się od zapisów gry. Sprawdź je w zakładce Mody.':
    'Mod session saves differ from game saves. Review them on the Mods tab.',
  'Skrót jest gotowy': 'Shortcut ready',
  'Brak dostępu do pliku lub dysku': 'File or drive unavailable',
  'Nie można potwierdzić działania gry. Ponawiam sprawdzanie procesów.':
    'Cannot confirm whether the game is running. Retrying process checks.',
  'Czas gry jest tylko w pamięci.': 'Playtime is only in memory.',
  'Oczekuje na zapis czasu gry.': 'Waiting to save playtime.',
  'Ponów zapis': 'Retry save',
  'Historia biblioteki': 'Library history',
  'Do pięciu poprzednich wersji wpisów, ustawień i czasu gry. Kopie zapisów gier są osobne.':
    'Up to five previous versions of your games, settings and playtime. Save backups are separate.',
  'Miejsce na dysku': 'Disk usage',
  'Najwięcej miejsca na dysku': 'Largest on disk',
  'Suma pomiarów': 'Measured total',
  'Zmierzone gry': 'Games measured',
  Przerwij: 'Stop',
  'Odśwież pomiary gier': 'Refresh game sizes',
  'Nie udało się zmierzyć gier': 'Games that could not be measured',
  'Dysk nieznany': 'Unknown drive',
  'Pomiar może być nieaktualny': 'Size may be outdated',
  'Ostatnia próba sprawdzenia aktualizacji': 'Last update check attempt',
  'Otwórz folder gry': 'Open game folder',
  'Otwórz prefix': 'Open prefix',
  'Otwórz folder zapisów': 'Open save folder',
  'Otwórz folder logów': 'Open log folder',
  'Pliki gry': 'Game files',
  'Gra i prefix': 'Game and prefix',
  'Folder EXE': 'EXE folder',
  'Sesje modów': 'Mod sessions',
  'Kopie zapisów': 'Save backups',
  'Kopie DXVK': 'DXVK backups',
  'Ostatni pomiar': 'Last measured',
  'Prefix usuniesz w oknie usuwania gry, a paczki modów w zakładce Mody. Podstawowa kopia DXVK jest chroniona.':
    'Remove prefixes in the game removal dialog and mod packs on the Mods tab. The original DXVK backup is protected.',
  'Sprawdź zajęte miejsce': 'Check disk usage',
  'Do kosza': 'Move to trash',
  'Przypisać mody do nowego katalogu?': 'Reassign mods to the new directory?',
  'Katalog gry zmienił się. Sprawdź ścieżki modów przed ponownym przypisaniem.':
    'Game directory changed. Check the mod paths before reassigning.',
  'Przypisz mody do nowego katalogu': 'Reassign mods to new directory',
  'Przywróć kopię do wybranej gry': 'Restore a backup to a selected game',
  'Przywróć do gry': 'Restore to game',
  'Brakuje DLL. Przywróć kopię w sekcji instalacji i ponownie włącz ReShade.':
    'Missing DLL. Restore the backup in the installation section and enable ReShade again.',
  'Starsza kopia nie ma sum kontrolnych. Sprawdź jej zawartość przed przywróceniem. Kontynuować?':
    'This older backup has no checksums. Inspect the files before restoring. Continue?',
  'Firejail ukrywa HOME. Dla WineHQ i kopii Protona wybierz katalog poza HOME lub ustaw WGM_GAMES_ROOT.':
    'Firejail hides HOME. For WineHQ and Proton backups choose a directory outside HOME or set WGM_GAMES_ROOT.',
  'Zmień katalog nowych gier i środowisk': 'Change folder for new games and runtimes',
  'Firejail może ukryć /var/tmp. Umieść plik EXE i katalog gry poza /var/tmp, inaczej uruchomienie może się nie udać.':
    'Firejail may hide /var/tmp. Keep the EXE and game directory outside /var/tmp to avoid launch failures.',
  'Pobieranie grafik…': 'Downloading artwork…',
  'Grafiki wczytane': 'Artwork loaded',
  'Nie udało się pobrać grafik': 'Failed to load artwork',
  'Metadane Steam': 'Steam metadata',
  'Łączy tytuł z AppID w Steam. Na żądanie sprawdza rozmiar gry w SteamCMD.net po AppID. Grafiki włącz osobno poniżej.':
    'Matches titles with Steam AppIDs. On request, sends a game’s AppID to SteamCMD.net to check its size. Enable artwork separately.',
  'Okładki Steam': 'Steam covers',
  'Automatycznie pobiera okładki po zapisaniu wyboru. Używa AppID lub adresu grafiki Steam.':
    'Automatically downloads covers after saving your choices. Uses the Steam AppID or artwork URL.',
  'Aktualizacje gier': 'Game updates',
  'Wysyła AppID do Steam w celu pobrania ogłoszeń wydawcy.':
    'Sends the AppID to Steam to check publisher announcements.',
  'Pamięć podręczna na dysku': 'Disk cache',
  'Zapisuje wyniki wyszukiwania, dane gier i sklepów, grafiki i wiadomości Steam oraz odczyty skryptów i stanu ReShade. Wyłączenie usuwa wyniki i kopie list.':
    'Saves searches, game and store details, Steam artwork and news, launcher hints and ReShade status. Turning it off removes saved results and library copies.',
  'Zapisano ustawienia.': 'Settings saved.',
  'Wyczyszczono pamięć podręczną. Zachowano lokalne okładki i dopasowania gier.':
    'Cache cleared. Local covers and game matches were kept.',
  'Konta Steam, GOG i Epic Games połączysz w ustawieniach kont. W tej wersji wyszukiwanie metadanych, okładek i wiadomości Steam oraz czasów HowLongToBeat jest wyłączone.':
    'Link Steam, GOG and Epic Games in account settings. Steam metadata, cover and news lookups and HowLongToBeat searches are disabled in this build.',
  'Zapisuje lokalnie listy gier połączonych kont, szczegóły gier i wyniki odczytów z dysku. Wyłączenie usuwa kopie list.':
    'Stores linked game libraries, game details and disk scan results locally. Turning this off removes saved library copies.',
  'Twoja biblioteka gier Windows na Linuksie': 'Your Windows game library on Linux',
  'Integracje zewnętrzne': 'External services',
  'Komputer łączy się bezpośrednio z poniższymi usługami. Widzą one Twój adres IP. Synchronizacją biblioteki zarządzasz osobno w sekcji „Konto Steam”.':
    'Your computer connects directly to the services below. They see your IP address. Manage library sync separately under Steam account.',
  'Dane Steam mogą być niepełne i są udostępniane bez gwarancji. Projekt jest niezależny od Valve. Linki zewnętrzne otwiera przeglądarka.':
    'Steam data may be incomplete and is provided without warranties. This project is independent of Valve. External links open in your browser.',
  'Zapisz wybór': 'Save choices',
  'Wyłącz te usługi': 'Disable these services',
  'Wyczyść pamięć podręczną': 'Clear cache',
  'Wyszukiwanie Steam jest wyłączone w ustawieniach.': 'Steam search is disabled in Settings.',
  'Automatyczne wyszukiwanie HowLongToBeat możesz włączyć w ustawieniach.':
    'Enable automatic HowLongToBeat searches in Settings.',
  'Nieoficjalna integracja. Otwarcie gry bez dopasowania wysyła tytuł do HowLongToBeat. Wynik zapisuje się w bibliotece.':
    'Unofficial integration. Opening an unmatched game sends its title to HowLongToBeat. Matches are saved in your library.',
  'Kliknięcie otworzy wyszukiwarkę w przeglądarce i przekaże tytuł gry.':
    'Clicking opens the search page in your browser and shares the game title.',
  'Aktualizacje Steam są wyłączone w ustawieniach.': 'Steam updates are disabled in Settings.',

  'Niezapisane zmiany': 'Unsaved changes',
  'Wpisz nazwę gry': 'Enter the game name',
  'Cofnij zmiany': 'Revert changes',
  'Zapisano ustawienia gry.': 'Game settings saved.',
  'Jeśli wyjdziesz teraz, utracisz zmiany w ustawieniach gry.':
    'Leaving now will discard your changes to the game settings.',
  'Wróć do edycji': 'Continue editing',
  'Wyjdź bez zapisywania': 'Leave without saving',

  'Pokaż FPS': 'Show FPS',
  'MangoHud dla Vulkan. Skrypt gry może nadpisać to ustawienie.':
    'MangoHud for Vulkan. The game script may override this setting.',
  'MangoHud wyświetli licznik w lewym górnym rogu przy następnym uruchomieniu.':
    'MangoHud will show the counter in the top left on the next launch.',
  'Nie znaleziono MangoHud. Gra uruchamia się bez licznika FPS.':
    'MangoHud was not found. Launching the game without the FPS counter.',

  'ReShade nie utworzył tekstur': 'ReShade could not create textures',
  'Log zawiera błąd DXGI. W tym prefixie Wine nie wykryto DXVK. Jego instalacja może przywrócić panel i efekty.':
    'The log shows a DXGI error. DXVK was not detected in this Wine prefix. Installing it may restore the overlay and effects.',
  'Sprawdź konfigurację grafiki i wersję środowiska uruchamiania.':
    'Check the graphics settings and runtime version.',
  'Błąd kompilacji shaderów': 'Shader compilation failed',
  'Gra wymaga kompilatora efektów DirectX 9. Sprawdź bibliotekę d3dcompiler_43.dll w tym środowisku Wine.':
    'This game requires a DirectX 9 effects compiler. Check d3dcompiler_43.dll in this Wine environment.',
  'Kompilacja efektów DirectX 9 nie powiodła się. Sprawdź D3DCompiler 43 w zakładce Diagnostyka.':
    'DirectX 9 effects failed to compile. Check D3DCompiler 43 in Diagnostics.',
  'Sprawdź pliki efektów i ścieżki w zakładce ReShade.': 'Check effect files and paths in the ReShade tab.',
  'Wine nie znalazł biblioteki Visual C++. Sprawdź, czy gra zawiera wymagany pakiet.':
    'Wine could not find a Visual C++ library. Check whether the game includes the required package.',
  'Wine nie znalazł biblioteki D3DX9. Może być potrzebny pakiet DirectX 9.':
    'Wine could not find a D3DX9 library. You may need the DirectX 9 package.',
  'Problem z prefixem Wine': 'Wine prefix problem',
  'Sprawdź ścieżkę prefixu, uprawnienia i wybraną wersję Wine.':
    'Check the prefix path, permissions and selected Wine version.',
  'Błąd inicjalizacji Vulkan': 'Vulkan initialization failed',
  'Sprawdź sterownik karty graficznej i obsługę Vulkan w wybranym środowisku.':
    'Check your graphics driver and Vulkan support in the selected runtime.',
  'Gra szybko zakończyła pracę z błędem': 'The game exited early with an error',
  'Sprawdź końcowe wpisy w logu uruchamiania oraz ścieżkę EXE.':
    'Check the last entries in the launch log and the EXE path.',
  'Brak miejsca na dysku': 'Disk full',
  'Sprawdź wolne miejsce i limit dysku w katalogu gry.':
    'Check free space and disk quota in the game directory.',
  'Proton nie załadował klienta Steam': 'Proton failed to load the Steam client',
  'Sprawdź wymagania gry i wybraną wersję Protona.':
    'Check the game requirements and selected Proton version.',
  'Analiza będzie dostępna po zamknięciu gry.': 'Analysis will be available when the game exits.',
  'W dostępnych logach nie znaleziono znanych błędów.': 'No known errors found in the available logs.',
  'Brak logu do analizy. Uruchom grę z aplikacji.': 'No log to analyze. Launch the game from the app.',
  'Konfiguracja gry zmieniła się. Uruchom grę ponownie, aby zebrać aktualne dane.':
    'Game settings changed. Launch the game again to collect new data.',
  'Sprawdź poniższe wskazówki przed zmianą ustawień.':
    'Review the suggestions below before changing settings.',
  'Analiza ostatniego uruchomienia': 'Last launch analysis',
  'Analizowanie logów…': 'Analyzing logs…',
  'Fragment logu uruchamiania': 'Launch log excerpt',
  'Czas i kod zakończenia': 'Duration and exit code',
  'Ustawienia gry': 'Game settings',

  'Instalacja DXVK': 'DXVK installation',
  'Aktualizacja DXVK': 'DXVK update',

  'Sprawdzanie środowiska gry': 'Checking the game environment',
  'Sprawdzanie lokalnego pakietu i sumy SHA-256': 'Checking the local package and SHA-256',
  'Pobieranie z GitHub': 'Downloading from GitHub',
  'Weryfikacja sumy SHA-256': 'Verifying SHA-256',
  'Tworzenie kopii plików gry': 'Backing up game files',
  'Instalowanie bibliotek przez Winetricks': 'Installing libraries with Winetricks',
  'Sprawdzanie zainstalowanych bibliotek': 'Checking installed libraries',
  'Przywracanie plików po błędzie': 'Restoring files after an error',
  'Przywracanie plików z kopii': 'Restoring files from backup',
  'Przywrócono pliki DXVK': 'DXVK files restored',
  'Zainstalowano DXVK': 'DXVK installed',
  'Nie udało się zmienić DXVK': 'Could not change DXVK',
  'Zmiana dotyczy tylko tej gry. Przed instalacją zapiszemy kopię bibliotek i ustawień Wine.':
    'Only this game will be affected. We’ll back up the libraries and Wine settings before installation.',
  'Jeśli pakietu nie ma na dysku, pobierzemy go z GitHub. Sprawdzimy też sumę SHA-256.':
    'If the package isn’t on disk, we’ll download it from GitHub. We’ll also check its SHA-256 checksum.',
  'Poczekaj na zakończenie operacji. Nie zamykaj aplikacji.':
    'Keep the app open until the operation finishes.',
  'Uruchom grę, aby sprawdzić wynik.': 'Launch the game to check the result.',
  'Ścieżka do gry': 'Game path',

  'Opcjonalna instalacja przez Winetricks': 'Optional installation with Winetricks',
  'Jeśli gra działa, nic nie instaluj. Brak potwierdzenia w historii Winetricks nie oznacza braku biblioteki.':
    'If the game works, leave it as is. A library may be installed even if it is missing from the Winetricks history.',
  'Składnik do zainstalowania': 'Component to install',
  'Wybierz składnik': 'Choose a component',
  'Winetricks potwierdził instalację. Sprawdź działanie gry.':
    'Winetricks confirmed installation. Test the game.',

  'Pobrać DXVK z GitHub, sprawdzić SHA-256 i zachować kopię bieżącej wersji przed aktualizacją?':
    'Download DXVK from GitHub, verify SHA-256 and back up the current version before updating?',
  'Przywrócić wersję DXVK sprzed ostatniej aktualizacji?':
    'Restore the DXVK version from before the last update?',
  'Wersję DXVK zmienisz razem z Protonem w ustawieniach gry.':
    'Change DXVK by switching Proton versions in game settings.',
  'Sprawdź aktualizacje DXVK': 'Check for DXVK updates',
  'Najnowsze wydanie': 'Latest release',
  'Nie rozpoznano lokalnej wersji.': 'Local version unknown.',
  Aktualna: 'Up to date',
  'Poczekaj na zakończenie operacji sklepu.': 'Wait for the store operation to finish.',
  'Brak nowszej wersji.': 'No newer version available.',
  'Dostępna aktualizacja.': 'Update available.',
  'Sprawdź wersje bibliotek i dostępność Winetricks.': 'Check DLL versions and Winetricks availability.',
  'Aktualizuj DXVK': 'Update DXVK',
  'Cofnij aktualizację DXVK': 'Undo DXVK update',

  'Nową wersję wybierasz osobno dla każdej gry. Przed aktualizacją Protona zachowaj kopię, aby móc do niej wrócić.':
    'Choose a version for each game separately. Keep a copy of Proton before updating so you can switch back.',
  'Dostępne środowiska': 'Available runtimes',
  'Sprawdź wersje': 'Check versions',
  Zainstalowano: 'Installed',
  'Kopia niedostępna. Sprawdź pliki w Steam.': 'Copy unavailable. Verify files in Steam.',
  'Kopia zachowana': 'Copy saved',
  'Zachowaj kopię': 'Keep a copy',
  'Sprawdź w Steam': 'Verify in Steam',
  'Zainstaluj w Steam': 'Install in Steam',
  'Trwa operacja…': 'Working…',
  'Po zakończeniu pracy Steam odśwież listę.': 'Refresh the list when Steam finishes.',
  'Wersja jest dostępna w ustawieniach gry.': 'The version is available in game settings.',

  'Uszkodzona kopia': 'Damaged backup',

  'Kopia zapisów jest gotowa.': 'Save backup created.',
  'Przywrócono zapisy.': 'Saves restored.',
  'Kopia ręczna': 'Manual backup',
  'Przed przywróceniem': 'Before restore',
  'Przed usunięciem': 'Before removal',
  'Zapisy gry': 'Game saves',
  'Kopie zapisów wszystkich gier': 'All game backups',
  'Sprawdź listę zapisów i ustawień. Jeśli czegoś brakuje, dodaj folder.':
    'Review detected saves and settings. Add a folder if anything is missing.',
  'Kopie pozostają dostępne po usunięciu gry z biblioteki.':
    'Backups remain available after removing a game from the library.',
  'Wykryte pliki': 'Detected files',
  'Wybierz folder': 'Choose folder',
  'Utwórz kopię': 'Create backup',
  'Odłącz folder': 'Disconnect folder',
  'Pokaż pliki': 'Show files',
  'Nie wykryto zapisów. Wskaż folder zawierający tylko zapisy tej gry.':
    'No saves detected. Choose a folder containing only this game’s saves.',
  'Kopia obejmuje wszystkie pliki z wybranego folderu. Zamknij gry przed kopiowaniem lub przywracaniem.':
    'The backup includes all files in the selected folder. Close games before backing up or restoring.',
  'Przetwarzanie…': 'Working…',
  'Historia kopii': 'Backup history',
  'Nie ma jeszcze kopii zapisów.': 'No backups yet.',
  Pliki: 'Files',
  'Otwórz folder': 'Open folder',
  Przywróć: 'Restore',
  Zapisy: 'Saves',
  'Przed usunięciem utworzymy kopię wykrytych zapisów. Sprawdź ich listę w zakładce Zapisy.':
    'Detected saves will be backed up before removal. Review the list in the Saves tab.',

  'Brak miejsca lub przekroczony limit dysku przy starcie Protona.':
    'Proton could not start because the disk is full or the quota was exceeded.',
  'Proton nie załadował biblioteki klienta Steam. Sprawdź log w Diagnostyce.':
    'Proton could not load the Steam client library. Check the log in Diagnostics.',

  '(domyślne)': '(default)',

  'Wydawca ogłosił nowszą wersję na Steam.': 'The publisher announced a newer version on Steam.',
  'WERSJA OGŁOSZONA NA STEAM': 'VERSION ANNOUNCED ON STEAM',

  'Zapisz puste pole, aby przywrócić automatyczne wykrywanie wersji.':
    'Save an empty field to restore automatic version detection.',

  'Wydawca ogłosił nowszą wersję Windows.': 'The publisher announced a newer Windows version.',
  'Numery wersji są zgodne.': 'The version numbers match.',
  'Lokalny numer jest wyższy niż w ogłoszeniu.':
    'The local version number is higher than the announced version.',
  'Nie można porównać wersji.': 'Versions cannot be compared.',
  'Wpisano ręcznie': 'Entered manually',
  'Ostatnie uruchomienie': 'Last launch',
  'Zapis w bibliotece': 'Library record',
  'OSTATNIE OGŁOSZENIE Z WERSJĄ WINDOWS': 'LAST ANNOUNCED WINDOWS VERSION',
  'Zapisany wynik': 'Cached result',
  Sprawdzono: 'Checked',
  'Nowsza wersja': 'Newer version',

  'Sprawdzanie plików gry…': 'Checking game files…',
  'Kopiowanie gry': 'Copying game',
  'Utworzono osobną kopię gry.': 'Created a separate game copy.',

  'Gry z katalogu domowego wymagają osobnej kopii poza nim. Kreator poprosi o wybór folderu i potwierdzenie. Pozostałe gry uruchamia z obecnej lokalizacji.':
    'Games in your home directory need a separate copy outside it. Choose the game folder and confirm when prompted. Other games run from their current location.',

  'W tym prefixie znajduje się plik EXE gry. Razem z prefixem przeniesiesz do kosza także pliki gry.':
    'This prefix contains the game executable. Moving the prefix to the trash will also move game files.',

  'Usuń prefix Proton': 'Remove Proton prefix',
  'Nie skonfigurowano prefixu': 'No prefix configured',
  'Wybrany katalog zawiera drugi katalog. Zaznacz oba, aby przenieść je razem do kosza.':
    'The selected folder contains the other folder. Select both to move them to the trash together.',
  'Wraz z katalogami możesz utracić lokalne zapisy gry i ustawienia. Sprawdź ścieżki przed potwierdzeniem.':
    'These folders may contain local saves and settings. Check the paths before confirming.',
  'Przenieś do kosza…': 'Move to trash…',

  'Instalacja została przerwana. Pliki mogą być niekompletne. Sprawdź log i wybierz EXE ręcznie, jeśli gra została zainstalowana.':
    'Installation was interrupted. Files may be incomplete. Check the log and select the EXE manually if the game was installed.',

  'Zmień EXE': 'Change EXE',

  'Brak logu': 'No log',
  Domyślne: 'Defaults',
  'Dostępna instalacja': 'Available to install',
  'Naprawa i kopia ustawień': 'Repair and backup',
  'Naprawa ustawia lokalne ścieżki shaderów i presetu oraz wybrane powyżej skróty.':
    'Repair sets local shader and preset paths and the shortcuts selected above.',
  Shadery: 'Shaders',
  'Skróty klawiszowe': 'Keyboard shortcuts',
  'Starszy log': 'Outdated log',
  'Wybierz obsługiwane klawisze.': 'Choose supported keys.',
  'Zapisać wybrane skróty w ReShade.ini?': 'Save these shortcuts in ReShade.ini?',
  'Zapisz skróty': 'Save shortcuts',
  Preset: 'Preset',
  'W konfiguracji': 'Configured',
  'Zapisz lub importuj preset': 'Save or import a preset',

  'Potwierdzam działanie tych ustawień w tej grze na tym komputerze':
    'I have tested these settings with this game on this computer',
  'Sprawdzono w grze': 'Tested with',

  Brak: 'Missing',
  'Zaznacz składniki do sprawdzania. Zapis profilu nie instaluje pakietów.':
    'Select components to check. Saving a profile does not install packages.',
  'Sprawdź zmiany w formularzu i kliknij „Zapisz zmiany”, aby je zachować.':
    'Review the form and click “Save changes” to keep these settings.',
  'Profile i zależności': 'Profiles and dependencies',
  'Profil zachowuje EXE, katalog gry i jej prefix. Propozycje wymagają sprawdzenia na tej grze.':
    'Profiles keep the game’s EXE, folder and prefix. Suggested profiles still need testing with this game.',
  'Przywróć poprzednie ustawienia uruchamiania': 'Restore previous launch settings',
  Propozycja: 'Suggested',
  Zależności: 'Dependencies',
  Zarządzany: 'Managed',

  'Zainstalować DXVK 3.2.1 w tym prefixie Wine? Jeśli brak lokalnej kopii, aplikacja pobierze pakiet z GitHub. Przed instalacją sprawdzi SHA-256 i utworzy kopię plików.':
    'Install DXVK 3.2.1 in this Wine prefix? If no local copy is available, the app will download it from GitHub. It will check SHA-256 and back up files before installation.',

  'Zezwolić Winetricks na dostęp do sieci i pobranie DXVK z GitHub do tego prefixu Wine? Aplikacja najpierw wykona kopię.':
    'Allow Winetricks to access the network and download DXVK from GitHub into this Wine prefix? The app will create a backup first.',

  'Bez wymuszenia przez aplikację': 'No app override',
  'Brak logu ReShade. Uruchom grę i sprawdź ponownie.': 'No ReShade log. Launch the game and check again.',
  'Błąd DXGI w logu. Sprawdź DXVK w tym prefixie.': 'DXGI error in log. Check DXVK in this prefix.',
  'Błędy w logu': 'Log errors',
  'Cofnij instalację DXVK': 'Undo DXVK installation',
  'Diagnostyka grafiki': 'Graphics diagnostics',
  'Instaluj DXVK': 'Install DXVK',
  'Kompilacja nie potwierdza widocznego efektu. Porównaj obraz w grze.':
    'Compilation does not confirm a visible effect. Compare the image in game.',
  'Kompilacja shaderów presetu': 'Preset shaders compiled',
  'Log może być nieaktualny. Uruchom grę i sprawdź ponownie.':
    'The log may be out of date. Launch the game and check again.',
  'Menu ReShade': 'ReShade menu',
  'Napraw konfigurację': 'Repair configuration',
  'Nie potwierdzono': 'Unconfirmed',
  'Nie znaleziono': 'Not found',
  'Ostatni log': 'Latest log',
  'Preset z konfiguracji': 'Configured preset',
  'Przy problemach z Direct3D 11 sprawdź DXVK. Nie każda gra go wymaga.':
    'For Direct3D 11 issues, check DXVK. Some games work without it.',
  'Przy starcie gry': 'On launch',
  'Przywrócić ReShade.ini z kopii sprzed naprawy?': 'Restore the backup of ReShade.ini made before repair?',
  'Przywrócić pliki sprzed instalacji DXVK w tym prefixie?':
    'Restore files from before DXVK installation in this prefix?',
  'Przywróć ReShade.ini': 'Restore ReShade.ini',
  'Skróty w pliku INI': 'Shortcuts in INI file',
  'Sprawdź logi': 'Check logs',
  'Trwa zmiana konfiguracji…': 'Updating configuration…',
  'Wybierz różne skróty.': 'Select different shortcuts.',
  Wykryto: 'Detected',
  Wyłączony: 'Disabled',
  'Włącz / wyłącz efekty': 'Toggle effects',
  'Zainstalować DXVK w tym prefixie Wine po wykonaniu kopii?':
    'Install DXVK in this Wine prefix after making a backup?',
  'Zapisano zmiany. Uruchom grę, aby sprawdzić wynik.': 'Changes saved. Launch the game to verify.',
  'Zapisać kopię ReShade.ini, ustawić lokalne ścieżki shaderów i presetu oraz zastąpić skróty?':
    'Back up ReShade.ini, set local shader and preset paths and replace shortcuts?',
  'Zarządzany przez Proton': 'Managed by Proton',
  'Zastosowanie zapisuje ReShadePreset.ini i wskazuje go w konfiguracji ReShade.':
    'Applying saves ReShadePreset.ini and selects it in the ReShade configuration.',

  'Klient Protona': 'Proton client',
  'Pliki startowe są dostępne': 'Launch files are available',
  'Pokaż ścieżki': 'Show paths',
  'Prefix gry': 'Game prefix',
  'Sprawdzanie konfiguracji…': 'Checking configuration…',
  'Sprawdź dostęp do dysku i wskazanych plików. Po zmianie EXE katalog roboczy zostanie ustawiony na folder nowego pliku.':
    'Check access to the drive and the listed files. Changing the EXE sets the working directory to the new file’s folder.',
  'Sprawdź konfigurację gry': 'Check game configuration',
  'Sprawdź ponownie': 'Check again',
  'Ukryj ścieżki': 'Hide paths',
  'Zmień EXE i katalog roboczy': 'Change EXE and working directory',
  'Niedokończone instalacje': 'Unfinished installations',
  'Wczytywanie zapisanych instalacji…': 'Loading saved installations…',
  'Brak instalacji do wznowienia.': 'No installations to resume.',
  'Gotowa do dokończenia': 'Ready to finish',
  'Przerwana. Możesz kontynuować od wyboru pliku gry.':
    'Interrupted. You can continue by choosing the game executable.',
  'Proces instalacji jest oznaczony jako aktywny.': 'Installation is marked as running.',
  'Gra została już zapisana w bibliotece.': 'The game is already in your library.',
  'Otwieranie…': 'Opening…',
  Wznów: 'Resume',
  'Otwórz log': 'Open log',
  'Otwórz log instalacji': 'Open installation log',
  Porzuć: 'Discard',
  'Gra zapisana. Nie udało się odświeżyć biblioteki.': 'Game saved. Could not refresh the library.',
  'Odśwież bibliotekę': 'Refresh library',
  'Zatrzymać instalator? Pliki pozostaną na dysku, ale mogą być niekompletne.':
    'Stop the installer? Files will stay on disk but may be incomplete.',
  'Zatrzymywanie…': 'Stopping…',
  'Oczekiwanie na zamknięcie usług Wine': 'Waiting for Wine services to close',
  'Aktywne procesy instalatora': 'Active installer processes',
  'Przygotowuję środowisko gry…': 'Preparing the game environment…',
  'WineRift otworzy instalator po zakończeniu tego etapu.':
    'WineRift will open the installer when this step finishes.',
  'Czekam na okno instalatora…': 'Waiting for the installer window…',
  'Gdy okno będzie gotowe, pojawi się nad WineRift.':
    'The window will appear above WineRift when it is ready.',
  'Instalator jest otwarty': 'The installer is open',
  'Dokończ instalację, a potem wybierz plik gry.': 'Finish setup, then select the game executable.',
  'Instalator działa w osobnym oknie': 'The installer is running in a separate window',
  'Jeśli okno jest zasłonięte, użyj Alt + Tab.':
    'If the window is hidden behind another one, press Alt + Tab.',
  'Zamykam środowisko instalatora…': 'Closing the installer environment…',
  'Za chwilę wybierzesz plik uruchamiający grę.': 'You will be able to select the game executable shortly.',
  'Okno jest chwilowo niedostępne. Spróbuj ponownie.': 'The window is temporarily unavailable. Try again.',
  'Pokaż instalator': 'Show installer',
  'Instalator czeka na zakończenie procesów': 'Waiting for installer processes to finish',
  'Zakończ instalator i przejdź do wyboru EXE': 'Stop installer and choose EXE',
  'Nie skonfigurowano DXVK i VKD3D-Proton. Sprawdź log instalatora.':
    'DXVK and VKD3D-Proton were not configured. Check the installer log.',
  'Błąd Bubblewrap': 'Bubblewrap error',
  'Sprawdź obsługę OverlayFS i uprawnienia do katalogu gry. W zakładce Mody możesz uruchomić grę bez modów.':
    'Check OverlayFS support and game folder permissions. You can launch without mods from the Mods tab.',
  Mody: 'Mods',
  'Usunąć kopię moda z menedżera?': 'Remove the mod copy from the manager?',
  'Pliki docelowe': 'Target files',
  Zastępuje: 'Replaces',
  Konflikty: 'Conflicts',
  'Utworzono kopię zapisów.': 'Save backup created.',
  'Ostatni włączony mod wygrywa konflikt plików. Zmiana zestawu może wpłynąć na zapisy.':
    'The last enabled mod wins file conflicts. Changing mods may affect saves.',
  'Kopia zapisów': 'Back up saves',
  'Graj bez modów': 'Play without mods',
  'Zamknij grę przed zmianą modów.': 'Close the game before changing mods.',
  'Brak Bubblewrap. Możesz zagrać bez modów.': 'Bubblewrap is missing. You can play without mods.',
  'Przeciągnij ZIP lub folder moda': 'Drop a ZIP or mod folder here',
  'Tylko zasoby z zaufanych źródeł. Bez DLL, EXE i skryptów.':
    'Only assets from trusted sources. No DLLs, EXEs or scripts.',
  'Dodaj ZIP': 'Add ZIP',
  'Dodaj folder': 'Add folder',
  'Folder źródłowy': 'Source folder',
  'Podfolder gry (opcjonalnie)': 'Game subfolder (optional)',
  'Wersja moda (opcjonalnie)': 'Mod version (optional)',
  'Odśwież podgląd': 'Refresh preview',
  'Sprawdziłem zapisy. Postęp w instalacji gry przetrwa tylko w wykrytym lub wskazanym folderze zapisów.':
    'I checked my saves. Progress inside the game installation persists only in detected or selected save folders.',
  'Dodaj i włącz': 'Add and enable',
  Wyżej: 'Move up',
  Niżej: 'Move down',
  'Usuń mod': 'Remove mod',
  'Zmiany pozostawione przez grę': 'Changes left by the game',
  Statystyki: 'Statistics',
  'Zakres czasu': 'Time range',
  '7 dni': '7 days',
  '30 dni': '30 days',
  'Cały okres': 'All time',
  'Łączny czas gry': 'Total playtime',
  'Zapisane sesje': 'Recorded sessions',
  'Średnia sesja': 'Average session',
  'Najdłuższa sesja': 'Longest session',
  'Łączny czas uwzględnia wcześniejszy licznik i ręczne korekty. Pozostałe statystyki sesji dotyczą tylko zapisanych rozgrywek.':
    'Total playtime includes previous hours and manual changes. Session metrics use recorded sessions only.',
  'Najdłużej grane': 'Most played',
  'Ostatnie 7 dni': 'Last 7 days',
  'Ostatnie 30 dni': 'Last 30 days',
  'Sesje według dnia rozpoczęcia': 'Sessions grouped by start date',
  'Historia sesji': 'Session history',
  'Pierwsza sesja pojawi się po zakończeniu gry uruchomionej z biblioteki.':
    'Launch a game from the library and finish playing to record your first session.',
  'Brak zapisanych sesji w tym okresie.': 'No sessions recorded in this period.',
  Data: 'Date',
  Początek: 'Start',
  Koniec: 'End',
  'Pokaż więcej': 'Show more',
  'Sortuj według': 'Sort by',
  'Domyślna kolejność': 'Default order',
  'Najdłuższy czas gry': 'Most played',
  'Ostatnio uruchamiane': 'Recently launched',
  'Najpierw z aktualizacją': 'Updates first',
  'Brak daty': 'No date recorded',
  'Porzucić tę instalację? Usunięty zostanie zapis sesji. Pliki gry i prefix pozostaną na dysku.':
    'Discard this installation session? The game files and prefix will remain on disk.',
  'Wznawiasz niedokończoną sesję. Sprawdź katalog instalacji i wskaż główny plik EXE gry.':
    'Resuming an unfinished session. Check the installation folder and choose the main game EXE.',
  'Proces instalatora zakończył działanie. Wybierz główny plik EXE, który będzie uruchamiał grę.':
    'The installer has exited. Choose the main EXE to launch the game.',
  'Nie udało się sprawdzić procesów gry; czas sesji nie został zapisany.':
    'Could not inspect game processes; session time was not saved.',
  'Nie udało się wiarygodnie ustalić czasu sesji; czas nie został zapisany.':
    'Could not reliably determine session time; it was not saved.',
  Powiadomienia: 'Notifications',
  'Wybierz wykryte środowisko używane do uruchomienia gry.':
    'Choose the detected runtime used to launch the game.',
  'To są wskazówki odczytane ze składni skryptu. Skrypt nie był wykonywany, a zmienne i logika powłoki nie są rozwijane.':
    'These hints come from static script analysis. The script was not run and shell variables and logic were not expanded.',

  'Profil uruchamiania ·': 'Launch profile ·',
  '· wybierz, aby potwierdzić': '· select to confirm',
  'Przygotowanie środowiska': 'Preparing runtime environment',
  'Szczegóły kroków poniżej pochodzą z jego raportów.':
    'The step details below are based on reported progress.',
  'np.': 'e.g.',
  '), zamiast dysku Z:.': '), instead of drive Z:.',
  'Plik docelowy:': 'Target file:',
  'Biblioteka presetów': 'Preset library',
  'Grafika gry dodana': 'Game artwork added',
  'Importowanie gier': 'Importing games',
  'Zamknij powiadomienie': 'Dismiss notification',
  'Uruchamianie gry': 'Launching game',
  'Pomiar czasu gry': 'Tracking playtime',
  'trwa uruchamianie…': 'starting…',
  '◌　Importowanie…': '◌　Importing…',
  'Zapisywanie gry w bibliotece…': 'Saving game to the library…',
  'GRA LOKALNA': 'LOCAL GAME',
  'np. 1.2.3': 'e.g. 1.2.3',
  'Profil uruchamiania gry': 'Game launch profile',
  'Profile uruchamiania Wine i Firejail': 'Wine and Firejail launch profiles',
  'np. Rayman Legends': 'e.g. Rayman Legends',
  'Nazwa pojawi się po wybraniu EXE': 'Select an EXE to fill in the game name',
  'Wykryto automatycznie': 'Detected automatically',
  'Użyj wykrytej nazwy': 'Use detected name',

  Gra: 'Game',
  'Importowanie gier…': 'Importing games…',
  'Nie znaleziono nowych gier do zaimportowania.': 'No new games found to import.',
  'proces zakończył się zbyt szybko, aby wiarygodnie zmierzyć czas.':
    'the process ended too quickly to reliably track playtime.',
  zapisano: 'saved',
  'Nie skonfigurowano': 'Not configured',
  'z dodatkami': 'with extras',
  '100%': '100%',

  'Nie można pobrać danych HowLongToBeat. Otwórz serwis i wybierz dopasowanie ręcznie.':
    'Could not load HowLongToBeat data. Open the website and select a match manually.',
  'Ostatnio sprawdzono:': 'Last checked:',
  'Nieprawidłowy format profili': 'Invalid profile format',
  'Błąd importu': 'Import error',
  'Czas gry opiera się na obserwacji grupy procesów; niektóre gry mogą wymagać ręcznej korekty.':
    'Playtime is based on process group tracking; some games may require manual correction.',
  Usuń: 'Remove',
  'Domyślnie odłączona sieć; możesz ją włączyć, gdy gra tego wymaga.':
    'Network access is disabled by default; enable it if the game requires it.',
  'Poczekaj na zakończenie instalatora; czas pozostały jest tylko szacunkiem.':
    'Wait for the installer to finish; the remaining time is only an estimate.',
  'Zastosowanie kopiuje preset do pliku ReShadePreset.ini; nie zmienia CurrentPresetPath w ReShade.ini.':
    'Applying copies the preset to ReShadePreset.ini; it does not change CurrentPresetPath in ReShade.ini.',
  'ReShade i presety': 'ReShade and presets',
  'Nie skonfigurowano katalogu gry': 'Game directory not configured',
  'Nie skonfigurowano prefixu Wine': 'Wine prefix not configured',
  'Usuwanie…': 'Removing…',
  'Ograniczony odczyt': 'Limited inspection',
  'Wybierz　›': 'Select　›',
  'Brak czasu w serwisie': 'No time available',
  'Brak wyników': 'No results',
  'Instalator Windows (.exe)': 'Windows installer (.exe)',
  'Lokalizacja instalacji': 'Installation location',
  'Lokalizacja konfiguracji': 'Configuration location',
  'Wybierz plik EXE zainstalowanej gry': 'Select the installed game EXE',
  'Plik EXE zainstalowanej gry': 'Installed game EXE',
  'Nie wybrano': 'Not selected',
  'Gotowe.': 'Done.',
  'ReShade wykryty': 'ReShade detected',

  'Czas gry': 'Playtime',
  'Sprawdzanie…': 'Checking…',
  'Pliki wykryte': 'Files detected',
  'Nie wykryto': 'Not detected',
  'Stan ReShade dotyczy plików; działanie efektów sprawdź w grze.':
    'ReShade status reflects files; verify effects in the game.',

  'Włącz ReShade': 'Enable ReShade',
  'Skopiuj ReShade, shadery i aktywny preset z innej gry.':
    'Copy ReShade, shaders and the active preset from another game.',
  'Gra źródłowa': 'Source game',
  'Wyszukiwanie…': 'Searching…',
  'Brak dostępnych gier z ReShade': 'No games with ReShade available',
  'Instalowanie…': 'Installing…',
  'Instalacja ręczna': 'Manual installation',
  'Skopiowano ReShade i aktywny preset z gry': 'Copied ReShade and the active preset from',
  'Uruchom grę, aby sprawdzić działanie.': 'Launch the game to verify that it works.',

  'ReShade jest wykryty': 'ReShade detected',
  'ReShade nie jest jeszcze wykryty': 'ReShade not detected',
  'Sprawdź plik gry': 'Check the game file',
  'Wybierz preset poniżej. Uruchom grę, aby sprawdzić, czy efekty się ładują.':
    'Choose a preset below. Launch the game to check whether effects load.',
  'Wybierz pliki ReShade, aby rozpocząć instalację.': 'Choose ReShade files to start installation.',
  'Wskaż plik EXE gry w ustawieniach, aby zarządzać ReShade.':
    'Select the game EXE in settings to manage ReShade.',
  'Plik gry': 'Game file',
  'wykryto ze skryptu': 'detected from script',
  'Instalacja i usuwanie': 'Installation and removal',

  'Data nieznana': 'Unknown date',
  Wstecz: 'Back',
  Dalej: 'Forward',
  Ulubiona: 'Favorite',
  Uruchomiono: 'Running',
  'Wybrano:': 'Selected:',
  'Aktualizacje i wersja': 'Updates and version',
  'Presety i ustawienia': 'Presets and settings',
  'Sekcje gry': 'Game sections',
  'godz.': 'hrs',
  fabuła: 'main story',
  'fabuła i dodatki': 'main story and extras',
  'LOKALNA BIBLIOTEKA': 'LOCAL LIBRARY',

  'Ta gra korzysta z własnego skryptu, który określa środowisko i ustawienia Firejail. Profile aplikacji nie zmieniają sposobu jej uruchamiania.':
    'This game uses its own script to configure the runtime and Firejail. Application profiles do not change how it launches.',
  'Ogłoszenia mogą dotyczyć innej edycji lub gałęzi gry. Nie oznaczają same w sobie, że brakuje Ci aktualizacji.':
    'Announcements may apply to another edition or branch and do not by themselves mean you are missing an update.',
  'Gra została dodana. Jej pierwsze uruchomienie pozwoli sprawdzić konfigurację.':
    'The game was added. Its first launch will let you verify the configuration.',
  'Nie można odczytać istniejących profili. Nie zostaną nadpisane.':
    'Existing profiles could not be read and will not be overwritten.',
  'Wskaż plik EXE gry': 'Select the game EXE',
  'Wybrano okładkę. Zapisz grę, aby ją zachować.': 'Artwork selected. Save the game to keep it.',
  'Ścieżka nawigacji': 'Breadcrumb',
  'Instalacja utworzy kopię dxgi.dll, ReShade.ini, ReShadePreset.ini i shaderów. Istniejące ReShade.ini i preset zostaną zachowane bez zmian. Kontynuować?':
    'Installation will back up dxgi.dll, ReShade.ini, ReShadePreset.ini and shaders. Existing ReShade.ini and preset files will remain unchanged. Continue?',
  'Pliki ReShade zostały zainstalowane. Sprawdź ustawienia dxgi w Wine i uruchom grę, aby potwierdzić działanie.':
    'ReShade files were installed. Check the dxgi Wine configuration and launch the game to confirm it works.',
  'Usunąć instalację ReShade tej aplikacji i przywrócić kopię plików sprzed instalacji?':
    'Remove this application’s ReShade installation and restore the previous files?',
  'Nie udało się wiarygodnie ustalić plików ReShade. Wskaż plik EXE w ustawieniach gry.':
    'Could not reliably locate ReShade files. Select the game EXE in settings.',
  'Nie znaleziono plików ReShade przy sprawdzonym pliku EXE.':
    'No ReShade files were found beside the inspected EXE.',
  'Pliki ReShade zostały wykryte przy pliku EXE. To nie potwierdza, że efekty ładują się w grze.':
    'ReShade files were found beside the EXE. This does not confirm that effects load in the game.',
  'Sprawdzanie plików ReShade przy pliku EXE.': 'Checking for ReShade files beside the EXE.',
  'Sprawdzam ReShade…': 'Checking ReShade…',
  'Pliki ReShade wykryte': 'ReShade files detected',
  'ReShade nie wykryty': 'ReShade not detected',
  'ReShade: nieustalony': 'ReShade: unknown',
  'Wskaż oficjalny ReShade64.dll (np. wyodrębniony z instalatora ReShade) oraz bibliotekę shaderów zawierającą katalogi Shaders i Textures. Możesz też wybrać lokalne pliki, którym ufasz. Konfiguracja Wine i ustawienia DLL w skrypcie nie zostaną zmienione; gra może wymagać osobnego ustawienia dxgi.':
    'Select the official ReShade64.dll and a shader library containing Shaders and Textures. You can also choose trusted local files. Wine and script DLL settings will not be changed; the game may require separate dxgi configuration.',
  'Usuwanie obsługuje wyłącznie instalacje wykonane przez tę aplikację; inne kopie pozostają nietknięte.':
    'Removal only supports installations made by this application; other copies are left intact.',
  'Nie wybrano pliku': 'No file selected',
  'Nie wybrano katalogu': 'No directory selected',
  'Biblioteka shaderów ': 'Shader library ',
  'Nie znaleziono gry.': 'Game not found.',
  'Nie udało się wykryć środowisk: ': 'Could not detect runtimes: ',
  'Import nie powiódł się: ': 'Import failed: ',
  'Nie udało się odczytać logu: ': 'Could not read log: ',
  'Nie udało się zapisać czasu: ': 'Could not save playtime: ',
  'Nie udało się zapisać okładki: ': 'Could not save artwork: ',
  'Nie udało się pobrać wiadomości Steam: ': 'Could not load Steam news: ',
  'Gra lokalna': 'Local game',
  Skrypt: 'Script',
  Nazwa: 'Name',
  'Plik EXE': 'EXE file',
  'Skrypt uruchamiania': 'Launch script',
  'Katalog instalacji': 'Installation directory',
  Zapisz: 'Save',
  URUCHOMIONO: 'RUNNING',
  'Dodano do ulubionych': 'Added to favorites',
  'W ulubionych': 'In favorites',
  'Dodaj do ulubionych': 'Add to favorites',
  'Brak danych': 'No data',
  Godziny: 'Hours',

  'Backend nie potwierdził konfiguracji zainstalowanej gry.':
    'The installed game configuration was not confirmed.',
  'Backend nie zakończył konfiguracji. Sprawdź zgłoszone kroki i spróbuj ponownie.':
    'Setup did not finish. Check the reported steps and try again.',
  'Backend nie zwrócił potwierdzenia zakończenia. Konfiguracja może być niekompletna.':
    'Completion was not confirmed. Setup may be incomplete.',
  'Backend potwierdził wykonanie żądanej konfiguracji.': 'The requested configuration was completed.',
  'Backend zgłosił błąd jednego z kroków, mimo potwierdzenia zakończenia. Sprawdź statusy poniżej.':
    'A step reported an error despite completion. Check the statuses below.',
  'Backend zgłosił błąd jednego z kroków. Sprawdź statusy poniżej.':
    'A step failed. Check the statuses below.',
  'Gra została zainstalowana i dodana do biblioteki.': 'The game was installed and added to the library.',
  'Instalacja EXE nie jest jeszcze dostępna.': 'EXE installation is not available yet.',
  'Instalator został zamknięty. Wybierz główny plik EXE, który będzie uruchamiał grę.':
    'The installer has closed. Select the main game executable.',
  'Lub wskaż inny plik EXE': 'Or select another EXE',
  'Nie udało się dokończyć konfiguracji gry.': 'Could not finish game setup.',
  'Odznacz opcjonalne pakiety do pobrania, np. DirectX, Visual C++ i aktualizacje. Można je dodać później, jeśli gra będzie ich potrzebować.':
    'Uncheck optional downloads such as DirectX, Visual C++ and updates. You can add them later if the game needs them.',
  'Plik EXE istniejącej gry': 'Existing game EXE',
  'Podaj nazwę gry': 'Enter the game name',
  'Podaj nazwę, bezwzględną ścieżkę do pliku EXE i katalogu oraz wybierz obsługiwany runtime.':
    'Enter a name and absolute EXE and directory paths, and select a supported runtime.',
  'Podczas tworzenia prefixu instalacja Wine Mono i Gecko jest pomijana. Gry wymagające tych składników mogą potrzebować dodatkowej konfiguracji.':
    'Wine Mono and Gecko are skipped during prefix creation. Games requiring them may need additional configuration.',
  'Pokazane statusy zmieniają się tylko po otrzymaniu raportu z backendu.':
    'Statuses update when progress is reported.',
  'Skonfiguruj uruchamianie istniejącej gry w osobnym prefixie Wine.':
    'Set up an existing game with a separate Wine prefix.',
  'Skonfiguruj uruchamianie istniejącej gry w osobnym środowisku.':
    'Set up an existing game in a separate environment.',
  'Uruchom instalator Windows w osobnym środowisku.': 'Run the Windows installer in a separate environment.',
  'Utwórz środowisko i uruchom instalator.': 'Create an environment and run the installer.',
  'KATALOG KONFIGURACJI': 'CONFIGURATION DIRECTORY',
  'KATALOG COMPATDATA PROTON': 'PROTON COMPATDATA DIRECTORY',
  'Użyj ścieżki wyliczanej z nazwy': 'Use the path generated from the name',
  'Zmień katalog…': 'Change directory…',
  'niedostępny w kreatorze': 'unavailable in the wizard',
  'Proton zarządza własnym prefixem Windows w katalogu compatdata.':
    'Proton manages its own Windows prefix inside the compatdata directory.',
  'Proton z katalogu domowego nie jest obecnie dostępny, ponieważ Firejail nie udostępnia go bezpiecznie. Wybierz wykryty Proton z /media.':
    'Proton installed in the home directory is currently unavailable because Firejail cannot expose it safely. Choose a detected Proton from /media.',
  'Niedostępny w Firejail': 'Unavailable in Firejail',
  'Sposób dodania gry': 'How to add the game',
  'Wskaż główny plik gry, a nie deinstalator lub narzędzie konfiguracyjne. Plik powinien znajdować się w katalogu instalacji.':
    'Select the main game executable, not an uninstaller or configuration tool. The file must be inside the installation directory.',
  'Wskaż plik EXE zainstalowanej gry.': 'Select the installed game EXE.',
  'Wskaż plik gry': 'Select game executable',
  'Zezwól grze na połączenia sieciowe.': 'Allow the game to connect to the network.',
  'Ścieżka EXE gry': 'Game EXE path',
  'Ścieżka instalatora EXE': 'Installer EXE path',
  Fabuła: 'Main story',
  'Fabuła i dodatki': 'Main story and extras',
  'Ukończenie 100%': 'Completionist',
  'Wpisz tytuł gry': 'Enter a game title',
  'Własny profil': 'Custom profile',
  domyślne: 'default',
  wyłączony: 'disabled',
  włączony: 'enabled',
  'Środowisko nieustalone': 'Unknown runtime',
  'Usuń z biblioteki': 'Remove from library',
  'Steam nie podaje wiarygodnego numeru wersji dla każdej gry.':
    'Steam does not provide a reliable version number for every game.',
  'Wpisz wersję ręcznie': 'Enter version manually',
  'Zmień wersję': 'Change version',
  'Ładowanie aktualizacji': 'Loading updates',
  'Aktualizacje i czas ukończenia': 'Updates and completion time',
  'Aplikacja jest niedostępna.': 'The application is unavailable.',
  'Brak ścieżki uruchamiania': 'No launch path',
  'Błąd uruchamiania': 'Launch error',
  'Gra została dodana do biblioteki.': 'The game was added to the library.',
  'Import zakończony': 'Import complete',
  'Instalacja przez Proton nie jest jeszcze obsługiwana.': 'Installation with Proton is not supported yet.',
  'Instalator jest uruchomiony. Dokończ instalację w jego oknie.':
    'The installer is running. Complete installation in its window.',
  'Nie masz jeszcze ulubionych gier. Otwórz grę i kliknij gwiazdkę, aby ją dodać.':
    'You have no favorite games yet. Open a game and click the star to add it.',
  'Nie udało się ustalić środowiska': 'Could not detect the runtime',
  'Nie udało się zmienić ulubionych': 'Could not update favorites',
  'Zapisano czas poprzedniej sesji': 'Previous session playtime saved',
  'Nie udało się zapisać czasu gry': 'Could not save playtime',
  'WineRift ponowi zapis przy następnym starcie aplikacji lub gry.':
    'WineRift will retry when you next open the app or launch the game.',
  'Wynik jest tylko w pamięci. Zwolnij miejsce i ponów zapis przed zamknięciem WineRift.':
    'Playtime is only in memory. Free up space and retry saving before closing WineRift.',
  'Nie udało się zmierzyć czasu': 'Could not track playtime',
  'Obsługa instalatora jest w przygotowaniu.': 'Installer support is in preparation.',
  'Okładka i połączenie ze Steam zostały zapisane.': 'Artwork and Steam link saved.',
  'Pliki istniejącej gry pozostają na miejscu.': 'Existing game files remain in place.',
  'Podaj poprawną liczbę minut.': 'Enter a valid number of minutes.',
  'Pokaż log': 'Show log',
  'Pomiar zakończony': 'Tracking ended',
  'Proces instalatora zakończony. Wskaż plik EXE gry.': 'The installer has exited. Select the game EXE.',
  'Sieć wyłączona.': 'Network disabled.',
  'Sieć włączona.': 'Network enabled.',
  'Sprawdź dopasowanie': 'Check match',
  'Uruchom aplikację w Electronie, aby korzystać z biblioteki.':
    'Run the application in Electron to use the library.',
  'Usunięto z ulubionych': 'Removed from favorites',
  'Wine 11.23 (domyślne)': 'Wine 11.23 (default)',
  'Wybierz plik EXE…': 'Choose EXE…',
  'Własny skrypt': 'Custom script',
  'Zarządzaj efektami dla tej gry.': 'Manage effects for this game.',
  'pomiar trwa. Czas zapisze się po zakończeniu gry.':
    'tracking is active. Playtime will be saved when the game ends.',
  'Częściowy odczyt': 'Partial inspection',
  'Dynamiczny lub nieokreślony': 'Dynamic or unspecified',
  'Nie wykryto literalnej ścieżki': 'No literal path detected',
  'Podgląd profilu skryptu': 'Script profile preview',
  'Wyłączony (--net=none)': 'Disabled (--net=none)',
  'Włączony lub nieokreślony': 'Enabled or unspecified',
  'Instalacja nie powiodła się.': 'Installation failed.',
  'Nie udało się usunąć ReShade.': 'Could not remove ReShade.',
  'Przywrócono pliki z kopii.': 'Files restored from backup.',
  'ReShade jest już wykryty. Użyj jego kopii zapasowej przed ponowną instalacją.':
    'ReShade is already detected. Use its backup before reinstalling.',
  'Operacja nie powiodła się.': 'Operation failed.',
  'ReShade nie został wykryty': 'ReShade not detected',
  'Zastosowanie presetu jest blokowane, gdy system nie potwierdzi zamknięcia gry.':
    'Applying a preset is blocked unless the system confirms that the game is closed.',

  'Co to jest Firejail?': 'What is Firejail?',
  'Firejail uruchamia grę w odizolowanym środowisku. Może ograniczyć dostęp do plików i sieci; dostępne ograniczenia zależą od ustawień gry.':
    'Firejail runs the game in an isolated environment. It can restrict access to files and the network; restrictions depend on the game settings.',
  Anuluj: 'Cancel',
  Zamknij: 'Close',
  'Wybierz…': 'Choose…',
  'Zapisz zmiany': 'Save changes',
  'Zapisz czas': 'Save time',
  Zmień: 'Change',
  'Dostęp do sieci': 'Network access',
  'Dostęp do sieci dla gry': 'Network access for the game',
  'Ustawienia Firejail': 'Firejail settings',
  'Nazwa gry': 'Game name',
  'Instalator EXE': 'EXE installer',
  'Istniejąca gra': 'Existing game',
  'Utwórz prefix i uruchom instalator.': 'Create a prefix and run the installer.',
  'Wskaż jej EXE. Pliki gry pozostaną w obecnym miejscu.':
    'Select its EXE. Game files will stay where they are.',
  'Wybierz runtime': 'Select a runtime',
  'Wybierz katalog bazowy…': 'Choose base directory…',
  'Pliki gry nie będą kopiowane ani przenoszone.': 'Game files will not be copied or moved.',
  'Konfiguracja w toku': 'Setup in progress',
  'Kończenie konfiguracji': 'Finishing setup',
  'Operacja zakończona': 'Operation completed',
  'Wybierz plik gry…': 'Select game executable…',
  'Znalezione pliki EXE': 'Detected EXE files',
  'KATALOG INSTALACJI': 'INSTALLATION DIRECTORY',
  'PREFIX WINE (TWORZONY AUTOMATYCZNIE)': 'WINE PREFIX (CREATED AUTOMATICALLY)',
  'W oknie instalatora': 'In the installer window',
  'Proponowany folder w instalatorze': 'Suggested folder in the installer',
  'BIBLIOTEKA GIER': 'GAME LIBRARY',
  'Wybierz lokalizację na dysku': 'Select a location on drive',
  'Nie zapisano jeszcze profili.': 'No profiles saved yet.',
  'Profile Wine i Firejail': 'Wine and Firejail profiles',
  'Zapisz bieżące ustawienia i użyj ich ponownie dla innej gry.':
    'Save the current settings to reuse them for another game.',
  Zastosuj: 'Apply',
  'Zapisz ustawienia': 'Save settings',
  'Zapisywanie…': 'Saving…',
  'Połącz z grą Steam': 'Link to a Steam game',
  'Nie znaleziono pasujących gier.': 'No matching games found.',
  Szukaj: 'Search',
  'Szukam…': 'Searching…',
  'Nazwa nowego profilu': 'New profile name',
  'Nazwa profilu': 'Profile name',
  'Usunięty zostanie tylko wpis z biblioteki.': 'Only the library entry will be removed.',
  'Usuń katalog gry': 'Remove game directory',
  'Usuń prefix Wine': 'Remove Wine prefix',
  'Wybierz, które elementy usunąć. Katalogi zostaną przeniesione do kosza.':
    'Choose what to remove. Directories will be moved to the trash.',
  'Czas ukończenia': 'Completion time',
  'DOPASOWANA GRA': 'MATCHED GAME',
  'PLANOWANIE ROZGRYWKI': 'GAMEPLAY PLANNING',
  'WYBIERZ WŁAŚCIWY TYTUŁ': 'SELECT THE CORRECT TITLE',
  'Zmień dopasowanie': 'Change match',
  'Znajdź grę w HowLongToBeat': 'Find game on HowLongToBeat',
  'Otwórz HowLongToBeat ↗': 'Open HowLongToBeat ↗',
  'Nie wybrano dopasowania HowLongToBeat.': 'No HowLongToBeat match selected.',
  'Dane z nieoficjalnej integracji mogą być niedostępne.':
    'Data from the unofficial integration may be unavailable.',
  'Szacunkowy czas na podstawie zgłoszeń graczy HowLongToBeat.':
    'Estimated time based on HowLongToBeat player submissions.',
  'Brak wyników. Spróbuj krótszej nazwy albo sprawdź serwis bezpośrednio.':
    'No results. Try a shorter name or check the website directly.',
  'Aktualizacje Steam': 'Steam updates',
  'NAJNOWSZA OFICJALNA WERSJA': 'LATEST OFFICIAL VERSION',
  'Nie ustalono': 'Unknown',
  'WERSJA I AKTUALIZACJE': 'VERSION AND UPDATES',
  'Wersja gry': 'Game version',
  'ZAINSTALOWANA WERSJA': 'INSTALLED VERSION',
  'Pobieranie…': 'Loading…',
  Odśwież: 'Refresh',
  'Pokaż aktualizacje': 'Show updates',
  'Połącz grę z jej stroną Steam, aby pobierać ogłoszenia.':
    'Link the game to its Steam page to load announcements.',
  'Steam nie zwrócił ogłoszeń dla tej gry.': 'Steam returned no announcements for this game.',
  'Ogłoszenia wydawcy dotyczące tej gry.': 'Publisher announcements for this game.',
  'Sprawdź zapisaną wersję i najnowsze ogłoszenia ze Steam.':
    'Check the saved version and latest Steam announcements.',
  'Katalog gry': 'Game directory',
  'Katalog roboczy': 'Working directory',
  'Nazwa Firejail': 'Firejail name',
  'Plik wykonywalny': 'Executable',
  'Wykryte ustawienia skryptu': 'Detected script settings',
  'Zablokowane ścieżki': 'Blocked paths',
  'Brak zapisanych presetów': 'No saved presets',
  'Importuj preset INI': 'Import INI preset',
  'Nazwa presetu': 'Preset name',
  'Najpierw wskaż plik EXE gry.': 'Select the game EXE first.',
  'Zapisz preset tej gry': 'Save game preset',
  'Zastosuj preset': 'Apply preset',
  'Instaluj ReShade': 'Install ReShade',
  'Biblioteka shaderów': 'Shader library',
  'Wybierz DLL': 'Choose DLL',
  'Wybierz katalog': 'Choose directory',
  Zainstaluj: 'Install',
  'Usuń ReShade i przywróć kopię': 'Remove ReShade and restore backup',
  'Ścieżka ze skryptu': 'Path from script',
  'Biblioteka gier': 'Game library',
  'TWOJA KOLEKCJA': 'YOUR COLLECTION',
  'TWOJA BIBLIOTEKA': 'YOUR LIBRARY',
  BIBLIOTEKA: 'LIBRARY',
  'WSZYSTKIE GRY': 'ALL GAMES',
  'ULUBIONE GRY': 'FAVORITE GAMES',
  '＋ Dodaj grę': '＋ Add game',
  'CZAS GRY': 'PLAYTIME',
  'CZAS UKOŃCZENIA': 'COMPLETION TIME',
  'WERSJA GRY': 'GAME VERSION',
  'EFEKTY GRAFICZNE': 'GRAPHICS EFFECTS',
  'TWOJE GRY': 'YOUR GAMES',
  USTAWIENIA: 'SETTINGS',
  'Twoja gra': 'Your game',
  'Konfiguracja gry': 'Game configuration',
  'Katalog prywatny': 'Private directory',
  'Włącz Firejail': 'Enable Firejail',
  'Wymuś zatrzymanie': 'Force stop',
  'Nie udało się zatrzymać gry': 'Could not stop game',
  'Wybierz zaufaną bibliotekę ReShade zgodną z grą (32 lub 64 bity) i katalog z folderami Shaders oraz Textures. Własny skrypt może wymagać ustawienia dxgi.':
    'Choose a trusted ReShade DLL matching the game (32 or 64 bit) and a folder containing Shaders and Textures. Custom scripts may need a dxgi override.',
  'Gra nadal działa. Czas do zatrzymania pomiaru zapisze się po zamknięciu gry.':
    'The game is still running. Time up to the timer stop will be saved when the game closes.',
  'Zakończ pomiar': 'Stop tracking',
  'Czas gry w minutach': 'Playtime in minutes',
  Diagnostyka: 'Diagnostics',
  'ROZWIĄZYWANIE PROBLEMÓW': 'TROUBLESHOOTING',
  'Ścieżka uruchamiania': 'Launch path',
  'Plik używany do uruchomienia gry': 'File used to launch the game',
  'Profil skryptu': 'Script profile',
  'Log uruchamiania': 'Launch log',
  'Pokaż ustawienia skryptu': 'Show script settings',
  'Odczytaj ustawienia bez uruchamiania skryptu.': 'Read settings without running the script.',
  'Sprawdź informacje z ostatniego uruchomienia gry.': 'Check information from the last launch.',
  'Sprawdź konfigurację i ostatnie uruchomienie.': 'Check configuration and the last launch.',
  'Ta gra nie używa osobnego skryptu.': 'This game does not use a separate script.',
  'Brak dostępnych danych logu dla tej gry.': 'No log data available for this game.',
  'Usuń grę': 'Remove game',
  'Strona Steam': 'Steam page',
  'Domyślne Wine': 'Default Wine',
  'Środowisko uruchamiania': 'Launch environment',
  'Środowisko jest ustawione w skrypcie uruchamiania.':
    'The launch environment is configured in the launch script.',
  'Aby zmienić środowisko tej gry, zmień jej skrypt uruchamiania.':
    'Edit the launch script to change this game’s environment.',
  'Wybierz wykrytą wersję Wine używaną do uruchomienia gry.':
    'Choose the detected Wine version used to launch the game.',
  'Włącz, jeśli gra potrzebuje połączenia z internetem.': 'Enable if the game needs an internet connection.',
  '‹　Wróć': '‹　Back',
  '⚙　Ustawienia': '⚙　Settings',
  'SPOSÓB URUCHAMIANIA': 'LAUNCH METHOD',
  'ŹRÓDŁO DANYCH': 'DATA SOURCE',
  'O GRZE': 'ABOUT',
  'ODNOŚNIKI I ZARZĄDZANIE': 'LINKS AND MANAGEMENT',
  'POSTĘPY I ZMIANY': 'PROGRESS AND CHANGES',
  Uruchamianie: 'Launching',
  Lokalna: 'Local',
  Przegląd: 'Overview',
  Aktualizacje: 'Updates',
  Ustawienia: 'Settings',
  'Szukaj w Steam': 'Search Steam',
  'Uruchom instalator': 'Run installer',
  'Przygotuj grę': 'Prepare game',
  'Dodaj grę': 'Add game',
  'Przygotowywanie…': 'Preparing…',
  'W toku': 'In progress',
  Gotowe: 'Done',
  Pominięto: 'Skipped',
  Błąd: 'Error',
  'Oczekuje na raport': 'Pending',
  'Przygotowanie prefixu Wine': 'Preparing Wine prefix',
  'Prefix Wine': 'Wine prefix',
  'Compatdata Proton': 'Proton compatdata',
  'Przygotowywanie prefixu Wine…': 'Preparing Wine prefix…',
  'Przygotowywanie środowiska Proton…': 'Preparing Proton environment…',
  'Przygotowywanie prefixu Wine w Firejail…': 'Preparing Wine prefix in Firejail…',
  'Przygotowywanie środowiska Proton w Firejail…': 'Preparing Proton environment in Firejail…',
  'Instalacja gry': 'Installing game',
  'Konfiguracja uruchamiania': 'Configuring launch',
  'Konfiguracja Firejail': 'Configuring Firejail',
};
const interfaceText: Partial<Record<Language, Record<string, string>>> = { en: englishText };
const errorText: Partial<Record<Language, Record<string, string>>> = { en: englishErrors };
export function tr(text: string): string {
  return interfaceText[readLanguage(localStorage.getItem('wine-library-language'))]?.[text] ?? text;
}

export function linkAccountLabel(language: Language, store: string) {
  if (language === 'en') return 'Link to ' + store;
  return store === 'Steam' ? 'Połącz ze Steam' : 'Połącz z ' + store;
}

export function libraryCount(language: Language, count: number): string {
  if (language === 'en') return `${count} ${count === 1 ? 'game' : 'games'} in your library`;
  const number = count % 100;
  const word =
    count === 1
      ? 'gra'
      : count % 10 >= 2 && count % 10 <= 4 && !(number >= 12 && number <= 14)
        ? 'gry'
        : 'gier';
  return `${count} ${word} w Twojej bibliotece`;
}

/** Translate known application errors while retaining paths and system error details. */
export function localizeError(value: unknown): string {
  let message =
    value instanceof Error
      ? value.message
      : value && typeof value === 'object' && 'message' in value && typeof value.message === 'string'
        ? value.message
        : String(value);
  const language = readLanguage(localStorage.getItem('wine-library-language'));
  const translations = errorText[language];
  if (!translations) return message;
  message = message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  const patterns: Array<[RegExp, string]> = [
    [
      /Instalator zakończył się kodem (.*?) \(sygnał (.*?)\)\./g,
      'Installer exited with code $1 (signal $2).',
    ],
    [
      /Instalator przekroczył limit (.*?) ms \(sygnał (.*?)\)\./g,
      'Installer exceeded the $1 ms limit (signal $2).',
    ],
    [/wineboot zakończył się kodem (.*?) \(sygnał (.*?)\)\./g, 'wineboot exited with code $1 (signal $2).'],
    [
      /wineboot przekroczył limit (.*?) ms \(sygnał (.*?)\)\./g,
      'wineboot exceeded the $1 ms limit (signal $2).',
    ],
    [/Wybrana wersja (Protona|Wine) nie jest dostępna\./g, 'The selected $1 version is unavailable.'],
    [/Nieprawidłowe pole (.*?)\./g, 'Invalid field $1.'],
    [
      /Zamknij działające procesy gry \((.*?)\), zanim zmienisz ReShade\./g,
      'Close the running game processes ($1) before changing ReShade.',
    ],
    [
      /Istnieje już (.*?)\. Użyj instalacji ręcznej, aby zachować obecną konfigurację\./g,
      '$1 already exists. Use manual installation to preserve the existing configuration.',
    ],
  ];
  if (language === 'en') for (const [pattern, target] of patterns) message = message.replace(pattern, target);
  for (const [source, target] of Object.entries(translations).sort((a, b) => b[0].length - a[0].length))
    message = message.split(source).join(target);
  return message;
}

export function hasEnglishText(text: string): boolean {
  return Object.hasOwn(englishText, text);
}
