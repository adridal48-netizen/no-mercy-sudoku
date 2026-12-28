"""Plays the game in Chrome at iPhone 16 Pro size. Usage: python tools/test.py [url] [screenshot folder]"""
import sys, pathlib, tempfile
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "index.html").as_uri()
SHOTS = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp())
SHOTS.mkdir(parents=True, exist_ok=True)

def ok(cond, what):
    print("ok  " if cond else "FAIL", what)
    if not cond: sys.exit(1)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    # 402x874 is the whole screen; Safari's bars leave roughly 402x680
    c = b.new_context(viewport={"width": 402, "height": 680}, device_scale_factor=3, is_mobile=True, has_touch=True)
    pg = c.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(URL); pg.screenshot(path=SHOTS / "home.png")
    cell = lambda i: pg.locator("#board > button").nth(i).tap()
    num = lambda d: pg.locator("#pad > button").nth(d - 1).tap()
    stage = lambda s: pg.locator(f"#stages [data-stage={s}]").tap()

    ok(pg.evaluate("""() => ['hard','extreme','hardcore'].every(s => { for (let k = 1; k < 400; k++) {
        const {given, sol} = build(s, k * 7919); if (sol.length !== 81 || given.filter(Boolean).length < 17) return false;
        for (const f of [row, col, box]) for (let u = 0; u < 9; u++) if (new Set(sol.filter((_, i) => f(i) === u)).size !== 9) return false;
      } return true; })"""), "1200 shuffled grids are valid")

    stage("hard")
    ok(pg.evaluate("""() => { const r = $('pad').getBoundingClientRect(), b = $('board').getBoundingClientRect(); return r.bottom <= innerHeight && b.width > 360 && document.documentElement.scrollWidth <= innerWidth; }"""), "board and keys fit the screen")
    e = pg.evaluate("G.given.flatMap((g, i) => g ? [] : [i])"); sol = pg.evaluate("G.sol")
    cell(e[0]); pg.locator("#notes").tap(); num(1); num(5); num(9)
    ok(pg.evaluate(f"G.notes[{e[0]}]") == 0b1000100010, "notes")
    pg.locator("#undo").tap(); ok(pg.evaluate(f"G.notes[{e[0]}]") == 0b100010, "undo")
    pg.locator("#notes").tap(); num(sol[e[0]] % 9 + 1)
    ok(pg.locator(".c.wrong").count() == 1, "a wrong number is shown")
    pg.screenshot(path=SHOTS / "hard.png")
    pg.locator("#erase").tap(); num(sol[e[0]]); ok(pg.evaluate(f"G.vals[{e[0]}]") == sol[e[0]], "erase and right number")
    cell(e[1]); pg.locator("#hint").tap(); ok(pg.evaluate("G.hints") == 2, "hint")
    pg.reload(); pg.locator(".resume").tap()
    ok(pg.evaluate(f"G.vals[{e[1]}] === G.sol[{e[1]}] && G.hints === 2"), "goes on after a reload")
    cell(e[2])
    for k in range(8): num((sol[e[2]] + k) % 9 + 1)
    num(sol[e[2]])
    ok(pg.evaluate(f"!G.over && G.vals[{e[2]}] === G.sol[{e[2]}]") and pg.locator("#modal").is_hidden(), "eight mistakes and still playing")
    pg.locator("#back").tap(); ok("lives" not in pg.locator("#stages").inner_text(), "no lives on the start screen")

    stage("hardcore"); pg.get_by_text("Start new").tap()
    e = pg.evaluate("G.given.flatMap((g, i) => g ? [] : [i])"); sol = pg.evaluate("G.sol")
    for i in e[:12]: cell(i); num(sol[i])
    pg.locator("#notes").tap()
    for i in e[12:26]:
        cell(i)
        for d in {sol[i], i % 9 + 1, i % 7 + 1}: num(d)
    pg.locator("#notes").tap(); cell(e[3]); pg.screenshot(path=SHOTS / "hardcore.png")
    pg.locator("#pause").tap(); pg.get_by_text("Paused").wait_for(); pg.get_by_text("Continue", exact=True).tap()
    for i in e[12:-1]: cell(i); num(sol[i])
    cell(e[-1]); num(sol[e[-1]] % 9 + 1)
    ok(pg.locator(".c.wrong").count() == 0, "hardcore doesn't show mistakes")
    pg.get_by_text("Keep looking").tap(); num(sol[e[-1]])
    pg.get_by_text("New best time").wait_for(); pg.wait_for_timeout(300); pg.screenshot(path=SHOTS / "win.png"); ok(True, "win")
    pg.get_by_text("Back to stages").tap()
    ok("1 solved" in pg.locator("#stages [data-stage=hardcore]").inner_text(), "best time is kept")

    p2 = c.new_page(); p2.goto(URL.split("#")[0] + "#extreme-4242-754")
    p2.screenshot(path=SHOTS / "challenge.png"); p2.get_by_text("Accept").tap()
    ok(p2.evaluate("G.stage === 'extreme' && G.seed === 4242"), "challenge link opens the same grid")
    for w, h in ((402, 874), (375, 553), (1280, 800)):
        p2.set_viewport_size({"width": w, "height": h})
        ok(p2.evaluate("$('pad').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth"), f"fits {w}x{h}")
    ok(not errs, f"no errors {errs}")
    b.close()
print("screenshots:", SHOTS)
