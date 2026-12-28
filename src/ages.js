// Colors songs by when they were added: dim for the oldest, bright for the newest.

const RAMP = [[92, 83, 160], [232, 115, 138], [255, 200, 87]];

/** Returns one CSS color per song. Songs added at the same time share a color. */
export function ageColors(songs) {
  const dates = [...new Set(songs.map((song) => song.addedAt ?? ''))].sort();
  const place = new Map(dates.map((date, index) => [date, dates.length > 1 ? index / (dates.length - 1) : 1]));
  return songs.map((song) => {
    const scaled = place.get(song.addedAt ?? '') * (RAMP.length - 1);
    const from = Math.min(Math.floor(scaled), RAMP.length - 2);
    const mix = RAMP[from].map((value, channel) => Math.round(value + (RAMP[from + 1][channel] - value) * (scaled - from)));
    return `rgb(${mix.join(' ')})`;
  });
}

/** Draws the whole playlist as a strip, first song on the left. */
export function drawStrip(canvas, colors) {
  const width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
  const height = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, height);
  const step = width / colors.length;
  const gap = step > 6 ? Math.round(devicePixelRatio) : 0;
  colors.forEach((color, index) => {
    const left = Math.floor(index * step);
    context.fillStyle = color;
    context.fillRect(left, 0, Math.max(1, Math.floor((index + 1) * step) - left - gap), height);
  });
}
