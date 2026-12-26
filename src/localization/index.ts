import type {Language} from '../core/types';
import {EN} from './en';
import {TR} from './tr';

const DICTS: Record<Language, Record<string, string>> = {
  en: EN,
  tr: TR,
};

export function t(lang: Language, key: string, fallback?: string): string {
  return DICTS[lang]?.[key] ?? EN[key] ?? fallback ?? key;
}
