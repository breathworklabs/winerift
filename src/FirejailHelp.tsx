import { tr } from './i18n';

export function FirejailHelp() {
  const explanation = tr(
    'Firejail uruchamia grę w odizolowanym środowisku. Może ograniczyć dostęp do plików i sieci; dostępne ograniczenia zależą od ustawień gry.'
  );
  return (
    <span className="firejail-help">
      <button
        type="button"
        className="firejail-help-trigger"
        aria-label={tr('Co to jest Firejail?')}
        aria-describedby="firejail-help-text"
      >
        ?
      </button>
      <span className="firejail-help-bubble" role="tooltip" id="firejail-help-text">
        {explanation}
      </span>
    </span>
  );
}
