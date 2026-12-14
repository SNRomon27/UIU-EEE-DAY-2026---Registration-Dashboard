#!/usr/bin/env python3
"""Build a single, self-contained HTML file of the Batch Ambassador card maker.

Inlines the stylesheet, script, fonts and artwork as data URIs, so the output works
offline by double-clicking it (no web server, no internet). Run from the repo root:

    python3 ambassador/build-standalone.py
"""
import base64
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "ambassador"
OUT = SRC / "EEE-Day-2026-Ambassador-Card-Maker.html"
MIME = {".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


def data_uri(rel_from_ambassador: str) -> str:
    path = (SRC / rel_from_ambassador).resolve()
    return f"data:{MIME[path.suffix]};base64," + base64.b64encode(path.read_bytes()).decode()


def inline_urls(text: str) -> str:
    # url("../assets/...") in CSS and "../assets/..." string literals in JS
    return re.sub(r'(["(])(\.\./assets/[^"\')]+)(["\')])', lambda m: m[1] + data_uri(m[2]) + m[3], text)


html = (SRC / "index.html").read_text(encoding="utf-8")
css = inline_urls((SRC / "ambassador.css").read_text(encoding="utf-8"))
js = inline_urls((SRC / "ambassador.js").read_text(encoding="utf-8"))
assert "</script" not in js and "</style" not in css

csp = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
       "img-src blob: data:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'")
html = re.sub(r'<meta http-equiv="Content-Security-Policy" content="[^"]*">',
              f'<meta http-equiv="Content-Security-Policy" content="{csp}">', html)
html = re.sub(r'\s*<link rel="preload"[^>]*>', "", html)
html = re.sub(r'\s*<a class="top__back"[^>]*>.*?</a>', "", html)
html = html.replace('<link rel="stylesheet" href="ambassador.css">', f"<style>\n{css}\n</style>")
html = html.replace('<script src="ambassador.js"></script>', f"<script>\n{js}\n</script>")
assert "../assets" not in html and 'src="ambassador.js"' not in html

OUT.write_text(html, encoding="utf-8")
print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)")
