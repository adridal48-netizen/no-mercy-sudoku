# No Mercy Sudoku

Sudoku without an easy mode, made for the iPhone browser.

**Play: https://adridal48-netizen.github.io/no-mercy-sudoku/**

| Stage | What it takes | Help |
| --- | --- | --- |
| Hard | locked candidates, pairs, triples, quads | 3 hints, mistakes are shown |
| Extreme | fish, XY/XYZ-wings, colouring | 1 hint, mistakes are shown |
| Hardcore | all of the above get stuck | none, and mistakes aren't shown |

Every grid has exactly one solution. The game saves by itself, and after a win you can send a friend the same grid with your time.

On the iPhone: Share, then "Add to Home Screen" for full screen and offline play.

No build step: open `index.html`. New puzzles: `node tools/generate.mjs 60`, check them with `node tools/generate.mjs --verify`.
