// Build the best Rubik's Cube solver — entry for
// rubiks-cube-solver-01-run-20261206.
//
// Reads every instance under the input directory (cube.txt, a 54-letter
// facelet string), solves each cube with the two-phase search in
// solver.mjs / solve.mjs (several views of each cube, exact-length
// searches under a fixed node budget), and writes solution.txt per
// instance under the output directory.
//
// Local run:
//   MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { solveCube } from './solve.mjs';
import { initTables } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes for the improvement hunt: a per-cube cap inside a
// whole-set pool, so the set's total work is bounded no matter how the
// cubes fall, and every cube keeps a guaranteed share. Fixed counts,
// never the clock, so two runs write the same bytes.
const BUDGET_PER_CUBE = 50_000_000;
const POOL = 400_000_000;

initTables();
const ids = readdirSync(I).sort();
let poolLeft = POOL;
for (let k = 0; k < ids.length; k++) {
  const id = ids[k];
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const budget = Math.max(0, Math.min(BUDGET_PER_CUBE, Math.floor(poolLeft / (ids.length - k))));
  const { moves, spent } = solveCube(cube, budget);
  poolLeft -= spent;
  if (moves === null) throw new Error(`${id}: no solution found`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
