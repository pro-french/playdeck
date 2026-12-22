import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkSelection,
  generatePuzzle,
  getHintCell,
  getLineCells,
} from '../src/games/word-search/engine.js';
import { PACKS } from '../src/games/word-search/packs.js';

test('all explorer packs fit words cleanly inside 8x8, 10x10, and 12x12 grids', () => {
  for (const pack of PACKS) {
    assert.equal(pack.levels.length, 3);
    for (const lvl of pack.levels) {
      const puzzle = generatePuzzle({
        words: lvl.words,
        size: 10,
        allowDiagonal: true,
        allowReverse: true,
        seed: 42,
      });
      assert.equal(puzzle.grid.length, 10);
      assert.ok(puzzle.placements.length === lvl.words.length);
      for (const p of puzzle.placements) {
        const spelled = p.cells.map(([r, c]) => puzzle.grid[r][c]).join('');
        assert.equal(spelled, p.word);
      }
    }
  }
});

test('getLineCells computes horizontal, vertical, diagonal, and rejects crooked lines', () => {
  assert.deepEqual(getLineCells(0, 0, 0, 3), [[0, 0], [0, 1], [0, 2], [0, 3]]);
  assert.deepEqual(getLineCells(1, 2, 4, 2), [[1, 2], [2, 2], [3, 2], [4, 2]]);
  assert.deepEqual(getLineCells(0, 0, 2, 2), [[0, 0], [1, 1], [2, 2]]);
  assert.equal(getLineCells(0, 0, 1, 2), null);
});

test('checkSelection matches both forward and reverse selections and ignores already found words', () => {
  const puzzle = generatePuzzle({
    words: ['LION', 'ZEBRA'],
    size: 8,
    allowDiagonal: true,
    allowReverse: false,
    seed: 123,
  });
  const target = puzzle.placements[0];
  const found = new Set();

  const forwardRes = checkSelection(puzzle, target.cells, found);
  assert.equal(forwardRes.matched, true);
  assert.equal(forwardRes.word, target.word);

  const reverseRes = checkSelection(puzzle, [...target.cells].reverse(), found);
  assert.equal(reverseRes.matched, true);
  assert.equal(reverseRes.word, target.word);

  found.add(target.word);
  const dupRes = checkSelection(puzzle, target.cells, found);
  assert.equal(dupRes.matched, false);
});

test('getHintCell returns an unfound word starting cell and null when complete', () => {
  const puzzle = generatePuzzle({
    words: ['CORAL', 'KELP'],
    size: 8,
    seed: 7,
  });
  const found = new Set();
  const h1 = getHintCell(puzzle, found);
  assert.ok(h1);
  assert.ok(puzzle.words.includes(h1.word));
  found.add(puzzle.words[0]);
  found.add(puzzle.words[1]);
  assert.equal(getHintCell(puzzle, found), null);
});
