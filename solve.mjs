// Solving one cube: try several views of it (the cube, its inverse, and
// the cube re-aimed onto another face axis), take a quick first solution
// as a safety net, then hunt for shorter ones by exact total length,
// spending a fixed node budget per cube. Node counts only — never the
// clock — so the result is deterministic.

import { Cube, invertSeq, rotateFacelets, rotationFromMatrix } from './cube.mjs';
import { coordsOf, initTables, phase1Bound, searchFirst, searchLengths } from './solver.mjs';

const ROTATIONS = [
  rotationFromMatrix([[1, 0, 0], [0, 1, 0], [0, 0, 1]]),   // U/D axis stays U/D
  rotationFromMatrix([[1, 0, 0], [0, 0, -1], [0, 1, 0]]),  // old F/B axis becomes U/D
  rotationFromMatrix([[0, -1, 0], [1, 0, 0], [0, 0, 1]]),  // old R/L axis becomes U/D
];

function viewsOf(cube) {
  const facelets = cube.toFacelets();
  const views = [];
  for (const rot of ROTATIONS) {
    // Rotate the whole cube in space, then rename the colours so the centres
    // sit on their home faces again: that is the conjugation R C R^-1, a
    // genuine cube whose solutions map back move by move. A move written for
    // face f of the turned cube turns, on the original, the layer whose
    // centre colour is the one the rotation left sitting on face f.
    const turnedStr = rotateFacelets(facelets, rot);
    const rename = {};
    const backFace = new Array(6);
    for (let g = 0; g < 6; g++) {
      rename[turnedStr[9 * g + 4]] = 'URFDLB'[g];
      backFace[g] = 'URFDLB'.indexOf(turnedStr[9 * g + 4]);
    }
    const std = turnedStr.split('').map((ch) => rename[ch]).join('');
    const remap = (seq) => seq.map((m) => backFace[(m / 3) | 0] * 3 + (m % 3));
    const turned = Cube.fromFacelets(std);
    views.push({ coords: coordsOf(turned), back: remap });
    views.push({ coords: coordsOf(turned.inverse()), back: (seq) => remap(invertSeq(seq)) });
  }
  return views;
}

/** Solve one cube. budget: total search nodes for the improvement hunt. */
export function solveCube(cube, budget) {
  initTables();
  if (cube.isSolved()) return { moves: [], spent: 0 };
  const views = viewsOf(cube);
  let lower = 0;
  for (const v of views) lower = Math.max(lower, phase1Bound(v.coords));

  // Safety net: a first solution on the plain view, at most 22 moves.
  let best = null;
  let spentTotal = 0;
  const first = searchFirst(views[0].coords, 22, 4_000_000);
  spentTotal += first.spent;
  if (first.moves) best = first.moves;
  if (!best) {
    // Extremely defensive: try the other views for any solution at all.
    for (let i = 1; i < views.length && !best; i++) {
      const r = searchFirst(views[i].coords, 22, 4_000_000);
      spentTotal += r.spent;
      if (r.moves) best = views[i].back(r.moves);
    }
  }
  if (!best) return null;

  let spent = 0;
  // Hunt downward from just under the incumbent. A length that no view
  // can reach may still hide a shorter one below it (two-phase lengths
  // are not monotone across views), so keep going while budget lasts.
  for (let target = best.length - 1; target >= lower && spent < budget; target--) {
    for (let vi = 0; vi < views.length && spent < budget; vi++) {
      const cap = Math.min(5_000_000, budget - spent);
      if (cap <= 0) break;
      const r = searchLengths(views[vi].coords, [target], cap);
      spent += r.spent;
      spentTotal += r.spent;
      if (r.moves) {
        best = views[vi].back(r.moves);
        break; // move on to target - 1 (the loop's new best length - 1)
      }
    }
  }
  return { moves: best, spent: spentTotal };
}
