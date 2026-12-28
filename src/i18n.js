// Interface texts. The English text is the key, so the code stays readable.

import { pt } from './pt.js';

const LANGUAGE = 'playlist-organizer:language';
const storage = globalThis.localStorage;

export let language = storage?.getItem(LANGUAGE) === 'pt' ? 'pt' : 'en';

export function setLanguage(next) {
  language = next;
  storage?.setItem(LANGUAGE, next);
}

export const locale = () => (language === 'pt' ? 'pt-BR' : 'en');
export const number = (value) => value.toLocaleString(locale());

/** Translates a text and fills its {placeholders}. */
export function t(text, values = {}) {
  const template = (language === 'pt' && pt[text]) || text;
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in values ? values[name] : match));
}

/** Picks the singular or plural text. {n} is the formatted number. */
export function tn(count, one, many, values = {}) {
  return t(count === 1 ? one : many, { n: number(count), ...values });
}
