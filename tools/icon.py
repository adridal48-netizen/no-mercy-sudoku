"""Draws icon-180.png and icon-512.png."""
import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
COLORS = {0: "#4fd8c4", 4: "#ffb347", 8: "#ff5f8a"}
TILES = "".join(f'<i style="background:{COLORS.get(i, "#2b2b3d")}"></i>' for i in range(9))
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    for s in (180, 512):
        pg = b.new_page(viewport={"width": s, "height": s})
        pg.set_content(f'<style>body{{margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 50% 0,#29203a,#0a0a10 75%)}}div{{width:62vw;height:62vw;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);gap:4.5vw}}i{{border-radius:4vw}}</style><div>{TILES}</div>')
        pg.screenshot(path=ROOT / f"icon-{s}.png")
    b.close()
