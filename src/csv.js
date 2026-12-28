// Turns a playlist into a CSV file that spreadsheets open directly.

import { t } from './i18n.js';

const duration = (ms) => (ms === null ? '' : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`);

function cell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // a spreadsheet would run it as a formula
  return /["\n\r;,]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Spreadsheets expect semicolons where the comma is the decimal mark, as in Brazil. */
export const separatorFor = (locale) => ((1.5).toLocaleString(locale).includes(',') ? ';' : ',');

export function toCsv(songs, separator = ',') {
  const header = [t('Position'), t('Title'), t('Artist'), t('Album'), t('Release date'), t('Duration'), t('Date added'), t('Spotify URI')];
  const rows = songs.map((song, place) => [
    place + 1, song.title, song.artist, song.album, song.released, duration(song.duration), song.addedAt, song.uri,
  ]);
  return `\ufeff${[header, ...rows].map((row) => row.map(cell).join(separator)).join('\r\n')}\r\n`;
}

/** A file name that Windows, macOS and Linux all accept. */
export const fileName = (name) => `${name.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'playlist'}.csv`;
