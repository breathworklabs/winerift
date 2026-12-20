import { translate, languages, type Language } from './i18n';
export function Appearance({
  theme,
  setTheme,
  language,
  setLanguage,
}: {
  theme: 'dark' | 'light';
  setTheme: (v: 'dark' | 'light') => void;
  language: Language;
  setLanguage: (v: Language) => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  return (
    <>
      <section className="settings-panel">
        <h2>{t('appearance')}</h2>
        <label htmlFor="app-theme">{t('theme')}</label>
        <p>{t('themeHelp')}</p>
        <select
          id="app-theme"
          value={theme}
          onChange={(event) => setTheme(event.target.value as 'dark' | 'light')}
        >
          <option value="dark">{t('dark')}</option>
          <option value="light">{t('light')}</option>
        </select>
      </section>
      <section className="settings-panel">
        <h2>{t('language')}</h2>
        <label htmlFor="app-language">{t('languageHelp')}</label>
        <select
          id="app-language"
          value={language}
          onChange={(event) => {
            const next = event.target.value as Language;
            localStorage.setItem('wine-library-language', next);
            setLanguage(next);
          }}
        >
          {languages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </section>
    </>
  );
}
