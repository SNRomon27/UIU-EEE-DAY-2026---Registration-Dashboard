/* UIU EEE Day 2026 — Batch Ambassador card maker.
 * Draws a 1080 × 1350 (portrait) or 1080 × 1080 (square) social-media card on a <canvas>
 * and downloads it as PNG.
 * Runs entirely in the browser: the uploaded photo is never sent anywhere. */
(() => {
  "use strict";

  // The design is laid out in a 1080 × 1350 "content" space. For the square format that space is
  // scaled to fit the height and widened by E on each side, so the background, circuits, waves and
  // bars still reach the edges of the canvas.
  const W = 1080;
  const H = 1350;
  const FORMATS = {
    portrait: { w: 1080, h: 1350 },
    square: { w: 1080, h: 1080 },
  };
  let scale = 1;
  let E = 0;
  const DISPLAY = '"Saira Condensed", "Arial Narrow", sans-serif';
  const BODY = '"Space Grotesk", system-ui, sans-serif';
  const C = {
    deep: "#00141d",
    petrol: "#002e3d",
    teal: "#5ca198",
    tealHi: "#8fd8cf",
    orange: "#f96a29",
    red: "#e81a1e",
    gold: "#fcc23a",
    white: "#ffffff",
    ink: "#062a36",
  };

  // Photo frame (canvas pixels)
  const FRAME = { x: 320, y: 500, w: 440, h: 440, cut: 38, border: 9 };

  const $ = (id) => document.getElementById(id);
  const canvas = $("card");
  const ctx = canvas.getContext("2d");
  const inputs = {
    name: $("name"),
    batch: $("batch"),
    code: $("code"),
    zoom: $("zoom"),
    photo: $("photo"),
    get format() {
      return document.querySelector('input[name="format"]:checked') || { value: "portrait" };
    },
  };

  const state = { photo: null, zoom: 1, ox: 0, oy: 0 };
  const art = {};

  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + src));
      img.src = src;
    });

  /* ---------- drawing helpers ---------- */

  function chamferPath(x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  // Parallelogram-ended plate (slanted sides), like a sports name bar.
  function slantPath(x, y, w, h, s) {
    ctx.beginPath();
    ctx.moveTo(x + s, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - s, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  }

  // Draws text with manual letter spacing, centred on cx (canvas letterSpacing is not everywhere yet).
  function spacedText(text, cx, y, spacing, mode = "fill") {
    const chars = [...text];
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    let x = cx - total / 2;
    const align = ctx.textAlign;
    ctx.textAlign = "left";
    chars.forEach((ch, i) => {
      if (mode === "stroke" || mode === "both") ctx.strokeText(ch, x, y);
      if (mode === "fill" || mode === "both") ctx.fillText(ch, x, y);
      x += widths[i] + spacing;
    });
    ctx.textAlign = align;
    return total;
  }

  function spacedWidth(text, spacing) {
    const chars = [...text];
    return chars.reduce((a, ch) => a + ctx.measureText(ch).width, 0) + spacing * (chars.length - 1);
  }

  // Largest font size (<= max) at which text fits maxWidth.
  function fitFont(text, weight, family, max, min, maxWidth, spacing = 0) {
    let size = max;
    for (; size > min; size -= 1) {
      ctx.font = `${weight} ${size}px ${family}`;
      if (spacedWidth(text, spacing * size) <= maxWidth) break;
    }
    ctx.font = `${weight} ${size}px ${family}`;
    return size;
  }

  function drawCover(img, x, y, w, h, zoom = 1, ox = 0, oy = 0) {
    const scale = Math.max(w / img.width, h / img.height) * zoom;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2 + ox, y + (h - dh) / 2 + oy, dw, dh);
  }

  /* ---------- layers ---------- */

  function drawBackground() {
    ctx.fillStyle = C.deep;
    ctx.fillRect(-E, 0, W + 2 * E, H);
    drawCover(art.bg, -E, 0, W + 2 * E, H);

    // darken + teal glow behind the portrait
    ctx.fillStyle = "rgba(0, 18, 26, 0.35)";
    ctx.fillRect(-E, 0, W + 2 * E, H);
    const glow = ctx.createRadialGradient(540, 760, 40, 540, 760, 640);
    glow.addColorStop(0, "rgba(28, 140, 150, 0.42)");
    glow.addColorStop(1, "rgba(28, 140, 150, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-E, 0, W + 2 * E, H);
    const fade = ctx.createLinearGradient(0, 1000, 0, H);
    fade.addColorStop(0, "rgba(0, 20, 29, 0)");
    fade.addColorStop(1, "rgba(0, 12, 18, 0.9)");
    ctx.fillStyle = fade;
    ctx.fillRect(-E, 1000, W + 2 * E, H - 1000);
  }

  // Thin PCB-style traces on both sides.
  function drawCircuits() {
    const traces = [
      [[0, 420], [70, 420], [110, 460], [110, 620], [150, 660]],
      [[0, 470], [45, 470], [75, 500], [75, 760], [40, 795], [40, 900]],
      [[0, 560], [20, 560], [40, 580], [40, 700]],
      [[150, 1000], [190, 960], [250, 960]],
      [[0, 1050], [120, 1050], [160, 1010], [240, 1010]],
    ];
    ctx.save();
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    for (const side of [1, -1]) {
      for (const t of traces) {
        const pts = t.map(([x, y]) => [side === 1 ? x - E : W + E - x, y]);
        ctx.strokeStyle = "rgba(143, 216, 207, 0.28)";
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        const [ex, ey] = pts[pts.length - 1];
        ctx.fillStyle = C.deep;
        ctx.strokeStyle = "rgba(143, 216, 207, 0.55)";
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Glowing orange "signal" waves passing behind the portrait.
  function drawWaves() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const waves = [
      { a: 46, f: 1.6, p: 0.0, y: 760, w: 2.4, al: 0.75 },
      { a: 64, f: 1.2, p: 1.3, y: 770, w: 1.6, al: 0.5 },
      { a: 30, f: 2.1, p: 2.4, y: 750, w: 1.4, al: 0.45 },
      { a: 80, f: 0.9, p: 3.6, y: 780, w: 1.2, al: 0.35 },
      { a: 22, f: 2.8, p: 4.4, y: 765, w: 1, al: 0.35 },
    ];
    for (const wv of waves) {
      const grad = ctx.createLinearGradient(-E, 0, W + E, 0);
      grad.addColorStop(0, `rgba(249, 106, 41, 0)`);
      grad.addColorStop(0.18, `rgba(255, 140, 50, ${wv.al})`);
      grad.addColorStop(0.5, `rgba(255, 170, 70, ${wv.al})`);
      grad.addColorStop(0.82, `rgba(255, 140, 50, ${wv.al})`);
      grad.addColorStop(1, `rgba(249, 106, 41, 0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = wv.w;
      ctx.shadowColor = "rgba(255, 120, 40, 0.9)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      for (let x = -E; x <= W + E; x += 6) {
        const t = (x + E) / (W + 2 * E);
        const env = Math.sin(Math.PI * t); // taller in the middle
        const y = wv.y + Math.sin(t * Math.PI * 2 * wv.f * 2 + wv.p) * wv.a * (0.35 + env);
        x > -E ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStripes(x, y, n, w, h, gap, skew, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const sx = x + i * (w + gap);
      ctx.beginPath();
      ctx.moveTo(sx + skew, y);
      ctx.lineTo(sx + skew + w, y);
      ctx.lineTo(sx + w, y + h);
      ctx.lineTo(sx, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHeader() {
    // university band
    const band = ctx.createLinearGradient(-E, 0, W + E, 0);
    band.addColorStop(0, "rgba(7, 90, 82, 0)");
    band.addColorStop(0.2, "rgba(7, 90, 82, 0.9)");
    band.addColorStop(0.8, "rgba(7, 90, 82, 0.9)");
    band.addColorStop(1, "rgba(7, 90, 82, 0)");
    ctx.fillStyle = band;
    ctx.fillRect(-E, 34, W + 2 * E, 44);
    ctx.fillStyle = "rgba(143, 216, 207, 0.5)";
    ctx.fillRect(140 - E, 34, W - 280 + 2 * E, 1.5);
    ctx.fillRect(140 - E, 76.5, W - 280 + 2 * E, 1.5);
    ctx.fillStyle = C.white;
    ctx.font = `700 27px ${DISPLAY}`;
    ctx.textBaseline = "middle";
    spacedText("UNITED INTERNATIONAL UNIVERSITY", W / 2, 57, 7);
    ctx.textBaseline = "alphabetic";

    // corner slashes
    drawStripes(40 - E, 44, 4, 10, 24, 8, 10, C.orange);
    drawStripes(W - 40 - 4 * 18 + 8 + E, 44, 4, 10, 24, 8, 10, C.orange);

    // event logo
    const lw = 548;
    const lh = (art.logo.height / art.logo.width) * lw;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(art.logo, (W - lw) / 2, 94, lw, lh);
    ctx.restore();
  }

  function drawTitle() {
    const skew = -0.22;
    // "BATCH" — white, with orange rules either side
    ctx.save();
    ctx.translate(W / 2, 374);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.font = `800 64px ${DISPLAY}`;
    ctx.lineJoin = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = C.deep;
    ctx.fillStyle = C.white;
    const bw = spacedText("BATCH", 0, 0, 10, "both");
    ctx.fillStyle = C.orange;
    ctx.fillRect(-bw / 2 - 150, -26, 120, 6);
    ctx.fillRect(bw / 2 + 30, -26, 120, 6);
    ctx.fillStyle = C.gold;
    ctx.fillRect(-bw / 2 - 110, -14, 80, 4);
    ctx.fillRect(bw / 2 + 30, -14, 80, 4);
    ctx.restore();

    // "AMBASSADOR" — gold→orange→red gradient, dark outline, white edge
    ctx.save();
    ctx.translate(W / 2, 470);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.font = `800 124px ${DISPLAY}`;
    ctx.lineJoin = "round";
    const grad = ctx.createLinearGradient(0, -100, 0, 0);
    grad.addColorStop(0, "#ffe07a");
    grad.addColorStop(0.45, "#ffa630");
    grad.addColorStop(1, "#ee4a16");
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.lineWidth = 16;
    ctx.strokeStyle = C.deep;
    spacedText("AMBASSADOR", 0, 0, 3, "stroke");
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.white;
    spacedText("AMBASSADOR", 0, 0, 3, "stroke");
    ctx.fillStyle = grad;
    spacedText("AMBASSADOR", 0, 0, 3, "fill");
    ctx.restore();
  }

  function drawPhotoFrame() {
    const { x, y, w, h, cut, border } = FRAME;

    // HUD corner brackets
    ctx.save();
    ctx.strokeStyle = C.tealHi;
    ctx.lineWidth = 4;
    const o = 22;
    const L = 46;
    const corners = [
      [x - o, y - o + L, x - o, y - o, x - o + L, y - o],
      [x + w + o - L, y - o, x + w + o, y - o, x + w + o, y - o + L],
      [x - o, y + h + o - L, x - o, y + h + o, x - o + L, y + h + o],
    ];
    for (const [a, b, c, d, e, f] of corners) {
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.lineTo(e, f);
      ctx.stroke();
    }
    ctx.restore();

    // glowing gradient border
    ctx.save();
    ctx.shadowColor = "rgba(255, 110, 40, 0.85)";
    ctx.shadowBlur = 46;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, C.gold);
    g.addColorStop(0.5, C.orange);
    g.addColorStop(1, C.red);
    ctx.fillStyle = g;
    chamferPath(x, y, w, h, cut);
    ctx.fill();
    ctx.restore();

    // photo (or placeholder)
    const ix = x + border;
    const iy = y + border;
    const iw = w - border * 2;
    const ih = h - border * 2;
    ctx.save();
    chamferPath(ix, iy, iw, ih, cut - border * 0.6);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    bg.addColorStop(0, "#0d4a5a");
    bg.addColorStop(1, "#04212c");
    ctx.fillStyle = bg;
    ctx.fillRect(ix, iy, iw, ih);
    if (state.photo) {
      drawCover(state.photo, ix, iy, iw, ih, state.zoom, state.ox, state.oy);
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.arc(ix + iw / 2, iy + 130, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ix + iw / 2, iy + ih + 70, 165, 190, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
      ctx.font = `700 30px ${DISPLAY}`;
      ctx.textAlign = "center";
      spacedText("UPLOAD YOUR PHOTO", ix + iw / 2, iy + 255, 4);
    }
    // subtle bottom shade so the name bar sits well
    const shade = ctx.createLinearGradient(0, iy + ih - 120, 0, iy + ih);
    shade.addColorStop(0, "rgba(0, 20, 29, 0)");
    shade.addColorStop(1, "rgba(0, 20, 29, 0.55)");
    ctx.fillStyle = shade;
    ctx.fillRect(ix, iy + ih - 120, iw, 120);
    ctx.restore();
  }

  function drawName(name, batch) {
    const text = (name || "Your Name").trim().toUpperCase();
    const y = FRAME.y + FRAME.h - 40;
    const h = 88;
    const slant = 26;

    const size = fitFont(text, 800, DISPLAY, 66, 30, 860, 0.03);
    const tw = spacedWidth(text, size * 0.03);
    const w = Math.min(Math.max(tw + 130, 560), 1000);
    const x = (W - w) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    // orange under-plate offset for depth
    ctx.fillStyle = C.orange;
    slantPath(x + 10, y + 10, w, h, slant);
    ctx.fill();
    ctx.restore();

    const plate = ctx.createLinearGradient(0, y, 0, y + h);
    plate.addColorStop(0, "#ffffff");
    plate.addColorStop(1, "#e3eef0");
    ctx.fillStyle = plate;
    slantPath(x, y, w, h, slant);
    ctx.fill();

    // accent tabs
    ctx.fillStyle = C.orange;
    slantPath(x, y, slant + 18, h, slant);
    ctx.fill();
    slantPath(x + w - slant - 18, y, slant + 18, h, slant);
    ctx.fill();

    ctx.fillStyle = C.ink;
    ctx.textBaseline = "middle";
    spacedText(text, W / 2, y + h / 2 + 3, size * 0.03);
    ctx.textBaseline = "alphabetic";

    const sub = (batch || "").trim().toUpperCase();
    if (sub) {
      ctx.fillStyle = C.tealHi;
      fitFont(sub, 600, BODY, 26, 16, 760, 0.12);
      spacedText(sub, W / 2, y + h + 46, 3);
    }
    return y + h + (sub ? 62 : 26);
  }

  function drawReferral(code, top) {
    const text = (code || "").trim().toUpperCase() || "YOURCODE";
    const w = 620;
    const h = 96;
    const x = (W - w) / 2;
    const y = top + 30;

    // ticket body with side notches
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h / 2 - 14);
    ctx.arc(x + w, y + h / 2, 14, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h / 2 + 14);
    ctx.arc(x, y + h / 2, 14, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
    ctx.fillStyle = "rgba(0, 20, 29, 0.82)";
    ctx.shadowColor = "rgba(255, 110, 40, 0.35)";
    ctx.shadowBlur = 30;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.orange;
    ctx.stroke();
    ctx.restore();

    // label pill on the top edge
    ctx.font = `800 24px ${DISPLAY}`;
    const label = "MY REFERRAL CODE";
    const lw = spacedWidth(label, 4) + 44;
    ctx.fillStyle = C.gold;
    slantPath((W - lw) / 2, y - 18, lw, 36, 10);
    ctx.fill();
    ctx.fillStyle = "#1a1100";
    ctx.textBaseline = "middle";
    spacedText(label, W / 2, y + 1, 4);

    // the code
    const size = fitFont(text, 700, BODY, 58, 28, w - 90, 0.14);
    ctx.fillStyle = C.white;
    ctx.shadowColor = "rgba(252, 194, 58, 0.55)";
    ctx.shadowBlur = 16;
    spacedText(text, W / 2, y + h / 2 + 8, size * 0.14);
    ctx.shadowColor = "transparent";
    ctx.textBaseline = "alphabetic";
    return y + h;
  }

  function drawFooter() {
    const y = 1216;
    const h = 104;
    const w = 480;
    const x = (W - w) / 2;

    ctx.save();
    ctx.fillStyle = "rgba(0, 30, 40, 0.85)";
    ctx.strokeStyle = "rgba(143, 216, 207, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(143, 216, 207, 0.35)";
    ctx.fillRect(W / 2 - 1, y + 18, 2, h - 30);
    ctx.restore();

    const halves = [
      // Dept. of EEE logo: no backing disc; a soft light halo keeps its navy laurel visible on the dark panel.
      { cx: x + w / 4, label: "ORGANIZED BY", img: art.dept, size: 84, halo: true },
      { cx: x + (w * 3) / 4, label: "SUPPORTED BY", img: art.eec, size: 76, halo: false },
    ];
    for (const hf of halves) {
      ctx.font = `700 19px ${DISPLAY}`;
      const pw = spacedWidth(hf.label, 2) + 28;
      ctx.fillStyle = "#075a52";
      ctx.fillRect(hf.cx - pw / 2, y - 14, pw, 28);
      ctx.strokeStyle = C.teal;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hf.cx - pw / 2, y - 14, pw, 28);
      ctx.fillStyle = C.white;
      ctx.textBaseline = "middle";
      spacedText(hf.label, hf.cx, y + 1, 2);
      ctx.textBaseline = "alphabetic";

      const cy = y + 58;
      const ih = hf.size;
      const iw = (hf.img.width / hf.img.height) * ih;
      ctx.save();
      if (hf.halo) {
        ctx.shadowColor = "rgba(214, 236, 242, 0.6)";
        ctx.shadowBlur = 4;
      }
      ctx.drawImage(hf.img, hf.cx - iw / 2, cy - ih / 2, iw, ih);
      ctx.restore();
    }

    // side info: date and prize pool
    const side = [
      { cx: 150, top: "SAVE THE DATE", main: "26 DEC 2026" },
      { cx: W - 150, top: "PRIZE POOL", main: "BDT 55K" },
    ];
    for (const sd of side) {
      ctx.fillStyle = C.tealHi;
      ctx.font = `700 20px ${DISPLAY}`;
      spacedText(sd.top, sd.cx, y + 38, 3);
      ctx.fillStyle = C.gold;
      ctx.font = `800 44px ${DISPLAY}`;
      spacedText(sd.main, sd.cx, y + 82, 1);
    }

    // bottom energy bar
    const bar = ctx.createLinearGradient(-E, 0, W + E, 0);
    bar.addColorStop(0, C.red);
    bar.addColorStop(0.5, C.orange);
    bar.addColorStop(1, C.red);
    ctx.fillStyle = bar;
    ctx.fillRect(-E, H - 8 / scale, W + 2 * E, 8 / scale);
  }

  /* ---------- render ---------- */

  let queued = false;
  function render() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const f = FORMATS[inputs.format.value] || FORMATS.portrait;
      if (canvas.width !== f.w || canvas.height !== f.h) {
        canvas.width = f.w;
        canvas.height = f.h;
      }
      scale = f.h / H;
      E = (f.w / scale - W) / 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, f.w, f.h);
      ctx.setTransform(scale, 0, 0, scale, E * scale, 0);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      drawBackground();
      drawCircuits();
      drawWaves();
      drawHeader();
      drawTitle();
      drawPhotoFrame();
      const after = drawName(inputs.name.value, inputs.batch.value);
      drawReferral(inputs.code.value, after);
      drawFooter();
    });
  }

  /* ---------- photo positioning ---------- */

  function clampOffset() {
    if (!state.photo) return;
    const iw = FRAME.w - FRAME.border * 2;
    const ih = FRAME.h - FRAME.border * 2;
    const scale = Math.max(iw / state.photo.width, ih / state.photo.height) * state.zoom;
    const maxX = Math.max(0, (state.photo.width * scale - iw) / 2);
    const maxY = Math.max(0, (state.photo.height * scale - ih) / 2);
    state.ox = Math.min(maxX, Math.max(-maxX, state.ox));
    state.oy = Math.min(maxY, Math.max(-maxY, state.oy));
  }

  inputs.photo.addEventListener("change", async () => {
    const file = inputs.photo.files && inputs.photo.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      state.photo = await loadImage(url);
      state.zoom = 1;
      state.ox = 0;
      // portrait photos: start a little towards the top, where the face usually is
      const iw = FRAME.w - FRAME.border * 2;
      const scale = iw / state.photo.width;
      state.oy = state.photo.height * scale > iw ? (state.photo.height * scale - iw) * 0.3 : 0;
      inputs.zoom.value = "1";
      clampOffset();
      render();
    } catch {
      alert("That file could not be opened as an image. Please choose a JPG or PNG photo.");
    }
  });

  inputs.zoom.addEventListener("input", () => {
    state.zoom = Number(inputs.zoom.value) || 1;
    clampOffset();
    render();
  });

  for (const el of [inputs.name, inputs.batch, inputs.code]) el.addEventListener("input", render);
  for (const el of document.querySelectorAll('input[name="format"]')) el.addEventListener("change", render);

  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (!state.photo) return;
    drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const k = canvas.width / canvas.getBoundingClientRect().width / scale;
    state.ox = drag.ox + (e.clientX - drag.x) * k;
    state.oy = drag.oy + (e.clientY - drag.y) * k;
    clampOffset();
    render();
  });
  const endDrag = () => {
    drag = null;
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!state.photo) return;
      e.preventDefault();
      state.zoom = Math.min(3, Math.max(1, state.zoom - e.deltaY * 0.0015));
      inputs.zoom.value = String(state.zoom);
      clampOffset();
      render();
    },
    { passive: false }
  );

  $("reset").addEventListener("click", () => {
    state.zoom = 1;
    state.ox = 0;
    state.oy = 0;
    inputs.zoom.value = "1";
    render();
  });

  $("download").addEventListener("click", () => {
    const slug =
      inputs.name.value.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "ambassador";
    canvas.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const suffix = inputs.format.value === "square" ? "-square" : "";
      a.download = `EEE-Day-2026-Batch-Ambassador-${slug}${suffix}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  });

  /* ---------- boot ---------- */

  Promise.all([
    loadImage("../assets/ambassador/background.jpg"),
    loadImage("../assets/ambassador/event-logo.webp"),
    loadImage("../assets/ambassador/eee-dept-logo.webp"),
    loadImage("../assets/ambassador/eec-logo.webp"),
    document.fonts.load(`800 60px ${DISPLAY}`),
    document.fonts.load(`700 60px ${DISPLAY}`),
    document.fonts.load(`700 60px ${BODY}`),
    document.fonts.load(`600 60px ${BODY}`),
  ])
    .then(([bg, logo, dept, eec]) => {
      Object.assign(art, { bg, logo, dept, eec });
      document.body.dataset.ready = "true";
      render();
    })
    .catch((err) => {
      console.error(err);
      alert("Some design files could not be loaded. Please reload the page.");
    });
})();
