(() => {
  const $ = (id) => document.getElementById(id);
  const app = $('hero'),
    canvas = $('world'),
    ctx = canvas.getContext('2d', { alpha: false }),
    track = $('trace'),
    pen = track.getContext('2d');
  if (!ctx || !pen) return;
  let inView = true;
  const pics = ['desierto', 'sierra', 'mar'].map((file, j) => {
    const i = new Image();
    i.decoding = 'async';
    i.fetchPriority = j ? 'low' : 'high';
    i.src = '/media/baja/' + file + '.webp';
    return i;
  });
  const choices = [...app.querySelectorAll('[data-id]')];
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const clamp = (x, l = 0, r = 1) => Math.min(r, Math.max(l, x)),
    mix = (a, b, k) => a + (b - a) * k,
    ease = (a) => ((a = clamp(a)), a * a * (3 - 2 * a)),
    frac = (x) => x - Math.floor(x),
    tau = Math.PI * 2;
  let seed = 26388;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const dots = Array.from({ length: 196 }, () =>
    Array.from({ length: 7 }, rand),
  );
  function makeDust() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const q = c.getContext('2d'),
      field = new Float32Array(256 * 256);
    for (let n = 3; n < 130; n *= 2) {
      const data = Array.from({ length: (n + 1) ** 2 }, rand),
        scale = Math.pow(3 / n, 0.78);
      for (let y = 0; y < 256; y++) {
        const b = (n * y) / 256,
          row = (n + 1) * Math.floor(b),
          v = ease(frac(b));
        for (let x = 0; x < 256; x++) {
          const a = (n * x) / 256,
            j = row + Math.floor(a),
            u = ease(frac(a));
          field[y * 256 + x] +=
            (mix(
              mix(data[j], data[j + 1], u),
              mix(data[j + n + 1], data[j + n + 2], u),
              v,
            ) -
              0.43) *
            scale;
        }
      }
    }
    const im = q.createImageData(256, 256);
    for (let k = 0; k < 65536; k++) {
      const x = ((k % 256) - 128) / 128,
        y = ((k >> 8) - 128) / 128,
        D = im.data;
      D[k * 4] = 255;
      D[k * 4 + 1] = 219;
      D[k * 4 + 2] = 166;
      D[k * 4 + 3] =
        clamp(0.28 + field[k] * 0.97) *
        Math.pow(Math.max(0, 1 - x * x - y * y), 2.1) *
        238;
    }
    q.putImageData(im, 0, 0);
    return c;
  }
  const dust = [makeDust(), makeDust(), makeDust()];
  let W = 0,
    H = 0,
    portrait = false,
    started = false,
    clean = false,
    playing = !reduce,
    cur = 0,
    t = 0,
    blend = null,
    last = 0,
    frame = 0,
    ticks = 0,
    moveX = 0,
    moveY = 0,
    aimX = 0,
    aimY = 0;
  const LENGTH = [5.5, 5.5, 10.6],
    fade = 0.92;
  function size() {
    let w = app.clientWidth,
      h = app.clientHeight,
      z = Math.min(
        devicePixelRatio || 1,
        2176 / w,
        2060 / h,
        Math.sqrt(2750000 / w / h),
      );
    W = canvas.width = Math.round(w * z);
    H = canvas.height = Math.round(h * z);
    portrait = matchMedia(
      '(max-aspect-ratio:9/10) and (min-height:481px)',
    ).matches;
    track.width = Math.round(track.offsetWidth * 2);
    track.height = Math.round(track.offsetHeight * 2);
    if (started) paint();
  }
  function strip(g, colors) {
    colors.forEach(([p, c]) => g.addColorStop(p, c));
    return g;
  }
  function coat(c, x, y, w, h, colors, op = 1) {
    const g = strip(c.createLinearGradient(x, y, x + w, y + h), colors);
    c.globalAlpha = op;
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.globalAlpha = 1;
  }
  function flare(c, x, y, r, sy, color, intensity) {
    c.save();
    c.translate(x, y);
    c.scale(1, sy);
    let g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(' + color + ',' + intensity + ')');
    g.addColorStop(0.25, 'rgba(' + color + ',' + intensity * 0.4 + ')');
    g.addColorStop(1, 'rgba(' + color + ',0)');
    c.fillStyle = g;
    c.fillRect(-r, -r, r * 2, r * 2);
    c.restore();
  }
  function dirtFX(c, s) {
    for (let i = 0; i < 13; i++) {
      const [a, b, d, e, k] = dots[i],
        v = frac(0.06 * s + a),
        r = 0.27 + 0.52 * v;
      const x = 0.34 - 0.46 * v + 0.055 * Math.cos(s * 0.74 + e * tau),
        y =
          0.72 -
          0.49 * v +
          0.23 * (b - 0.5) +
          0.04 * Math.sin(s * 0.84 + k * tau);
      c.save();
      c.translate(x, y);
      c.rotate(2 * d - 0.32 * s * (0.5 + k));
      c.globalAlpha = (0.2 + 0.33 * d) * Math.sin(v * Math.PI);
      c.drawImage(dust[i % 3], -r * 0.5, -r * 0.48, r, r * 0.96);
      c.restore();
    }
    c.save();
    c.globalCompositeOperation = 'screen';
    const i = 0.68 + 0.22 * Math.sin(1.24 * s) + 0.065 * Math.cos(2.19 * s);
    flare(c, 0.482, 0.348, 0.139, 0.55, '255,229,184', i * 0.39);
    flare(c, 0.484, 0.343, 0.26, 0.043, '255,238,216', i * 0.28);
    for (let n = 0; n < 2; n++) {
      const x = n ? 0.533 : 0.398,
        y = n ? 0.566 : 0.584;
      flare(c, x, y, 0.061, 1.14, '255,226,193', i * 0.5);
      flare(c, x, y, 0.099, 0.069, '255,237,211', i * 0.48);
    }
    c.restore();
    for (let n = 0; n < 102; n++) {
      const [a, b, d, e, k, g, f] = dots[n],
        q = frac(a + s * (0.04 + 0.13 * g)),
        x = 0.47 - q * 0.58 + 0.09 * Math.sin(5 * e + q * 5),
        y =
          0.64 - 0.4 * q + (b - 0.5) * 0.74 + 0.07 * Math.sin(s * 0.72 + k * 5);
      if (x > 0.295 && y > 0.315) continue;
      c.globalAlpha = (0.1 + e * 0.61) * Math.sin(q * Math.PI);
      c.fillStyle = g > 0.45 ? '#ffeac5' : '#754c24';
      const r = 0.00026 + 0.0015 * Math.pow(f, 4);
      c.beginPath();
      c.ellipse(x, y, r, r * 0.97, -0.7, 0, tau);
      c.fill();
    }
    c.globalAlpha = 1;
  }
  function coastFX(c, s) {
    c.save();
    c.globalCompositeOperation = 'screen';
    for (let i = 0; i < 175; i++) {
      const [a, b, d, e, f, k, g] = dots[i],
        x = 0.17 + a * 0.76,
        y = 0.425 + 0.004 * Math.sin(4 * x) + b * 0.101 + 0.014 * x;
      if (
        (x > 0.41 && x < 0.845 && y > 0.44) ||
        (x > 0.47 && x < 0.822) ||
        x < 0.21 ||
        y < 0.413 + 0.019 * x
      )
        continue;
      const q = Math.max(0, Math.sin(s * (1.4 + 2.8 * d) + e * tau)) ** 7;
      c.fillStyle = '#fff3cf';
      c.globalAlpha = q * (0.16 + 0.61 * g);
      c.fillRect(
        x + 0.0018 * Math.sin(k * 23 + s * 1.45),
        y,
        0.00085 + 0.005 * f,
        0.00055 + 0.00078 * k,
      );
    }
    c.globalAlpha = 1;
    const glint =
      0.32 + 0.57 * Math.pow((1 + Math.sin(s * 1.04 - 0.8)) * 0.5, 3);
    flare(c, 0.621, 0.477, 0.045, 1.34, '255,186,119', glint);
    flare(c, 0.621, 0.477, 0.102, 0.048, '255,219,158', glint * 0.61);
    flare(c, 0.462, 0.481, 0.021, 1.3, '255,231,189', 0.32);
    c.restore();
  }
  // The coast scene has matching golden-hour and night exposures.
  // Keep them locked to the same camera as dusk falls. Gradually uncover
  // the three light groups against a dim copy of the original bodywork.
  const night = new Image();
  night.decoding = 'async';
  night.fetchPriority = location.search.includes('luces=on') ? 'high' : 'low';
  night.src = '/media/baja/noche.webp';
  const lightButton = $('lights');
  let nightReady = false,
    phase = 0,
    lit = false,
    manualUntil = 0;
  function lightLabel() {
    const en = document.documentElement.lang === 'en';
    const label = lit
      ? en
        ? 'Turn lights off'
        : 'Apagar luces'
      : en
        ? 'Turn lights on'
        : 'Encender luces';
    lightButton.title = label;
    lightButton.setAttribute('aria-label', label);
    lightButton.setAttribute('aria-pressed', String(lit));
    lightButton.querySelector('span').textContent = lit
      ? en
        ? 'Day'
        : 'Día'
      : en
        ? 'Lights'
        : 'Luces';
  }
  function switchLight(on) {
    lit = nightReady && on;
    if (reduce) phase = lit ? 1 : 0;
    lightLabel();
  }
  function manualLight(on) {
    if (!nightReady || !started || !pics[2].naturalWidth) return;
    if (cur !== 2) select(2);
    manualUntil = t + 10.4;
    switchLight(on);
    last = 0;
    paint();
    wake();
  }
  lightButton.addEventListener('click', () => manualLight(!lit));
  function enableNight() {
    if (!started || !nightReady || !pics[2].naturalWidth) return;
    lightButton.hidden = false;
    if (new URLSearchParams(location.search).get('luces') === 'on')
      manualLight(true);
    else if (cur === 2 && t > 2 && t < 6.5 && !manualUntil && playing)
      switchLight(true);
  }
  night
    .decode()
    .then(() => {
      nightReady = true;
      enableNight();
    })
    .catch(() => {});
  const banks = [
    { x: 0.537, y: 0.48, rx: 0.148, ry: 0.065, start: 0.48, end: 0.59 },
    { x: 0.511, y: 0.525, rx: 0.11, ry: 0.046, start: 0.63, end: 0.74 },
    { x: 0.622, y: 0.38, rx: 0.147, ry: 0.047, start: 0.78, end: 0.9 },
  ];
  const masks = banks.map((b) => {
    const m = document.createElement('canvas'),
      q = m.getContext('2d');
    m.width = 600;
    m.height = 204;
    const { x, y, rx, ry } = b;
    return { m, q, x, y, rx, ry, ready: false };
  });
  function afterDark(c, s, p) {
    if (p <= 0 || !nightReady) return;
    const dusk = ease(p / 0.52),
      warm = ease((p - 0.62) / 0.24);
    c.save();
    c.globalAlpha = dusk;
    c.drawImage(night, 0, 0, 1, 1);
    c.globalAlpha = (1 - warm) * dusk * 0.53;
    c.fillStyle = '#07162c';
    c.fillRect(0, 0, 1, 1);
    for (let idx = 0; idx < banks.length; idx++) {
      const b = banks[idx],
        o = masks[idx],
        power = ease((p - b.start) / (b.end - b.start));
      const { m, q, x, y, rx, ry } = o;
      if (power < 1) {
        if (!o.ready) {
          const d = pics[2],
            w = d.naturalWidth,
            h = d.naturalHeight;
          q.drawImage(
            d,
            (x - rx) * w,
            (y - ry) * h,
            rx * w * 2,
            ry * h * 2,
            0,
            0,
            m.width,
            m.height,
          );
          q.fillStyle = 'rgba(1,11,27,.82)';
          q.fillRect(0, 0, m.width, m.height);
          q.globalCompositeOperation = 'destination-in';
          q.scale(m.width, m.height);
          q.fillStyle = strip(
            q.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5),
            [
              [0, '#fff'],
              [0.68, '#fff'],
              [1, '#fff0'],
            ],
          );
          q.fillRect(0, 0, 1, 1);
          o.ready = true;
        }
        c.globalAlpha = dusk * (1 - power);
        c.drawImage(m, x - rx, y - ry, 2 * rx, 2 * ry);
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'screen';
    const glow = (x, y, start, clr, r) => {
      const level = ease((p - start) / 0.11);
      if (!level) return;
      const pulse = Math.sin(level * Math.PI);
      flare(c, x, y, r, 1.31, clr, level * (0.27 + 0.64 * pulse));
      flare(c, x, y, r * 2.75, 0.045, clr, level * (0.16 + 0.33 * pulse));
    };
    glow(0.461, 0.478, 0.48, '199,226,255', 0.06);
    glow(0.622, 0.481, 0.48, '213,231,255', 0.07);
    for (const x of [0.464, 0.494, 0.523, 0.555])
      glow(x, 0.525, 0.63, '255,156,43', 0.028);
    for (let k = 0; k < 6; k++)
      glow(0.545 + 0.031 * k, 0.384 - 0.0018 * k, 0.78, '191,220,255', 0.039);
    // Very soft starlight above the horizon.
    for (let i = 0; i < 85; i++) {
      const [a, b, d, e] = dots[i];
      const strength = 0.5 + 0.5 * Math.sin(1.4 * s + e * tau);
      c.fillStyle = '#d6ebff';
      c.globalAlpha = dusk * strength * 0.76;
      c.fillRect(
        0.16 + a * 0.82,
        0.023 + b * 0.277,
        0.00042 + 0.0008 * d,
        0.00068 + 0.0011 * d,
      );
    }
    c.restore();
  }

  function scene(c, id, s, film = false) {
    const img = pics[id],
      aspect = img.naturalWidth / img.naturalHeight,
      hor = W / H;
    let v = clamp((s + 0.01) / (LENGTH[id] + fade)),
      a = v * 0.63 + ease(v) * 0.37;
    const relaxed = clean || film;
    let w, x, y, fx, fy, tx, ty;
    if (portrait) {
      let base = [0.636 + 0.04 * a, 0.95 - 0.28 * a, 0.666 - 0.035 * a][id];
      w = Math.max(1.045 * W, H * aspect * base);
      if (id !== 1)
        w = Math.min(w, W * [1.99 + 0.16 * a, 2.6, 1.79 - 0.085 * a][id]);
      fx = [0.504, 0.31, 0.614][id];
      fy = [0.581, 0.613, 0.537][id];
      tx = [0.51, 0.49, 0.504][id];
      ty = (relaxed ? 0.5 : 0.341) + [0.024 * a, 0.017 * a, 0.006 * a][id];
    } else {
      w = Math.max(
        W * [0.96 + 0.101 * a, 1.55 - 0.51 * a, 1.132 - 0.11 * a][id],
        H * aspect * (1.06 + (id === 0 ? 0.082 * a : 0)),
      );
      fx = [0.502, 0.308, 0.609][id];
      fy = [0.584, 0.621, 0.538][id];
      tx = [0.622 + 0.018 * a, 0.54 - 0.139 * a, 0.665 - 0.033 * a][id];
      ty = [0.498 + 0.012 * a, 0.48 + 0.15 * a, 0.513 - 0.014 * a][id];
      if (relaxed) {
        w = Math.max(
          W * [1.006 + 0.118 * a, 1.56 - 0.552 * a, 1.173 - 0.16 * a][id],
          H *
            aspect *
            [1.02 + 0.12 * a, 1.39 - 0.364 * a, 1.127 - 0.111 * a][id],
        );
        tx = [0.505 + 0.037 * a, 0.414 - 0.102 * a, 0.632 - 0.026 * a][id];
        ty = [0.518, 0.54 + 0.146 * a, 0.5][id];
      }
    }
    let h = w / aspect;
    x = W * tx - fx * w + moveX * W * 0.012;
    y = H * ty - fy * h + moveY * H * 0.008;
    x = clamp(x, W - w - 0.45, portrait || relaxed ? 0 : W * 0.168);
    y = portrait
      ? clamp(
          y,
          Math.min(0, 0.635 * H - h),
          Math.max(0, H * (relaxed ? 0.51 : 0.36) - fy * h),
        )
      : clamp(y, H - h - 0.45, 0);
    c.save();
    c.fillStyle = '#17130f';
    c.fillRect(0, 0, W, H);
    c.drawImage(img, x, y, w, h);
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    if (id === 0) dirtFX(c, s);
    if (id === 2) {
      coastFX(c, s);
      afterDark(c, s, phase);
    }
    c.restore();
    if (id === 0) {
      coat(c, 0, 0, 0, H, [
        [0, '#4627113b'],
        [0.46, '#b5601009'],
        [1, '#290f052a'],
      ]);
    } else if (id === 1) {
      const ox = W * (0.06 + a * 0.85);
      coat(c, ox - W * 0.65, 0, W * 0.87, H * 0.65, [
        [0, '#0e193430'],
        [0.43, '#14223d48'],
        [0.72, '#230d0000'],
        [1, '#37160622'],
      ]);
      c.globalCompositeOperation = 'screen';
      flare(
        c,
        W * (0.96 - 0.08 * a),
        H * 0.03,
        W * 0.64,
        0.72,
        '255,184,99',
        0.43,
      );
      c.globalCompositeOperation = 'source-over';
    } else {
      coat(c, 0, 0, 0, H, [
        [0, '#00304a44'],
        [0.48, '#06314306'],
        [1, '#7d340017'],
      ]);
      c.globalCompositeOperation = 'screen';
      flare(
        c,
        W * (0.84 + 0.1 * a),
        H * 0.32,
        W * 0.4,
        0.74,
        '255,177,87',
        0.24 * (1 - ease(phase / 0.5)),
      );
      c.globalCompositeOperation = 'source-over';
    }
    if (!portrait && !relaxed) {
      const end = clamp(x / W + 0.009, 0.009, 0.22);
      coat(c, 0, 0, W, 0, [
        [0, '#17130f'],
        [end, '#17130f'],
        [end + 0.085, '#17130f90'],
        [end + 0.22, '#17130f1e'],
        [end + 0.34, '#17130f00'],
      ]);
    }
    if (portrait) {
      let end = clamp((h + y) / H - 0.004, 0.48, 0.999);
      if (y > 0) {
        let start = y / H + 0.003;
        coat(c, 0, 0, 0, H, [
          [0, '#16130f'],
          [start, '#16130f'],
          [start + (relaxed ? 0.1 : 0.09), '#16130f00'],
          [1, '#16130f00'],
        ]);
      }
      coat(c, 0, 0, 0, H, [
        [0, '#16130f00'],
        [end - (relaxed ? 0.11 : 0.19), '#16130f00'],
        [end - (relaxed ? 0.046 : 0.075), '#16130f61'],
        [end, '#16130f'],
        [1, '#16130f'],
      ]);
    }
    const vignette = c.createRadialGradient(
      W * 0.53,
      H * 0.47,
      Math.min(W, H) * 0.27,
      W * 0.5,
      H * 0.5,
      0.57 * Math.hypot(W, H),
    );
    strip(vignette, [
      [0, '#0a090200'],
      [0.66, '#0a08051a'],
      [1, '#0a08057c'],
    ]);
    c.fillStyle = vignette;
    c.fillRect(0, 0, W, H);
    c.restore();
  }
  const layer = document.createElement('canvas'),
    ct = layer.getContext('2d', { alpha: false });
  function reveal(id, s, next, q, part, film = false) {
    if (part >= 1) {
      scene(ctx, next, q, film);
      return;
    }
    scene(ctx, id, s, film);
    if (part <= 0) return;
    if (layer.width !== W || layer.height !== H) {
      layer.width = W;
      layer.height = H;
    }
    scene(ct, next, q, film);
    ctx.save();
    ctx.globalAlpha = ease(part);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const r = Math.max(W, H) * 1.8;
    ctx.globalAlpha = (next === 1 ? 0.41 : 0.185) * Math.sin(part * Math.PI);
    ctx.drawImage(
      dust[1],
      W * (0.98 - part) - r * 0.5,
      H * 0.43 - r * 0.4,
      r,
      0.8 * r,
    );
    ctx.restore();
  }
  function trace() {
    const w = track.width,
      h = track.height,
      c = pen;
    c.clearRect(0, 0, w, h);
    const base = h * 0.578;
    const stops = [0.022, 0.48, 0.978];
    const pts = Array.from({ length: 421 }, (_, i) => {
      const u = i / 420;
      const noise =
        0.52 * Math.sin(69 * u) +
        0.16 * Math.cos(134 * u) +
        0.13 * Math.cos(231 * u + 1) +
        0.08 * Math.sin(395 * u);
      let y =
        0.17 * Math.exp(-(((u - 0.17) / 0.08) ** 2)) +
        0.39 * Math.exp(-(((u - 0.448) / 0.083) ** 2)) +
        0.12 * Math.exp(-(((u - 0.564) / 0.052) ** 2)) +
        0.035 * Math.sin(u * 19);
      y +=
        (noise * 0.09 + 0.04 * Math.sin(37 * u)) *
          (1 - ease((u - 0.6) / 0.15)) +
        0.01 * Math.sin(228 * u) * ease((u - 0.64) / 0.18);
      return base - y * h * Math.min(1, Math.sin(u * Math.PI) * 8);
    });
    function stroke(l, r, tint, off = 0) {
      c.beginPath();
      for (let j = Math.round(l * 420); j <= Math.round(r * 420); j++)
        c.lineTo(1 + ((w - 2) * j) / 420, pts[j] + off);
      c.lineWidth = off ? 1 : 2.2;
      c.strokeStyle = tint;
      c.stroke();
    }
    stroke(0, 1, '#fff8e090');
    stroke(0, 1, '#fff8e023', 7);
    stroke(0, 1, '#fff8e015', 13);
    const val = stops[cur];
    stroke(0, val, '#ffc400');
    for (let j = 0; j < 3; j++) {
      let at = Math.round(stops[j] * 420);
      const x = 1 + ((w - 2) * at) / 420,
        y = pts[at],
        active = cur === j;
      c.beginPath();
      c.arc(x, y, active ? 7 : 5.3, 0, tau);
      c.fillStyle = j <= cur ? '#ffc400' : '#fdf9ef';
      c.fill();
      if (active) {
        c.beginPath();
        c.arc(x, y, 12.5, 0, tau);
        c.lineWidth = 2;
        c.strokeStyle = '#ffcb4880';
        c.stroke();
        c.beginPath();
        c.arc(
          x,
          y,
          12.5,
          -Math.PI * 0.5,
          -Math.PI * 0.5 + tau * clamp(t / (manualUntil || LENGTH[cur])),
        );
        c.strokeStyle = '#ffc400';
        c.lineWidth = 2.8;
        c.stroke();
      }
    }
  }
  function paint() {
    if (!started) return;
    if (blend)
      reveal(blend.id, blend.time + blend.p, cur, t, blend.p / blend.dur);
    else scene(ctx, cur, t);
    if (!clean) trace();
  }
  function controls() {
    lightLabel();
    app.classList.toggle('stop', !playing);
    app.classList.toggle('clean', clean);
    $('bcNav').classList.toggle('photo-only', clean && window.scrollY <= 48);
    const en = document.documentElement.lang === 'en';
    const play = playing
      ? en
        ? 'Pause'
        : 'Pausar'
      : en
        ? 'Play'
        : 'Reproducir';
    const eye = clean
      ? en
        ? 'Show text'
        : 'Mostrar textos'
      : en
        ? 'View photos only'
        : 'Ver solo las fotos';
    for (const [id, desc] of [
      ['run', play],
      ['focus', eye],
    ]) {
      $(id).title = desc;
      $(id).setAttribute('aria-label', desc);
    }
    choices.forEach((b, i) =>
      b.setAttribute('aria-current', String(cur === i)),
    );
  }
  function select(i, manual = true) {
    if (!pics[i].naturalWidth || i === cur) return;
    blend =
      (reduce && manual) || (!playing && manual)
        ? null
        : { id: cur, time: t, p: 0, dur: manual ? 0.5 : fade };
    manualUntil = 0;
    if (i === 2) phase = 0;
    lit = false;
    cur = i;
    t = 0;
    controls();
    paint();
    wake();
  }
  function animate(now) {
    frame = 0;
    if (document.hidden || !inView || !started) return;
    const dt = last ? Math.min(0.09, Math.max(0, (now - last) / 1000)) : 0;
    if (last && dt < 1 / 32) {
      wake();
      return;
    }
    last = now;
    if (playing) {
      moveX = mix(moveX, aimX, 0.085);
      moveY = mix(moveY, aimY, 0.085);
      t += dt;
      if (cur === 2 && !manualUntil && !lit && t >= 2.05 && nightReady)
        switchLight(true);
      if (t >= (manualUntil || LENGTH[cur])) select((cur + 1) % 3, false);
    }
    if (cur === 2) phase = clamp(phase + (lit ? dt / 2.55 : -dt / 1.65));
    if (blend) {
      blend.p += dt;
      if (blend.p >= blend.dur) blend = null;
    }
    paint();
    if (playing || blend || (cur === 2 && phase !== (lit ? 1 : 0))) wake();
  }
  function wake() {
    if (!frame && started && inView && !document.hidden)
      frame = requestAnimationFrame(animate);
  }
  function run() {
    playing = !playing;
    if (!playing && blend) blend = null;
    last = 0;
    controls();
    paint();
    wake();
  }
  function focusMode() {
    clean = !clean;
    controls();
    paint();
  }
  app.addEventListener('languagechange', () => {
    controls();
    trace();
  });
  app.addEventListener('restorecaption', () => {
    if (clean) focusMode();
  });
  choices.forEach((b, i) => b.addEventListener('click', () => select(i)));
  $('run').onclick = run;
  $('focus').onclick = focusMode;
  addEventListener('resize', size);
  app.addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
      e.preventDefault();
      select((cur + (e.code === 'ArrowRight' ? 1 : 2)) % 3);
    }

    if (e.code === 'Space' && !e.target.closest('a,button')) {
      e.preventDefault();
      run();
    }
  });
  let swipe = null;
  app.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('button,a')) swipe = [e.clientX, e.clientY];
  });
  app.addEventListener('pointerup', (e) => {
    if (swipe) {
      let dx = e.clientX - swipe[0],
        dy = e.clientY - swipe[1];
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3)
        select((cur + (dx < 0 ? 1 : 2)) % 3);
      else if (clean && Math.abs(dx) < 5 && Math.abs(dy) < 5) focusMode();
    }
    swipe = null;
  });
  track.parentElement.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const box = track.getBoundingClientRect();
    select(clamp(Math.round(((e.clientX - box.left) * 2) / box.width), 0, 2));
  });
  app.addEventListener('pointercancel', () => {
    swipe = null;
  });
  app.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !reduce) {
      aimX = e.clientX / innerWidth - 0.5;
      aimY = e.clientY / innerHeight - 0.5;
    }
  });
  document.addEventListener('visibilitychange', () => {
    last = 0;
    if (!document.hidden) wake();
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && clean) focusMode();
  });
  size();
  controls();
  if ('IntersectionObserver' in window) {
    const visible = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      last = 0;
      if (inView) wake();
    });
    visible.observe(app);
  }
  if ('ResizeObserver' in window) new ResizeObserver(size).observe(app);
  // Keep navigation and the first still usable if a network request fails.
  Promise.allSettled(pics.map((i) => i.decode())).then(() => {
    choices.forEach((b, j) => {
      b.disabled = !pics[j].naturalWidth;
    });
    if (choices.some((b) => b.disabled)) {
      playing = false;
      $('run').hidden = true;
      cur = pics.findIndex((i) => i.naturalWidth);
      if (cur < 0) return;
    }
    started = true;
    size();
    controls();
    app.classList.add('ready');
    enableNight();
    wake();
  });
})();
