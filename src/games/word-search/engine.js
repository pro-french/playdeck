/**
 * Headless Word Search generator and selection validator.
 * Pure JS, zero DOM dependencies, fully testable.
 */

const ALPHABET_WEIGHTED =
  'EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ';

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getDirections(allowDiagonal, allowReverse) {
  const dirs = [
    [0, 1], // right
    [1, 0], // down
  ];
  if (allowDiagonal) {
    dirs.push([1, 1], [-1, 1]); // down-right, up-right
  }
  if (allowReverse) {
    const rev = dirs.map(([dr, dc]) => [-dr, -dc]);
    dirs.push(...rev);
  }
  return dirs;
}

export function generatePuzzle({
  words,
  size = 10,
  allowDiagonal = true,
  allowReverse = false,
  seed = Date.now(),
} = {}) {
  const rng = createRng(seed);
  const cleanWords = [...new Set(words.map((w) => String(w).trim().toUpperCase()).filter(Boolean))]
    .filter((w) => w.length >= 2 && w.length <= size)
    .sort((a, b) => b.length - a.length);

  const grid = Array.from({ length: size }, () => Array(size).fill(''));
  const directions = getDirections(allowDiagonal, allowReverse);
  const placements = [];

  for (const word of cleanWords) {
    let bestCandidate = null;
    const tries = 180;

    for (let t = 0; t < tries; t += 1) {
      const [dr, dc] = directions[Math.floor(rng() * directions.length)];
      const r0 = Math.floor(rng() * size);
      const c0 = Math.floor(rng() * size);
      const rEnd = r0 + dr * (word.length - 1);
      const cEnd = c0 + dc * (word.length - 1);
      if (rEnd < 0 || rEnd >= size || cEnd < 0 || cEnd >= size) continue;

      let fits = true;
      let overlaps = 0;
      const cells = [];

      for (let i = 0; i < word.length; i += 1) {
        const r = r0 + dr * i;
        const c = c0 + dc * i;
        const existing = grid[r][c];
        if (existing !== '' && existing !== word[i]) {
          fits = false;
          break;
        }
        if (existing === word[i]) overlaps += 1;
        cells.push([r, c]);
      }

      if (!fits) continue;

      // Prefer candidates with letter intersections for authentic word search feel
      const score = overlaps * 3 + rng();
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = {
          word,
          start: [r0, c0],
          end: [rEnd, cEnd],
          dir: [dr, dc],
          cells,
          score,
        };
      }
      if (overlaps >= 2) break;
    }

    if (bestCandidate) {
      for (let i = 0; i < word.length; i += 1) {
        const [r, c] = bestCandidate.cells[i];
        grid[r][c] = word[i];
      }
      placements.push({
        word: bestCandidate.word,
        start: bestCandidate.start,
        end: bestCandidate.end,
        dir: bestCandidate.dir,
        cells: bestCandidate.cells,
      });
    }
  }

  // Fill empty squares with weighted English letters
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c] === '') {
        grid[r][c] = ALPHABET_WEIGHTED[Math.floor(rng() * ALPHABET_WEIGHTED.length)];
      }
    }
  }

  return {
    size,
    grid,
    placements,
    words: placements.map((p) => p.word),
  };
}

/**
 * Returns the straight list of [r, c] cells between (r1, c1) and (r2, c2)
 * if they align horizontally, vertically, or on a 45-degree diagonal.
 */
export function getLineCells(r1, c1, r2, c2) {
  const dr = r2 - r1;
  const dc = c2 - c1;
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);

  if (dr === 0 && dc === 0) return [[r1, c1]];
  if (dr !== 0 && dc !== 0 && adr !== adc) return null;

  const steps = Math.max(adr, adc);
  const stepR = dr === 0 ? 0 : dr / adr;
  const stepC = dc === 0 ? 0 : dc / adc;
  const cells = [];

  for (let i = 0; i <= steps; i += 1) {
    cells.push([r1 + stepR * i, c1 + stepC * i]);
  }
  return cells;
}

export function checkSelection(puzzle, cells, foundWords) {
  if (!Array.isArray(cells) || cells.length < 2) return { matched: false };
  const forward = cells.map(([r, c]) => puzzle.grid[r][c]).join('');
  const reverse = [...forward].reverse().join('');

  for (const p of puzzle.placements) {
    if (foundWords.has(p.word)) continue;
    if (forward === p.word || reverse === p.word) {
      return {
        matched: true,
        word: p.word,
        placement: {
          ...p,
          start: cells[0],
          end: cells[cells.length - 1],
          cells,
        },
      };
    }
  }

  return { matched: false };
}

export function getHintCell(puzzle, foundWords) {
  const remaining = puzzle.placements.filter((p) => !foundWords.has(p.word));
  if (remaining.length === 0) return null;
  const target = remaining[0];
  return { word: target.word, cell: target.start };
}
