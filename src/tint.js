// Finds a background color for a playlist header in its own cover.

const SIZE = 16;

/** Returns a CSS color, or null if the cover cannot be read. */
export async function coverTint(url) {
  if (!url) return null;
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous'; // a canvas can only read images shared this way
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, SIZE, SIZE);
    return tintFrom(context.getImageData(0, 0, SIZE, SIZE).data);
  } catch {
    return null;
  }
}

/** Averages the pixels, giving vivid ones more weight, and keeps the result dark enough for white text. */
export function tintFrom(pixels) {
  const sum = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const weight = 1 + Math.max(...rgb) - Math.min(...rgb);
    rgb.forEach((value, channel) => { sum[channel] += value * weight; });
    total += weight;
  }
  const average = sum.map((value) => value / total);
  const luminance = (0.2126 * average[0] + 0.7152 * average[1] + 0.0722 * average[2]) / 255;
  const scale = Math.min(1, 0.3 / Math.max(luminance, 0.01));
  return `rgb(${average.map((value) => Math.round(value * scale)).join(' ')})`;
}
