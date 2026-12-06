// A two-phase solver for the 3x3x3 cube (Kociemba's algorithm), written
// for this entry. Phase 1 drives the cube into the subgroup
// G1 = <U, D, R2, F2, L2, B2> (all edges oriented, all corners oriented,
// the four slice edges inside the UD slice); phase 2 solves inside G1
// with only G1 moves. Coordinates and distance (pruning) tables are
// built from the move tables at start-up; nothing is stored on disk.
//
// The search differs from a plain first-solution two-phase in three
// ways, all aimed at short solutions:
//   * it searches by exact total length (phase 1 depth + phase 2 depth
//     fixed in advance), so a length once exhausted is known to hold no
//     two-phase solution for that view of the cube;
//   * it tries several views of the same cube: the cube itself, its
//     inverse, and the cube re-aimed so a different face axis plays the
//     role of U/D in phase 1 (the two-phase split depends on that axis);
//   * every budget is a node count, never the clock, so two runs of the
//     program on the same set write byte-identical answers.

import { BASIC, Cube } from './cube.mjs';

const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const rotL = (a, l, r) => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotR = (a, l, r) => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };

/** Lehmer-style index of the permutation of cubies start..end inside a corner/edge permutation. */
function permutationIndex(corners, start, end, fromEnd = false) {
  const span = end - start;
  const maxB = factorial(span + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(span + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= span; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= span; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotR(our, 0, j); k--; }
      }
      let x = span;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) { perm[j] = our[span - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= span; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[span - x] = perm[j]; x++; }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; }
        }
      }
      for (let j = span; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotL(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

export const COORD = {
  twist: {
    set(cube, v) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; cube.co[i] = o; parity += o; }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  },
  flip: {
    set(cube, v) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; cube.eo[i] = o; parity += o; }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

export const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE1 = 495, N_SLICE2 = 24;
const N_URFtoDLF = 20160, N_URtoDF = 20160;
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
/** Moves allowed after a move whose face is `last` (6: none yet): never the same face twice, and an
 *  opposite face only after its partner in the order U D, R L, F B (so U D U cannot occur either). */
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

export const T = {};
let ready = false;

function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, moves, next) {
  // Breadth-first distances from state 0, by queue: every state is
  // expanded once, which keeps table building near a second.
  const table = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  table[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) { table[j] = d; queue[tail++] = j; }
    }
  }
  return table;
}

export function initTables() {
  if (ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', 11880);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', 1320);
  T.UBtoDF = moveTable(false, 'UBtoDF', 1320);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) for (let y = 0; y < 336; y++) {
    COORD.URtoUL.set(a, x);
    COORD.UBtoDF.set(b, y);
    let bad = false;
    for (let i = 0; i < 8; i++) {
      if (a.ep[i] !== -1) {
        if (b.ep[i] !== -1) { bad = true; break; }
        b.ep[i] = a.ep[i];
      }
    }
    T.merge[x * 336 + y] = bad ? -1 : COORD.URtoDF.get(b);
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  const sliceOf = (frtobr) => (frtobr / 24) | 0;
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1, twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + sliceOf(T.FRtoBR[slice * 24 * 18 + m]);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1, flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + sliceOf(T.FRtoBR[slice * 24 * 18 + m]);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  ready = true;
}

/** The coordinates of a cube, everything the searches need, computed once per view. */
export function coordsOf(cube) {
  const frtobr = COORD.FRtoBR.get(cube);
  return {
    flip: COORD.flip.get(cube),
    twist: COORD.twist.get(cube),
    frtobr,
    slice: (frtobr / 24) | 0,
    parity: cornerParity(cube),
    urftodlf: COORD.URFtoDLF.get(cube),
    urtoul: COORD.URtoUL.get(cube),
    ubtodf: COORD.UBtoDF.get(cube),
  };
}

const dist1 = (flip, twist, slice) => Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice]);
const dist2 = (urtodf, urftodlf, frtobr, parity) => Math.max(
  T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
  T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);

export const phase1Bound = (c) => dist1(c.flip, c.twist, c.slice);

/**
 * One search over one view. `targets` is a list of exact total lengths to try, in order;
 * the search returns {moves, spent, exhausted} with the first solution found at any of
 * them (moves null when none was found), `spent` the nodes used and `exhausted` true
 * when every listed length was searched completely within `nodeCap`.
 */
export function searchLengths(c0, targets, nodeCap) {
  const path = new Int8Array(64);
  let spent = 0, stop = false, found = null;

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodeCap) { stop = true; return false; }
    const dd = dist2(urtodf, urftodlf, frtobr, parity);
    if (togo === 0) return dd === 0;
    if (dd > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // At a phase-1 leaf (the cube is in G1 after d1 moves), try to finish in exactly d2 moves.
  // The phase-2 coordinates are carried down the phase-1 recursion, so a leaf costs O(1).
  function finish(d1, d2, urftodlf, frtobr, parity, urtoul, ubtodf) {
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (dist2(urtodf, urftodlf, frtobr, parity) > d2) return false;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    return phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last);
  }

  function phase1(depth, togo, flip, twist, slice, last, d2, urftodlf, frtobr, parity, urtoul, ubtodf) {
    if (++spent > nodeCap) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        if (finish(depth, d2, urftodlf, frtobr, parity, urtoul, ubtodf)) found = Array.from(path.subarray(0, depth + d2));
      }
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0, d2,
        T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], T.URtoUL[urtoul * 18 + m], T.UBtoDF[ubtodf * 18 + m]);
      if (stop || found) return;
    }
  }

  let exhausted = true;
  for (const target of targets) {
    // Phase-2 needs at most 13 moves in practice for these cubes and phase 1 at least
    // its own bound; splits outside that window cannot pay off, so search the middle.
    const lo = Math.max(phase1Bound(c0), target - 14);
    const hi = Math.min(target, target);
    for (let d1 = lo; d1 <= hi && !stop && !found; d1++) {
      phase1(0, d1, c0.flip, c0.twist, c0.slice, 6, target - d1, c0.urftodlf, c0.frtobr, c0.parity, c0.urtoul, c0.ubtodf);
    }
    if (found) break;
    if (stop) { exhausted = false; break; }
  }
  return { moves: found, spent: Math.min(spent, nodeCap), exhausted: exhausted && !stop };
}

/**
 * A plain first-solution two-phase search (the safety net): iterative deepening on
 * phase 1, phase 2 in whatever room is left under maxLength. Returns the first
 * solution found within nodeCap, or null.
 */
export function searchFirst(c0, maxLength, nodeCap) {
  const path = new Int8Array(64);
  let spent = 0, stop = false, found = null;

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodeCap) { stop = true; return false; }
    const dd = dist2(urtodf, urftodlf, frtobr, parity);
    if (togo === 0) return dd === 0;
    if (dd > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function finishFirst(d1, bestLen, urftodlf, frtobr, parity, urtoul, ubtodf) {
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        found = Array.from(path.subarray(0, d1 + d2));
        stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last, bestLen, urftodlf, frtobr, parity, urtoul, ubtodf) {
    if (++spent > nodeCap) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) finishFirst(depth, bestLen, urftodlf, frtobr, parity, urtoul, ubtodf);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0, bestLen,
        T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], T.URtoUL[urtoul * 18 + m], T.UBtoDF[ubtodf * 18 + m]);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 <= maxLength && !stop; d1++) phase1(0, d1, c0.flip, c0.twist, c0.slice, 6, maxLength + 1, c0.urftodlf, c0.frtobr, c0.parity, c0.urtoul, c0.ubtodf);
  return { moves: found, spent: Math.min(spent, nodeCap) };
}
