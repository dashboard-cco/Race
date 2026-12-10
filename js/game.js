/*
 * Race: desenho (estrada pseudo-3D em canvas), controles (inclinação, toque, teclado) e telas.
 * As regras do jogo ficam em logic.js (window.RaceLogic); aqui só se desenha e se lê o jogador.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let toastTimer = 0;
  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 2500);
  }
  window.addEventListener('error', (e) => toast('Erro: ' + (e.message || 'desconhecido'), 8000));

  const L = window.RaceLogic;
  const C = L.C;
  const STEP = 1 / 60;
  const MAX_STEPS = 6;
  const NEAR = 30;
  const RUMBLE_SEGS = 3;
  const FOG_DENSITY = 2.6;
  const CAR_WORLD_W = C.CAR_W * C.ROAD_W;
  const COUNTDOWN = 3;
  const SHAKE_TIME = 0.45;
  const END_DELAY = 1.1;
  const TILT_WAIT_MS = 1500;
  const MAX_DPR = 1.5;
  const SPRITE_RES = 2;
  const DEMO = /[?&]demo\b/.test(location.search);

  const COLORS = {
    skyTop: '#2f74c0',
    skyLow: '#9cc9e8',
    horizon: '#ffd9a3',
    sun: '#fff4cf',
    fog: '#f3d9ab',
    grass: ['#86b94a', '#79ac40'],
    road: ['#6f7279', '#696c73'],
    rumble: ['#d8432f', '#f3efe4'],
    lane: '#f3efe4',
  };

  const TRAFFIC_LOOKS = [
    { type: 'sedan', body: '#2f6fd6' },
    { type: 'hatch', body: '#f2c230' },
    { type: 'van', body: '#eceae4' },
    { type: 'sedan', body: '#2e9e5b' },
    { type: 'hatch', body: '#8e5bd0' },
    { type: 'van', body: '#e67e22' },
    { type: 'sedan', body: '#3c4a5c' },
    { type: 'sport', body: '#1fb5c9' },
  ];
  const PLAYER_LOOK = { type: 'sport', body: '#e2412f', stripe: '#f6f1e6' };
  const CAR_SHAPES = {
    sedan: { roof: 40, belt: 84, inset: 12, slope: 24 },
    hatch: { roof: 30, belt: 82, inset: 16, slope: 10 },
    sport: { roof: 62, belt: 94, inset: 20, slope: 28 },
  };

  const canvas = $('road');
  const ctx = canvas.getContext('2d', { alpha: false });
  const ui = {
    hud: $('hud'), speed: $('speed'), dist: $('dist'), lives: $('lives'), brake: $('brake'), steerDot: $('steer-dot'),
    count: $('count'), flash: $('flash'), start: $('start'), pause: $('pause'), over: $('over'),
    play: $('btn-play'), pauseBtn: $('btn-pause'), resume: $('btn-resume'), quit: $('btn-quit'),
    again: $('btn-again'), menu: $('btn-menu'), best: $('best'), optInvert: $('opt-invert'), optSound: $('opt-sound'),
    invertRow: $('invert-row'), controlButtons: document.querySelectorAll('[data-control]'),
    finalDist: $('final-dist'), finalOvertakes: $('final-overtakes'), finalBest: $('final-best'), newBest: $('new-best'),
  };

  // ---------- guardado no aparelho ----------
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('race.' + key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem('race.' + key, JSON.stringify(value)); } catch (e) { /* modo privado */ }
    },
  };
  const settings = {
    control: store.get('control', 'tilt') === 'touch' ? 'touch' : 'tilt',
    invert: Boolean(store.get('invert', false)),
    sound: store.get('sound', true) !== false,
  };
  let best = Number(store.get('best', 0)) || 0;
  const fmt = (n) => Math.round(n).toLocaleString('pt-BR');

  // ---------- pequenos ajudantes de desenho ----------
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    g.fill();
  }
  function ellipse(g, x, y, rx, ry) {
    g.beginPath();
    g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    g.fill();
  }
  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fill();
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const target = amt < 0 ? 0 : 255;
    const p = Math.abs(amt);
    const mix = (c) => Math.round(c + (target - c) * p);
    return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
  }

  // ---------- sprites (desenhados uma vez em canvas fora da tela) ----------
  const SPRITES = {};
  function sprite(name, pxW, pxH, worldW, draw) {
    const c = document.createElement('canvas');
    c.width = pxW * SPRITE_RES;
    c.height = pxH * SPRITE_RES;
    const g = c.getContext('2d');
    g.scale(SPRITE_RES, SPRITE_RES);
    draw(g, pxW, pxH);
    SPRITES[name] = { img: c, worldW, aspect: pxH / pxW };
  }

  function drawPine(g, w, h) {
    g.fillStyle = 'rgba(0,0,0,.22)';
    ellipse(g, w / 2, h - 8, w * 0.36, 7);
    g.fillStyle = '#6b4a2b';
    g.fillRect(w / 2 - 8, h - 52, 16, 46);
    const tiers = [[h - 40, 76, 118, '#2c6a3d'], [h - 98, 62, 104, '#347a45'], [h - 152, 46, 96, '#3d8a4d']];
    for (const [base, half, tall, col] of tiers) {
      g.fillStyle = col;
      poly(g, [[w / 2 - half, base], [w / 2 + half, base], [w / 2, base - tall]]);
      g.fillStyle = 'rgba(255,236,180,.2)';
      poly(g, [[w / 2, base - tall], [w / 2 + half, base], [w / 2 + half * 0.3, base]]);
    }
  }
  function drawTree(g, w, h) {
    g.fillStyle = 'rgba(0,0,0,.22)';
    ellipse(g, w / 2, h - 8, w * 0.38, 8);
    g.fillStyle = '#6b4a2b';
    g.fillRect(w / 2 - 10, h - 92, 20, 86);
    const blobs = [[0.5, 0.42, 0.3, '#3f8a3f'], [0.3, 0.5, 0.22, '#387c38'], [0.7, 0.5, 0.22, '#387c38'],
      [0.42, 0.28, 0.22, '#4b9a47'], [0.6, 0.3, 0.2, '#4b9a47']];
    for (const [x, y, r, col] of blobs) {
      g.fillStyle = col;
      ellipse(g, x * w, y * h, r * w, r * w);
    }
    g.fillStyle = 'rgba(255,236,180,.22)';
    ellipse(g, 0.63 * w, 0.25 * h, 0.12 * w, 0.09 * w);
  }
  function drawBush(g, w, h) {
    g.fillStyle = 'rgba(0,0,0,.2)';
    ellipse(g, w / 2, h - 6, w * 0.45, 6);
    for (const [x, y, r, col] of [[0.3, 0.62, 0.2, '#3b7d37'], [0.7, 0.62, 0.2, '#3b7d37'], [0.5, 0.48, 0.26, '#4a9343']]) {
      g.fillStyle = col;
      ellipse(g, x * w, y * h, r * w, r * w * 0.8);
    }
  }
  function drawRock(g, w, h) {
    g.fillStyle = 'rgba(0,0,0,.22)';
    ellipse(g, w / 2, h - 6, w * 0.44, 6);
    g.fillStyle = '#8b8780';
    poly(g, [[10, h - 8], [28, 30], [70, 12], [118, 26], [w - 8, h - 8]]);
    g.fillStyle = '#aaa69d';
    poly(g, [[28, 30], [70, 12], [118, 26], [80, 42]]);
  }
  function drawLamp(g, w, h, flip) {
    if (flip) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    g.fillStyle = 'rgba(0,0,0,.2)';
    ellipse(g, 18, h - 5, 16, 5);
    g.fillStyle = '#5d6470';
    g.fillRect(13, 28, 10, h - 32);
    g.fillRect(13, 26, 86, 7);
    g.fillStyle = '#3f4550';
    rr(g, 84, 24, 32, 13, 4);
    g.fillStyle = '#fff3c4';
    g.fillRect(88, 36, 24, 4);
  }
  function drawChevron(g, w, h, flip) {
    if (flip) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    g.fillStyle = 'rgba(0,0,0,.2)';
    ellipse(g, w / 2, h - 5, 22, 5);
    g.fillStyle = '#4b4f57';
    g.fillRect(w / 2 - 5, 70, 10, h - 74);
    g.fillStyle = '#1d1d1d';
    rr(g, 6, 8, w - 12, 72, 8);
    g.fillStyle = '#ffcc1f';
    rr(g, 10, 12, w - 20, 64, 6);
    g.fillStyle = '#1d1d1d';
    for (const x0 of [24, 60]) poly(g, [[x0, 20], [x0 + 14, 20], [x0 + 34, 44], [x0 + 14, 68], [x0, 68], [x0 + 20, 44]]);
  }

  function carLights(g, look, y) {
    const on = Boolean(look.braking);
    if (on) {
      g.fillStyle = 'rgba(255,70,50,.38)';
      ellipse(g, 40, y + 8, 36, 17);
      ellipse(g, 200, y + 8, 36, 17);
    }
    g.fillStyle = on ? '#ff3b2f' : '#b3261e';
    rr(g, 16, y, 48, 16, 5);
    rr(g, 176, y, 48, 16, 5);
    g.fillStyle = on ? '#ffd9d2' : '#e2574c';
    rr(g, 22, y + 4, 18, 6, 3);
    rr(g, 200, y + 4, 18, 6, 3);
    const plateY = Math.min(y + 18, 110);
    g.fillStyle = '#f1ede2';
    rr(g, 96, plateY, 48, 16, 3);
    g.fillStyle = '#56606c';
    g.fillRect(102, plateY + 6, 36, 4);
  }
  function drawCarBody(g, look, t) {
    const body = look.body;
    g.fillStyle = shade(body, -0.3);
    poly(g, [[34 + t.inset, t.belt], [206 - t.inset, t.belt], [206 - t.inset - t.slope, t.roof], [34 + t.inset + t.slope, t.roof]]);
    g.fillStyle = '#243241';
    poly(g, [[44 + t.inset, t.belt - 4], [196 - t.inset, t.belt - 4], [196 - t.inset - t.slope, t.roof + 7], [44 + t.inset + t.slope, t.roof + 7]]);
    g.fillStyle = 'rgba(255,255,255,.18)';
    poly(g, [[58 + t.inset + t.slope, t.roof + 9], [90 + t.inset + t.slope, t.roof + 9], [76 + t.inset, t.belt - 6], [50 + t.inset, t.belt - 6]]);
    const grad = g.createLinearGradient(0, t.belt, 0, 146);
    grad.addColorStop(0, shade(body, 0.22));
    grad.addColorStop(0.45, body);
    grad.addColorStop(1, shade(body, -0.28));
    g.fillStyle = grad;
    rr(g, 8, t.belt - 6, 224, 152 - t.belt, 16);
    if (look.stripe) {
      g.fillStyle = look.stripe;
      g.fillRect(102, t.belt - 6, 12, 152 - t.belt);
      g.fillRect(126, t.belt - 6, 12, 152 - t.belt);
    }
    carLights(g, look, t.belt + 8);
    g.fillStyle = '#25252b';
    rr(g, 10, 128, 220, 18, 7);
    if (look.type === 'sport') {
      g.fillStyle = shade(body, -0.42);
      g.fillRect(12, t.belt - 22, 216, 8);
      g.fillRect(44, t.belt - 16, 8, 12);
      g.fillRect(188, t.belt - 16, 8, 12);
    }
  }
  function drawVanBody(g, look) {
    const body = look.body;
    const grad = g.createLinearGradient(0, 10, 0, 146);
    grad.addColorStop(0, shade(body, 0.15));
    grad.addColorStop(1, shade(body, -0.25));
    g.fillStyle = grad;
    rr(g, 10, 10, 220, 136, 14);
    g.fillStyle = '#243241';
    rr(g, 26, 22, 84, 40, 6);
    rr(g, 130, 22, 84, 40, 6);
    g.fillStyle = 'rgba(255,255,255,.18)';
    poly(g, [[34, 24], [56, 24], [44, 60], [30, 60]]);
    g.fillStyle = shade(body, -0.35);
    g.fillRect(118, 14, 4, 112);
    carLights(g, look, 92);
    g.fillStyle = '#25252b';
    rr(g, 10, 128, 220, 18, 7);
  }
  function drawCar(g, w, h, look) {
    g.scale(w / 240, h / 170);
    g.fillStyle = 'rgba(0,0,0,.35)';
    ellipse(g, 120, 160, 116, 9);
    g.fillStyle = '#17171b';
    rr(g, 18, 122, 38, 40, 7);
    rr(g, 184, 122, 38, 40, 7);
    if (look.type === 'van') drawVanBody(g, look);
    else drawCarBody(g, look, CAR_SHAPES[look.type]);
  }

  function buildSprites() {
    sprite('pine', 160, 280, 1300, drawPine);
    sprite('tree', 200, 240, 1600, drawTree);
    sprite('bush', 180, 100, 900, drawBush);
    sprite('rock', 150, 90, 800, drawRock);
    sprite('lampL', 120, 320, 700, (g, w, h) => drawLamp(g, w, h, false));
    sprite('lampR', 120, 320, 700, (g, w, h) => drawLamp(g, w, h, true));
    sprite('chevronR', 120, 170, 560, (g, w, h) => drawChevron(g, w, h, false));
    sprite('chevronL', 120, 170, 560, (g, w, h) => drawChevron(g, w, h, true));
    TRAFFIC_LOOKS.forEach((look, i) => sprite('car' + i, 240, 170, CAR_WORLD_W, (g, w, h) => drawCar(g, w, h, look)));
    sprite('player', 240, 170, CAR_WORLD_W, (g, w, h) => drawCar(g, w, h, PLAYER_LOOK));
    sprite('playerBrake', 240, 170, CAR_WORLD_W, (g, w, h) => drawCar(g, w, h, Object.assign({ braking: true }, PLAYER_LOOK)));
  }

  // ---------- câmera e fundo ----------
  let W = 1;
  let H = 1;
  let DPR = 1;
  const view = { f: 1, horizonY: 0, playerY: 0, camH: 1, portrait: true };
  const bg = { sky: null, far: null, near: null, farOff: 0, nearOff: 0 };

  /** Câmera ajustada à tela: em pé a estrada ocupa a largura; deitado, sobra paisagem. Devolve true se girou. */
  function resize() {
    const wasPortrait = view.portrait;
    DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    view.portrait = H >= W;
    const roadFrac = view.portrait ? 0.95 : 0.62;
    view.horizonY = H * (view.portrait ? 0.36 : 0.42);
    view.playerY = H * (view.portrait ? 0.84 : 0.86);
    view.f = (roadFrac * W * C.PLAYER_DIST) / (2 * C.ROAD_W);
    view.camH = ((view.playerY - view.horizonY) * C.PLAYER_DIST) / view.f;
    buildBackground();
    needsDraw = true;
    return wasPortrait !== view.portrait;
  }

  function drawClouds(g, lw, lh, rng) {
    g.fillStyle = 'rgba(255,255,255,.78)';
    for (let i = 0; i < 7; i++) {
      const x = rng() * lw;
      const y = lh * (0.1 + rng() * 0.28);
      const s = Math.min(34, lh * 0.06) * (0.7 + rng() * 0.8);
      for (const dx of [-lw, 0, lw]) {
        ellipse(g, x + dx, y, s * 2.2, s * 0.7);
        ellipse(g, x + dx - s, y + 3, s, s * 0.55);
        ellipse(g, x + dx + s * 0.8, y - s * 0.25, s * 1.1, s * 0.75);
      }
    }
  }

  /** Camada de morros que emenda nas pontas (senoides com frequência inteira), para o efeito de paralaxe. */
  function makeLayer(lw, lh, seed, o) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(lw * DPR));
    c.height = Math.max(1, Math.round(lh * DPR));
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    const rng = L.createRng(seed);
    if (o.clouds) drawClouds(g, lw, lh, rng);
    const phases = o.freqs.map(() => rng() * Math.PI * 2);
    const amps = o.freqs.map((_, i) => (0.6 + rng() * 0.4) / (i + 1));
    const raw = [];
    for (let x = 0; x <= lw; x += 4) {
      raw.push(o.freqs.reduce((sum, k, i) => sum + amps[i] * Math.sin((2 * Math.PI * k * x) / lw + phases[i]), 0));
    }
    const lo = Math.min(...raw);
    const span = Math.max(1e-6, Math.max(...raw) - lo);
    const yAt = (i) => lh * (o.low - ((raw[i] - lo) / span) * (o.low - o.top));
    const grad = g.createLinearGradient(0, lh * o.top, 0, lh);
    grad.addColorStop(0, o.light);
    grad.addColorStop(1, o.color);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, lh);
    raw.forEach((_, i) => g.lineTo(i * 4, yAt(i)));
    g.lineTo(lw, lh);
    g.closePath();
    g.fill();
    if (o.trees) {
      g.fillStyle = '#4a7839';
      for (let i = 0; i < raw.length; i += 3) {
        if (rng() < 0.45) ellipse(g, i * 4, yAt(i) + 3, 4 + rng() * 5, 5 + rng() * 6);
      }
    }
    return { c, lw, lh };
  }

  function buildBackground() {
    const hy = view.horizonY;
    bg.sky = ctx.createLinearGradient(0, 0, 0, hy);
    bg.sky.addColorStop(0, COLORS.skyTop);
    bg.sky.addColorStop(0.62, COLORS.skyLow);
    bg.sky.addColorStop(1, COLORS.horizon);
    const lw = Math.ceil(Math.max(W, 480) * 2);
    bg.far = makeLayer(lw, hy, 11, { clouds: true, top: 0.5, low: 0.86, color: '#7f93b8', light: '#a9b8d4', freqs: [2, 3, 5, 8, 13] });
    bg.near = makeLayer(lw, hy, 23, { top: 0.8, low: 0.95, color: '#5f8f4a', light: '#7aa95e', freqs: [3, 4, 7, 11], trees: true });
  }

  function drawLayer(layer, off) {
    const shift = (((off % 1) + 1) % 1) * layer.lw;
    ctx.drawImage(layer.c, -shift, 0, layer.lw, layer.lh);
    ctx.drawImage(layer.c, layer.lw - shift, 0, layer.lw, layer.lh);
  }

  function drawSky() {
    ctx.fillStyle = bg.sky;
    ctx.fillRect(-20, -20, W + 40, view.horizonY + 21);
    const r = Math.min(W, H) * 0.06;
    const sx = W * 0.74;
    const sy = view.horizonY * 0.52;
    const glow = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 3.2);
    glow.addColorStop(0, 'rgba(255,240,200,.55)');
    glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - r * 3.2, sy - r * 3.2, r * 6.4, r * 6.4);
    ctx.fillStyle = COLORS.sun;
    ellipse(ctx, sx, sy, r, r);
  }

  // ---------- estrada ----------
  const P = Array.from({ length: C.DRAW_DIST }, () => ({ seg: null, ok: false, x1: 0, y1: 0, w1: 0, s1: 0, x2: 0, y2: 0, w2: 0, fog: 0 }));
  const buckets = Array.from({ length: C.DRAW_DIST }, () => []);

  /** Projeta os segmentos à frente; as curvas são um deslocamento lateral que acumula (dx += curva). */
  function project(s) {
    const baseIndex = L.segmentIndex(s.position);
    const basePct = (s.position - baseIndex * C.SEG_LEN) / C.SEG_LEN;
    const camX = s.playerX * C.ROAD_W;
    let x = 0;
    let dx = -s.track.get(baseIndex).curve * basePct;
    for (let n = 0; n < C.DRAW_DIST; n++) {
      const seg = s.track.get(baseIndex + n);
      const p = P[n];
      const z1 = seg.index * C.SEG_LEN - s.position;
      const z2 = z1 + C.SEG_LEN;
      const s1 = view.f / Math.max(z1, NEAR);
      const s2 = view.f / Math.max(z2, NEAR);
      p.seg = seg;
      p.ok = z2 > NEAR;
      p.s1 = s1;
      p.x1 = W / 2 + s1 * (x - camX);
      p.x2 = W / 2 + s2 * (x + dx - camX);
      p.y1 = view.horizonY + s1 * view.camH;
      p.y2 = view.horizonY + s2 * view.camH;
      p.w1 = s1 * C.ROAD_W;
      p.w2 = s2 * C.ROAD_W;
      const d = n / C.DRAW_DIST;
      p.fog = 1 - Math.exp(-d * d * FOG_DENSITY);
      x += dx;
      dx += seg.curve;
    }
    return baseIndex;
  }

  function quad(x1, y1, w1, x2, y2, w2, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1 - w1, y1);
    ctx.lineTo(x2 - w2, y2);
    ctx.lineTo(x2 + w2, y2);
    ctx.lineTo(x1 + w1, y1);
    ctx.closePath();
    ctx.fill();
  }

  function drawSegment(p) {
    const k = Math.floor(p.seg.index / RUMBLE_SEGS) % 2 === 0 ? 0 : 1;
    const top = p.y2;
    const bottom = Math.min(p.y1, H + 20);
    const y1 = p.y1 + 1; // 1 px por baixo do trecho seguinte: some a emenda clara entre trechos
    ctx.fillStyle = COLORS.grass[k];
    ctx.fillRect(-20, top, W + 40, bottom - top + 1);
    quad(p.x1, y1, p.w1 * 1.14, p.x2, p.y2, p.w2 * 1.14, COLORS.rumble[k]);
    quad(p.x1, y1, p.w1, p.x2, p.y2, p.w2, COLORS.road[k]);
    if (k === 0) {
      const l1 = p.w1 * 0.022;
      const l2 = p.w2 * 0.022;
      for (const lx of [-1 / 3, 1 / 3]) quad(p.x1 + p.w1 * lx, y1, l1, p.x2 + p.w2 * lx, p.y2, l2, COLORS.lane);
    }
    if (p.fog > 0.02) {
      ctx.globalAlpha = p.fog;
      ctx.fillStyle = COLORS.fog;
      ctx.fillRect(-20, top, W + 40, bottom - top + 1);
      ctx.globalAlpha = 1;
    }
  }

  function drawScenery(p) {
    for (const sp of p.seg.sprites) {
      const name = sp.kind === 'lamp' ? (sp.x < 0 ? 'lampL' : 'lampR') : sp.kind;
      const def = SPRITES[name];
      const w = p.s1 * def.worldW;
      if (w < 0.8) continue;
      const h = w * def.aspect;
      const x = p.x1 + p.w1 * sp.x - w / 2;
      if (x > W || x + w < 0) continue;
      ctx.globalAlpha = 1 - p.fog * 0.75;
      ctx.drawImage(def.img, x, p.y1 - h, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /** Onde fica na tela um ponto da pista (z no mundo, x em meias-larguras da estrada) dentro do segmento p. */
  function onRoad(z, x, p, s) {
    const t = (z - p.seg.index * C.SEG_LEN) / C.SEG_LEN;
    const scale = view.f / Math.max(z - s.position, NEAR);
    return {
      x: p.x1 + (p.x2 - p.x1) * t + (p.w1 + (p.w2 - p.w1) * t) * x,
      y: p.y1 + (p.y2 - p.y1) * t,
      w: scale * CAR_WORLD_W,
    };
  }

  function drawTraffic(car, p, s) {
    if (car.z - s.position < NEAR * 4) return;
    const def = SPRITES['car' + car.model];
    const q = onRoad(car.z, car.x, p, s);
    const h = q.w * def.aspect;
    ctx.globalAlpha = 1 - Math.max(0, p.fog - 0.45) * 0.9;
    ctx.drawImage(def.img, q.x - q.w / 2, q.y - h, q.w, h);
    ctx.globalAlpha = 1;
  }

  function drawPlayer(s, p, t) {
    const q = onRoad(L.playerZ(s), s.playerX, p, s);
    const def = SPRITES[lastBrake ? 'playerBrake' : 'player'];
    const h = q.w * def.aspect;
    const pct = s.speed / C.BASE_MAX_SPEED;
    let y = q.y;
    if (Math.abs(s.playerX) > 1 && s.speed > 50) y += Math.sin(t * 45) * 2.2;
    else y += Math.sin(t * 30) * 0.5 * pct;
    if (s.invuln > 0 && Math.floor(s.invuln * 8) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.save();
    ctx.translate(q.x, y);
    ctx.rotate(input.steer * 0.045);
    ctx.drawImage(def.img, -q.w / 2, -h, q.w, h);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function render(s, t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0) ctx.translate((Math.random() - 0.5) * 14 * shake, (Math.random() - 0.5) * 10 * shake);
    drawSky();
    drawLayer(bg.far, bg.farOff);
    drawLayer(bg.near, bg.nearOff);
    ctx.fillStyle = COLORS.fog;
    ctx.fillRect(-20, view.horizonY, W + 40, H - view.horizonY + 20);

    const baseIndex = project(s);
    for (const b of buckets) b.length = 0;
    for (const car of s.cars) {
      const n = L.segmentIndex(car.z) - baseIndex;
      if (n >= 0 && n < C.DRAW_DIST) buckets[n].push(car);
    }
    const pz = L.playerZ(s);
    const pn = L.segmentIndex(pz) - baseIndex;

    // De longe para perto: o que está mais perto cobre o que está atrás.
    for (let n = C.DRAW_DIST - 1; n >= 0; n--) {
      const p = P[n];
      if (!p.ok || p.y2 >= H + 20) continue;
      drawSegment(p);
      drawScenery(p);
      const list = buckets[n];
      if (list.length > 1) list.sort((a, b) => b.z - a.z);
      if (n === pn) {
        for (const car of list) if (car.z >= pz) drawTraffic(car, p, s);
        drawPlayer(s, p, t);
        for (const car of list) if (car.z < pz) drawTraffic(car, p, s);
      } else {
        for (const car of list) drawTraffic(car, p, s);
      }
    }
  }

  function updateParallax(s, prevPos) {
    const segs = (s.position - prevPos) / C.SEG_LEN;
    const curve = s.track.get(L.segmentIndex(L.playerZ(s))).curve;
    bg.farOff += 0.0011 * curve * segs;
    bg.nearOff += 0.0024 * curve * segs;
  }

  // ---------- som (sintetizado, sem arquivos) ----------
  const sound = {
    ac: null,
    oscs: null,
    gain: null,
    unlock() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!this.ac && AC) {
        try {
          this.ac = new AC();
          const lp = this.ac.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 650;
          this.gain = this.ac.createGain();
          this.gain.gain.value = 0;
          this.oscs = ['sawtooth', 'square'].map((type) => {
            const o = this.ac.createOscillator();
            o.type = type;
            o.frequency.value = 50;
            o.connect(lp);
            o.start();
            return o;
          });
          lp.connect(this.gain);
          this.gain.connect(this.ac.destination);
        } catch (e) {
          this.ac = null;
        }
      }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    },
    engine(pct, on) {
      if (!this.ac) return;
      const t = this.ac.currentTime;
      const f = 42 + pct * 80;
      this.oscs[0].frequency.setTargetAtTime(f, t, 0.06);
      this.oscs[1].frequency.setTargetAtTime(f * 0.5, t, 0.06);
      this.gain.gain.setTargetAtTime(on && settings.sound ? 0.03 + pct * 0.02 : 0, t, 0.1);
    },
    beep(freq, dur) {
      if (!this.ac || !settings.sound) return;
      const t = this.ac.currentTime;
      const o = this.ac.createOscillator();
      const g = this.ac.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.ac.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    crash() {
      if (!this.ac || !settings.sound) return;
      const len = Math.floor(this.ac.sampleRate * 0.5);
      const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const src = this.ac.createBufferSource();
      src.buffer = buf;
      const lp = this.ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;
      const g = this.ac.createGain();
      g.gain.value = 0.5;
      src.connect(lp);
      lp.connect(g);
      g.connect(this.ac.destination);
      src.start();
    },
  };

  // ---------- controles ----------
  const input = { steer: 0, brakeHeld: false, keys: { left: false, right: false, brake: false }, pointers: new Map() };
  let tilt = null; // graus de inclinação esquerda/direita (null = sem sensor)
  let neutral = 0; // posição "reta", gravada no fim da contagem
  let tiltListening = false;
  let activeControl = settings.control;
  let lastBrake = false;

  function onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;
    const so = screen.orientation;
    const angle = so && typeof so.angle === 'number' ? so.angle : Number(window.orientation) || 0;
    tilt = L.tiltDegrees(angle, e.beta, e.gamma);
  }

  /** Precisa ser chamado dentro do toque no botão: o iPhone pede permissão para o sensor. */
  function requestTilt() {
    const DOE = window.DeviceOrientationEvent;
    if (!DOE) return Promise.resolve(false);
    let ask;
    try {
      ask = typeof DOE.requestPermission === 'function' ? DOE.requestPermission() : Promise.resolve('granted');
    } catch (e) {
      return Promise.resolve(false);
    }
    return Promise.resolve(ask).then(
      (answer) => {
        if (answer !== 'granted') return false;
        if (!tiltListening) {
          window.addEventListener('deviceorientation', onOrientation);
          tiltListening = true;
        }
        return true;
      },
      () => false,
    );
  }

  function touchSteer() {
    let v = 0;
    for (const x of input.pointers.values()) v += x < W / 2 ? -1 : 1;
    return Math.max(-1, Math.min(1, v));
  }

  function readInput(dt) {
    const k = input.keys;
    let target = 0;
    if (k.left || k.right) target = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    else if (activeControl === 'tilt' && tilt !== null) target = L.steerFromTilt(tilt, neutral) * (settings.invert ? -1 : 1);
    else if (activeControl === 'touch') target = touchSteer();
    const rate = activeControl === 'tilt' ? 16 : 10;
    input.steer += (target - input.steer) * Math.min(1, dt * rate);
    return { steer: input.steer, brake: input.brakeHeld || k.brake };
  }

  canvas.addEventListener('pointerdown', (e) => input.pointers.set(e.pointerId, e.clientX));
  canvas.addEventListener('pointermove', (e) => {
    if (input.pointers.has(e.pointerId)) input.pointers.set(e.pointerId, e.clientX);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    canvas.addEventListener(type, (e) => input.pointers.delete(e.pointerId));
  }

  function setBrake(on) {
    input.brakeHeld = on;
    ui.brake.classList.toggle('on', on);
  }
  ui.brake.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    setBrake(true);
    try { ui.brake.setPointerCapture(e.pointerId); } catch (err) { /* sem captura */ }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ui.brake.addEventListener(type, () => setBrake(false));
  ui.brake.addEventListener('contextmenu', (e) => e.preventDefault());

  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
  window.addEventListener('keydown', (e) => {
    const k = KEYMAP[e.code];
    if (k && (mode === 'playing' || mode === 'countdown')) {
      input.keys[k] = true;
      e.preventDefault();
    }
    if ((e.code === 'Escape' || e.code === 'KeyP') && (mode === 'playing' || mode === 'countdown')) pause();
  });
  window.addEventListener('keyup', (e) => {
    const k = KEYMAP[e.code];
    if (k) input.keys[k] = false;
  });

  // ---------- tela cheia e tela sempre acesa ----------
  function goFullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    try {
      const r = el.requestFullscreen({ navigationUI: 'hide' });
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* sem tela cheia */ }
  }

  let wakeLock = null;
  function keepAwake(on) {
    if (on) {
      if (wakeLock || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then((w) => {
        wakeLock = w;
        w.addEventListener('release', () => { wakeLock = null; });
      }).catch(() => {});
    } else if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  // ---------- fluxo do jogo ----------
  // menu (piloto automático ao fundo) -> countdown -> playing -> ending -> over; playing <-> paused
  let mode = 'menu';
  const newSeed = () => (Math.random() * 4294967296) >>> 0;
  let game = L.createGame({ seed: newSeed() });
  let acc = 0;
  let lastT = 0;
  let clock = 0;
  let shake = 0;
  let countLeft = 0;
  let countShown = 0;
  let endT = 0;
  let needsDraw = true;
  let hudSpeed = -1;
  let hudDist = -1;

  function show(name) {
    for (const id of ['start', 'pause', 'over']) ui[id].hidden = id !== name;
  }

  const LIFE_SVG = '<svg viewBox="0 0 26 20" aria-hidden="true"><rect x="5" y="2" width="16" height="8" rx="3" fill="currentColor" opacity=".7"/><rect x="1" y="7" width="24" height="9" rx="3" fill="currentColor"/><rect x="2" y="15" width="5" height="4" rx="1" fill="#17171b"/><rect x="19" y="15" width="5" height="4" rx="1" fill="#17171b"/></svg>';
  function renderLives() {
    let html = '';
    for (let i = 0; i < C.LIVES; i++) html += `<span class="${i < game.lives ? 'life' : 'life lost'}">${LIFE_SVG}</span>`;
    ui.lives.innerHTML = html;
    ui.lives.setAttribute('aria-label', `Vidas: ${game.lives}`);
  }

  function updateHud() {
    if (ui.hud.hidden) return;
    const kmh = Math.round(L.speedKmh(game.speed));
    if (kmh !== hudSpeed) {
      hudSpeed = kmh;
      ui.speed.textContent = String(kmh);
    }
    const m = Math.floor(game.distance);
    if (m !== hudDist) {
      hudDist = m;
      ui.dist.textContent = fmt(m);
    }
    ui.steerDot.style.transform = `translateX(${(input.steer * 65).toFixed(1)}px)`;
  }

  function showCount(text) {
    ui.count.textContent = text;
    ui.count.hidden = false;
    ui.count.classList.remove('pop');
    void ui.count.offsetWidth; // reinicia a animação
    ui.count.classList.add('pop');
  }

  function flash() {
    ui.flash.classList.remove('go');
    void ui.flash.offsetWidth;
    ui.flash.classList.add('go');
  }

  function fallbackToTouch(msg) {
    activeControl = 'touch';
    ui.hud.classList.add('touch');
    toast(msg, 4000);
  }

  function setupControl(tiltAsk) {
    activeControl = settings.control;
    ui.hud.classList.remove('touch');
    void ui.hud.offsetWidth; // reinicia a animação da dica de toque
    ui.hud.classList.toggle('touch', activeControl === 'touch');
    if (activeControl !== 'tilt') return;
    tiltAsk.then((ok) => {
      if (!ok) {
        fallbackToTouch('Sem acesso ao sensor de inclinação. Use toque nas laterais.');
        return;
      }
      setTimeout(() => {
        if (tilt === null && activeControl === 'tilt') {
          fallbackToTouch('Aqui a inclinação não chega ao jogo. Use toque nas laterais (ou as setas do teclado).');
        }
      }, TILT_WAIT_MS);
    });
  }

  function beginCountdown() {
    mode = 'countdown';
    countLeft = COUNTDOWN;
    countShown = 0;
    acc = 0;
  }

  /** Chamado direto no toque do botão (permissões do celular exigem isso). */
  function startRun() {
    const tiltAsk = settings.control === 'tilt' ? requestTilt() : Promise.resolve(false);
    goFullscreen();
    sound.unlock();
    keepAwake(true);
    game = L.createGame({ seed: newSeed() });
    acc = 0;
    input.steer = 0;
    lastBrake = false;
    setBrake(false);
    show(null);
    ui.hud.hidden = false;
    hudSpeed = -1;
    hudDist = -1;
    renderLives();
    setupControl(tiltAsk);
    beginCountdown();
  }

  function pause() {
    if (mode !== 'playing' && mode !== 'countdown') return;
    mode = 'paused';
    ui.count.hidden = true;
    setBrake(false);
    input.pointers.clear();
    show('pause');
    needsDraw = true;
  }

  function resume() {
    show(null);
    sound.unlock();
    keepAwake(true);
    beginCountdown();
  }

  function toMenu() {
    mode = 'menu';
    game = L.createGame({ seed: newSeed() });
    acc = 0;
    ui.hud.hidden = true;
    ui.count.hidden = true;
    keepAwake(false);
    syncSettingsUi();
    show('start');
  }

  function showGameOver() {
    mode = 'over';
    const dist = Math.floor(game.distance);
    const isBest = dist > best;
    if (isBest) {
      best = dist;
      store.set('best', best);
    }
    ui.finalDist.textContent = fmt(dist);
    ui.finalOvertakes.textContent = fmt(game.overtakes);
    ui.finalBest.textContent = fmt(best) + ' m';
    ui.newBest.hidden = !isBest;
    ui.hud.hidden = true;
    keepAwake(false);
    show('over');
  }

  function onCrash(e) {
    shake = 1;
    flash();
    sound.crash();
    try {
      if (navigator.vibrate) navigator.vibrate(e.lives > 0 ? 220 : [250, 80, 400]);
    } catch (err) { /* sem vibração */ }
    renderLives();
    if (e.lives === 2) toast('Batida! Restam 2 vidas.', 1400);
    else if (e.lives === 1) toast('Batida! Última vida.', 1400);
  }

  function advance(dt, inputFn) {
    acc += dt;
    const prev = game.position;
    const events = [];
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      events.push(...L.step(game, inputFn(), STEP));
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0;
    updateParallax(game, prev);
    return events;
  }

  function runAttract(dt) {
    advance(dt, () => {
      const a = L.autopilot(game);
      lastBrake = a.brake;
      input.steer += (a.steer - input.steer) * 0.2;
      return a;
    });
    if (game.over) game = L.createGame({ seed: newSeed() });
  }

  function runCountdown(dt) {
    countLeft -= dt;
    const n = Math.ceil(countLeft);
    if (n > 0 && n !== countShown) {
      countShown = n;
      showCount(String(n));
      sound.beep(520, 0.12);
    }
    if (countLeft <= 0) {
      neutral = tilt !== null ? tilt : 0;
      input.steer = 0;
      showCount('Vai!');
      sound.beep(880, 0.28);
      mode = 'playing';
      acc = 0;
    }
  }

  function runPlaying(dt) {
    const inp = readInput(dt);
    lastBrake = inp.brake;
    for (const e of advance(dt, () => inp)) {
      if (e.type === 'crash') onCrash(e);
      else if (e.type === 'gameover') {
        mode = 'ending';
        endT = END_DELAY;
      }
    }
  }

  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000) || 0);
    lastT = now;
    clock += dt;
    if (mode === 'menu') runAttract(dt);
    else if (mode === 'countdown') runCountdown(dt);
    else if (mode === 'playing') runPlaying(dt);
    else if (mode === 'ending') {
      endT -= dt;
      if (endT <= 0) showGameOver();
    }
    shake = Math.max(0, shake - dt / SHAKE_TIME);
    const still = mode === 'paused' || mode === 'over';
    if (!still || needsDraw) {
      render(game, clock);
      needsDraw = false;
    }
    updateHud();
    sound.engine(game.speed / C.BASE_MAX_SPEED, mode === 'playing' || mode === 'countdown');
    requestAnimationFrame(frame);
  }

  // ---------- tela inicial e opções ----------
  function syncSettingsUi() {
    for (const b of ui.controlButtons) {
      const on = b.dataset.control === settings.control;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
    ui.optInvert.checked = settings.invert;
    ui.optSound.checked = settings.sound;
    ui.invertRow.hidden = settings.control !== 'tilt';
    ui.best.textContent = best > 0 ? fmt(best) + ' m' : '—';
  }

  for (const b of ui.controlButtons) {
    b.addEventListener('click', () => {
      settings.control = b.dataset.control === 'touch' ? 'touch' : 'tilt';
      store.set('control', settings.control);
      syncSettingsUi();
    });
  }
  ui.optInvert.addEventListener('change', () => {
    settings.invert = ui.optInvert.checked;
    store.set('invert', settings.invert);
  });
  ui.optSound.addEventListener('change', () => {
    settings.sound = ui.optSound.checked;
    store.set('sound', settings.sound);
  });
  ui.play.addEventListener('click', startRun);
  ui.again.addEventListener('click', startRun);
  ui.menu.addEventListener('click', toMenu);
  ui.pauseBtn.addEventListener('click', pause);
  ui.resume.addEventListener('click', resume);
  ui.quit.addEventListener('click', toMenu);

  window.addEventListener('resize', () => {
    if (resize() && (mode === 'playing' || mode === 'countdown')) pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (mode === 'paused' || mode === 'playing' || mode === 'countdown') keepAwake(true);
  });

  buildSprites();
  resize();
  syncSettingsUi();
  renderLives();
  if (DEMO) {
    // ?demo: piloto automático com o painel visível (para conferir o visual sem jogar)
    show(null);
    ui.hud.hidden = false;
    const ahead = /[?&]t=(\d+)/.exec(location.search); // ?demo&t=40: adianta 40 s de corrida
    const steps = ahead ? Math.min(600, Number(ahead[1])) / STEP : 0;
    for (let i = 0; i < steps && !game.over; i++) L.step(game, L.autopilot(game), STEP);
  }
  requestAnimationFrame((t) => {
    lastT = t;
    frame(t);
  });
})();
