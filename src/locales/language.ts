import { default as i18next } from 'i18next';

export type AppLanguage = 'ja' | 'en';

export const getAppLanguage = (): AppLanguage => (
    (i18next.language || '').toLowerCase().startsWith('ja') ? 'ja' : 'en'
);
