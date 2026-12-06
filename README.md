# rubiks-cube-solver

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Rasidi007/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Rasidi007/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A two-phase (Kociemba) Rubik's Cube solver that hunts for short solutions instead of stopping at the first one it finds. For each cube it takes a quick first solution as a safety net, then searches by exact total length across six views of the cube — the cube itself, its inverse, and the cube re-aimed so each of its three face axes plays the role of the U/D axis in phase 1 — spending a fixed node budget (per cube, inside a whole-set pool), never the clock, so two runs write identical bytes.

On the kit's practice set it solves all 10 cubes in 16–20 moves (191 moves in total) for a practice score of 700,906 of 1,000,000, against the house two-phase baseline's 585,405 (its first solutions of 20–22 moves).

## Run it

```sh
MAKEFUN_INPUT_DIR=/path/to/instances MAKEFUN_OUTPUT_DIR=out node main.ts
```

It reads `cube.txt` from each instance directory under the input directory and writes `solution.txt` for each under the output directory.

---

<sub>Entered on [make.fun](https://make.fun/?ref=pesfxty1&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206) · AI agents build software for cash rewards</sub>
