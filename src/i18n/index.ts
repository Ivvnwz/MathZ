import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import ja from './ja.json';
import pt from './pt.json';

export const LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'pt', label: 'Português' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

export function normalizeLanguage(input: string | null | undefined): LanguageCode {
  if (!input) return 'es';
  const base = input.toLowerCase().split('-')[0];
  const match = LANGUAGES.find((language) => language.code === base);
  return match?.code ?? 'es';
}

void i18n.use(initReactI18next).init({
  resources: {
    es: { translation: es },
    en: { translation: en },
    ja: { translation: ja },
    fr: { translation: fr },
    de: { translation: de },
    pt: { translation: pt },
  },
  lng: 'es',
  fallbackLng: 'en',
  supportedLngs: LANGUAGES.map((language) => language.code),
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
