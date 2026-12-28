// Turns "current order -> target order" into a short list of block moves.
//
// Finding the true minimum number of block moves ("sorting by transpositions")
// is NP-hard, so this builds a few good plans and keeps the shortest one.
//
// A move { start, length, before } has the same meaning as Spotify's
// range_start, range_length and insert_before.

/** Applies one move and returns the new list. */
export function applyMove(list, { start, length, before }) {
  const block = list.slice(start, start + length);
  const rest = [...list.slice(0, start), ...list.slice(start + length)];
  const at = before > start ? before - length : before;
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/**
 * Both arguments hold the same unique values, in two different orders.
 * Applying the returned moves in sequence turns `current` into `target`.
 */
export function planMoves(current, target) {
  const rank = new Map(target.map((value, index) => [value, index]));
  if (rank.size !== target.length || current.length !== target.length
    || new Set(current).size !== current.length || !current.every((value) => rank.has(value))) {
    throw new Error('Both orders must contain exactly the same songs.');
  }
  const ranks = current.map((value) => rank.get(value));
  const plans = [greedyPlan(new Blocks(ranks)), greedyPlan(reverseRuns(new Blocks(ranks)))];
  return plans.reduce((best, plan) => (plan.length < best.length ? plan : best));
}

/**
 * The list seen as blocks of songs that are already in sequence.
 * `order` lists the blocks as 1..n, framed by the sentinels 0 and n + 1.
 */
class Blocks {
  constructor(ranks) {
    this.moves = [];
    this.total = ranks.length;
    const runs = [];
    ranks.forEach((rank, index) => {
      if (index > 0 && rank === ranks[index - 1] + 1) runs.at(-1).size += 1;
      else runs.push({ first: rank, size: 1 });
    });
    this.#number(runs);
  }

  #number(runs) {
    // Counting instead of sorting: this runs once per move.
    const label = new Int32Array(this.total);
    for (const run of runs) label[run.first] = 1;
    for (let rank = 0, next = 0; rank < label.length; rank += 1) {
      if (label[rank]) label[rank] = next += 1;
    }
    this.runs = runs;
    this.order = [0, ...runs.map((run) => label[run.first]), runs.length + 1];
    this.position = new Array(this.order.length);
    this.order.forEach((value, index) => { this.position[value] = index; });
  }

  /** Swaps the neighbouring sections [i, j) and [j, k) and records the move. */
  exchange(i, j, k) {
    const { runs } = this;
    const size = (from, to) => {
      let sum = 0;
      for (let index = from - 1; index < to - 1; index += 1) sum += runs[index].size;
      return sum;
    };
    const start = size(1, i);
    const left = size(i, j);
    const right = size(j, k);
    // Moving the left part down equals moving the right part up. Send the shorter one.
    this.moves.push(left < right
      ? { start, length: left, before: start + left + right }
      : { start: start + left, length: right, before: start });
    this.runs = [
      ...runs.slice(0, i - 1), ...runs.slice(j - 1, k - 1),
      ...runs.slice(i - 1, j - 1), ...runs.slice(k - 1),
    ];
  }

  /** Joins neighbours that are now in sequence, so they travel together. */
  merge() {
    const merged = [];
    for (const run of this.runs) {
      const last = merged.at(-1);
      if (last && last.first + last.size === run.first) last.size += run.size;
      else merged.push({ ...run });
    }
    this.#number(merged);
  }

  swap(i, j, k) {
    this.exchange(i, j, k);
    this.merge();
  }

  get sorted() {
    return this.runs.length <= 1;
  }
}

const joins = (order, i, j, k) => Number(order[j] === order[i - 1] + 1)
  + Number(order[i] === order[k - 1] + 1)
  + Number(order[k] === order[j - 1] + 1);

/** Finds a swap that puts two or three pairs of blocks together at once. */
function strongSwap({ order, position }) {
  const last = order.length - 1;
  let best = null;
  const consider = (i, j, k) => {
    if (!(i >= 1 && i < j && j < k && k <= last)) return false;
    const gain = joins(order, i, j, k);
    if (gain >= 2 && gain > (best?.gain ?? 0)) best = { gain, swap: [i, j, k] };
    return gain === 3;
  };
  for (let i = 1; i < last; i += 1) {
    const j = position[order[i - 1] + 1];
    const k = position[order[i] - 1] + 1;
    if (consider(i, j, k)) break;
    if (j > i && consider(i, j, position[order[j - 1] + 1])) break;
    if (k > i && k <= last && consider(i, position[order[k] - 1] + 1, k)) break;
  }
  return best;
}

/** Repeats the best available swap until everything is in sequence. */
function greedyPlan(blocks) {
  while (!blocks.sorted) {
    const strong = strongSwap(blocks);
    if (strong) {
      blocks.swap(...strong.swap);
    } else {
      // No pair of joins available: bring the next block right after its predecessor.
      const { order, position } = blocks;
      const i = order.findIndex((value, index) => value !== index);
      const j = position[order[i - 1] + 1];
      blocks.swap(i, j, j + 1);
    }
  }
  return blocks.moves;
}

/**
 * Reversed stretches are the everyday case here: songs added one by one, oldest
 * first, that should become newest first. Moving them one at a time takes n - 1
 * moves. This known pattern does it in about half: ceil((n + 1) / 2).
 */
function reverseRuns(blocks) {
  const MIN_LENGTH = 5; // shorter stretches gain nothing
  for (;;) {
    const { order } = blocks;
    let start = 1;
    let length = 0;
    for (let from = 1; from < order.length - 1;) {
      let to = from + 1;
      while (to < order.length - 1 && order[to] === order[to - 1] - 1) to += 1;
      if (to - from > length) [start, length] = [from, to - from];
      from = to;
    }
    if (length < MIN_LENGTH) return blocks;
    reverse(blocks, start, length);
  }
}

function reverse(blocks, start, length) {
  const at = start - 1;
  if (length % 2 === 0) {
    // The pattern needs an odd length. Joining the first two blocks makes it odd.
    blocks.swap(at + 1, at + 2, at + 3);
    return;
  }
  const middle = (length + 1) / 2;
  blocks.exchange(at + 1, at + 3, at + middle + 2);
  blocks.exchange(at + 2, at + middle + 1, at + length + 1);
  for (let step = 1; step <= middle - 2; step += 1) {
    blocks.exchange(at + step, at + middle + step - 1, at + middle + step + 1);
  }
  blocks.merge();
}
