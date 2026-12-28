import test from 'node:test';
import assert from 'node:assert/strict';
import { tintFrom } from '../src/tint.js';

const parse = (color) => color.match(/\d+/g).map(Number);

test('a bright cover gives a tint dark enough for white text', () => {
  const [r, g, b] = parse(tintFrom([255, 255, 255, 255, 255, 250, 200, 255]));
  assert.ok((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 <= 0.31);
});

test('a vivid color wins over grey, and black stays black', () => {
  const [r, g, b] = parse(tintFrom([200, 20, 20, 255, 90, 90, 90, 255]));
  assert.ok(r > g * 2 && r > b * 2);
  assert.deepEqual(parse(tintFrom([0, 0, 0, 255])), [0, 0, 0]);
});
