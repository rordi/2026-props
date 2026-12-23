(() => {
  "use strict";

  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");
  const backdrop = document.createElement("canvas");
  const goatButton = document.querySelector(".goat");
  const bubble = document.querySelector(".bubble");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const goat = {
    all: document.getElementById("goat-all"),
    head: document.getElementById("head"),
    ear: document.getElementById("ear"),
    eye: document.getElementById("eye"),
    tail: document.getElementById("tail"),
    bell: document.getElementById("bell"),
    legs: ["leg-a", "leg-b", "leg-c", "leg-d"].map((id) => document.getElementById(id)),
    hips: [[96, 136], [110, 136], [166, 134], [178, 134]],
  };

  const TAU = Math.PI * 2;
  const WALK_SECONDS = 4.5;
  const HOP_SECONDS = 0.8;

  let width = 0;
  let height = 0;
  let layers = [];
  let flakes = [];
  let stars = [];
  let sparks = [];
  let frame = 0;
  let last = 0;
  let time = 0;
  let pointer = 0;
  let pan = 0;
  let walk = reducedMotion.matches ? 1 : 0;
  let walkDistance = 0;
  let hopStart = -10;
  let bubbleTimer = 0;

  // Seeded generator, so that the park looks the same on every visit and resize.
  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Wrapped trees ---------- */

  function makeTree(seed, x, size) {
    const rand = random(seed);
    const trunk = 0.2 + rand() * 0.08;
    const rx = 0.27 + rand() * 0.11;
    const ry = (1 - trunk) / 2;
    const cy = -(trunk + ry);
    const count = 12 + Math.floor(rand() * 4);

    // Peaks are the branch tips that push the fabric outwards.
    const peaks = Array.from({ length: count }, (_, i) => {
      const angle = ((i + (rand() - 0.5) * 0.55) / count) * TAU - Math.PI / 2;
      const reach = 0.83 + rand() * 0.27;
      const down = Math.max(0, Math.sin(angle));
      return {
        x: Math.cos(angle) * rx * reach * (1 - 0.55 * down * down),
        y: cy + Math.sin(angle) * ry * reach,
        phase: rand() * TAU,
        // Negative values bulge, positive values hang between two branches.
        sag: -0.09 + rand() * 0.19,
      };
    });

    const branches = peaks
      .filter((p) => p.y < -trunk - 0.08)
      .map((p) => ({
        to: p,
        bendX: p.x * 0.3 + (rand() - 0.5) * 0.14,
        bendY: (p.y - trunk) * 0.5 + (rand() - 0.5) * 0.1,
        twig: [(rand() - 0.5) * 0.2, -rand() * 0.11],
      }));

    const ropes = Array.from({ length: 5 }, (_, i) => {
      const from = Math.floor(rand() * count);
      return {
        from,
        to: (from + 4 + Math.floor(rand() * (count - 7))) % count,
        x: (rand() - 0.5) * rx * 0.8,
        y: cy + (rand() - 0.5) * ry + (i - 2) * 0.05,
      };
    });

    return { x, size, trunk, rx, cy, peaks, branches, ropes, phase: rand() * TAU };
  }

  function drawTree(tree, groundY, offsetX, haze) {
    const h = tree.size * Math.min(height, width * 1.35);
    const baseX = tree.x * width + offsetX;
    const sway = Math.sin(time * 0.7 + tree.phase) * 0.012;
    const at = (x, y) => [baseX + (x + sway * y * y) * h, groundY + y * h];
    const center = at(0, tree.cy);
    const neck = -tree.trunk - 0.03;

    ctx.fillStyle = "rgba(49, 64, 107, 0.22)";
    ctx.beginPath();
    ctx.ellipse(baseX, groundY, h * 0.22, h * 0.022, 0, 0, TAU);
    ctx.fill();

    // Branch skeleton, seen through the translucent fabric.
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(46, 34, 48, 0.9)";
    ctx.lineWidth = h * 0.032;
    ctx.beginPath();
    ctx.moveTo(...at(0, 0));
    ctx.lineTo(...at(0, neck - 0.14));
    ctx.stroke();
    for (const b of tree.branches) {
      const tip = at(b.to.x * 0.93, tree.cy + (b.to.y - tree.cy) * 0.93);
      const bend = at(b.bendX, b.bendY);
      ctx.lineWidth = h * 0.011;
      ctx.beginPath();
      ctx.moveTo(...at(0, neck));
      ctx.quadraticCurveTo(...bend, ...tip);
      ctx.stroke();
      ctx.lineWidth = h * 0.005;
      ctx.beginPath();
      ctx.moveTo(...bend);
      ctx.lineTo(...at(b.bendX + b.twig[0], b.bendY + b.twig[1]));
      ctx.stroke();
    }

    const points = tree.peaks.map((p) => {
      const billow = 1 + Math.sin(time * 1.4 + p.phase) * 0.025;
      return at(p.x * billow, tree.cy + (p.y - tree.cy) * billow);
    });
    const controls = points.map((p, i) => {
      const next = points[(i + 1) % points.length];
      const sag = tree.peaks[i].sag + Math.sin(time * 1.9 + tree.peaks[i].phase) * 0.02;
      const mx = (p[0] + next[0]) / 2;
      const my = (p[1] + next[1]) / 2;
      return [mx + (center[0] - mx) * sag, my + (center[1] - my) * sag];
    });

    const fabric = ctx.createLinearGradient(baseX - tree.rx * h, 0, baseX + tree.rx * h, 0);
    fabric.addColorStop(0, "rgba(255, 232, 214, 0.74)");
    fabric.addColorStop(0.45, "rgba(214, 220, 234, 0.56)");
    fabric.addColorStop(1, "rgba(132, 148, 190, 0.7)");

    const envelope = new Path2D();
    envelope.moveTo(...points[0]);
    points.forEach((_, i) => {
      envelope.quadraticCurveTo(...controls[i], ...points[(i + 1) % points.length]);
    });
    envelope.closePath();
    ctx.fillStyle = fabric;
    ctx.fill(envelope);

    // Folds: flat facets stretched from the core of the crown to each tip.
    const core = at(Math.sin(tree.phase) * 0.07, tree.cy + 0.05);
    points.forEach((p, i) => {
      const glint = Math.sin(time * 0.8 + tree.peaks[i].phase);
      ctx.fillStyle = i % 2
        ? `rgba(255, 252, 246, ${0.14 + glint * 0.09})`
        : `rgba(80, 96, 142, ${0.13 - glint * 0.06})`;
      ctx.beginPath();
      ctx.moveTo(...core);
      ctx.lineTo(...p);
      ctx.quadraticCurveTo(...controls[i], ...points[(i + 1) % points.length]);
      ctx.closePath();
      ctx.fill();
    });
    ctx.strokeStyle = "rgba(255, 250, 240, 0.75)";
    ctx.lineWidth = Math.max(0.8, h * 0.003);
    ctx.stroke(envelope);

    // Wrapped trunk.
    ctx.fillStyle = fabric;
    ctx.beginPath();
    ctx.moveTo(...at(-0.055, 0));
    ctx.quadraticCurveTo(...at(-0.02, neck * 0.5), ...at(-0.038, neck - 0.03));
    ctx.lineTo(...at(0.038, neck - 0.03));
    ctx.quadraticCurveTo(...at(0.02, neck * 0.5), ...at(0.055, 0));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(66, 66, 92, 0.6)";
    ctx.lineWidth = Math.max(0.7, h * 0.0036);
    ctx.beginPath();
    for (const rope of tree.ropes) {
      ctx.moveTo(...points[rope.from]);
      ctx.quadraticCurveTo(...at(rope.x, rope.y), ...points[rope.to]);
    }
    for (let i = 0; i < 3; i++) {
      const y = neck * (0.2 + i * 0.3);
      ctx.moveTo(...at(-0.036, y));
      ctx.lineTo(...at(0.036, y - 0.028));
    }
    ctx.moveTo(...at(-0.05, neck));
    ctx.quadraticCurveTo(...at(0, neck + 0.028), ...at(0.05, neck - 0.008));
    ctx.stroke();

    if (haze) {
      ctx.fillStyle = `rgba(116, 126, 172, ${haze})`;
      ctx.fill(envelope);
    }
  }

  /* ---------- Landscape ---------- */

  function paintBackdrop(scale) {
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const g = backdrop.getContext("2d");
    g.scale(scale, scale);

    const sky = g.createLinearGradient(0, 0, 0, height * 0.72);
    sky.addColorStop(0, "#0b1430");
    sky.addColorStop(0.45, "#263766");
    sky.addColorStop(0.75, "#6d6a99");
    sky.addColorStop(0.9, "#d8948f");
    sky.addColorStop(1, "#f7c58f");
    g.fillStyle = sky;
    g.fillRect(0, 0, width, height);

    const sunX = width * 0.3;
    const sunY = height * 0.645;
    const glow = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(width, height) * 0.4);
    glow.addColorStop(0, "rgba(255, 236, 190, 0.95)");
    glow.addColorStop(0.08, "rgba(255, 206, 140, 0.55)");
    glow.addColorStop(1, "rgba(255, 170, 130, 0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, width, height);

    // The Tuellingen hill behind Riehen.
    g.fillStyle = "#54588a";
    g.beginPath();
    g.moveTo(0, height * 0.66);
    g.bezierCurveTo(width * 0.2, height * 0.64, width * 0.45, height * 0.66, width * 0.65, height * 0.6);
    g.bezierCurveTo(width * 0.8, height * 0.56, width * 0.92, height * 0.6, width, height * 0.59);
    g.lineTo(width, height);
    g.lineTo(0, height);
    g.fill();

    // The long, low museum pavilion with its floating glass roof.
    const w = Math.min(width * 0.72, 620);
    const wall = Math.max(22, height * 0.048);
    const left = width * 0.53 - w / 2;
    const top = height * 0.7 - wall;
    g.fillStyle = "#6d3b46";
    g.fillRect(left, top, w, wall + height * 0.03);
    g.fillStyle = "#ffd896";
    for (let i = 0; i < 13; i++) {
      if (i % 6 !== 0) g.fillRect(left + (i * w) / 13 + 3, top + wall * 0.2, w / 13 - 6, wall * 0.7);
    }
    g.fillStyle = "rgba(214, 226, 255, 0.45)";
    g.fillRect(left - w * 0.04, top - wall * 0.42, w * 1.08, wall * 0.22);
    g.fillStyle = "#e8ecf7";
    g.fillRect(left - w * 0.06, top - wall * 0.2, w * 1.12, Math.max(3, wall * 0.14));
  }

  function snowY(layer, x) {
    return height * layer.ground + Math.sin((x / width) * layer.waves + layer.ground * 9) * height * 0.012;
  }

  function drawSnowfield(layer) {
    const fill = ctx.createLinearGradient(0, height * layer.ground, 0, height);
    fill.addColorStop(0, layer.snow[0]);
    fill.addColorStop(1, layer.snow[1]);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 24; x += 24) ctx.lineTo(x, snowY(layer, x));
    ctx.lineTo(width, height);
    ctx.fill();
  }

  function build() {
    const narrow = width < 640;
    const layer = (ground, waves, depth, haze, snow, trees) => ({ ground, waves, depth, haze, snow, trees });
    layers = [
      layer(0.705, 7, 5, 0.3, ["#b9bcdc", "#a8b2d6"], (narrow
        ? [[0.2, 0.17], [0.55, 0.14], [0.86, 0.18]]
        : [[0.09, 0.19], [0.24, 0.16], [0.4, 0.13], [0.68, 0.15], [0.82, 0.2], [0.95, 0.17]]
      ).map(([x, s], i) => makeTree(11 + i * 7, x, s))),
      layer(0.775, 5, 12, 0.1, ["#d5dbf0", "#b4c2e2"], (narrow
        ? [[0.07, 0.27], [0.4, 0.21], [0.78, 0.25]]
        : [[0.15, 0.31], [0.34, 0.23], [0.56, 0.2], [0.75, 0.29]]
      ).map(([x, s], i) => makeTree(101 + i * 13, x, s))),
      layer(0.86, 4, 24, 0, ["#eef1fc", "#b9c8e6"], (narrow
        ? [[-0.03, 0.34], [1.02, 0.36]]
        : [[0.035, 0.45], [0.965, 0.43]]
      ).map(([x, s], i) => makeTree(211 + i * 17, x, s))),
    ];

    const rand = random(2027);
    stars = Array.from({ length: Math.round(width / 16) }, () => ({
      x: rand() * width,
      y: rand() * height * 0.4,
      r: 0.4 + rand() * 1.1,
      phase: rand() * TAU,
    }));
    flakes = Array.from({ length: Math.min(220, Math.round((width * height) / 7000)) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 0.7 + rand() * 2.1,
      phase: rand() * TAU,
    }));
  }

  /* ---------- Goat ---------- */

  const rotate = (element, degrees, [x, y]) => {
    element.setAttribute("transform", `rotate(${degrees.toFixed(2)} ${x} ${y})`);
  };

  function animateGoat(dt) {
    if (walk < 1 && time > 0.6) walk = Math.min(1, walk + dt / WALK_SECONDS);
    const walking = walk > 0 && walk < 1;
    const remaining = 1 - walk;
    goatButton.style.transform = `translateX(${(walkDistance * remaining * (0.5 + remaining * 0.5)).toFixed(1)}px)`;

    const hop = (time - hopStart) / HOP_SECONDS;
    const hopping = hop >= 0 && hop < 1;
    const lift = hopping ? Math.sin(hop * Math.PI) : 0;
    const step = time * 9;
    const still = reducedMotion.matches;

    goat.legs.forEach((leg, i) => {
      let angle = 0;
      if (walking) angle = Math.sin(step + (i === 1 || i === 2 ? Math.PI : 0)) * 17 * Math.min(1, remaining * 4);
      if (hopping) angle = lift * (i < 2 ? 32 : -30);
      rotate(leg, angle, goat.hips[i]);
    });

    const bob = walking ? -Math.abs(Math.sin(step)) * 3 : 0;
    goat.all.setAttribute("transform", `translate(0 ${(bob - lift * 48).toFixed(1)})`);

    const idle = still ? 0 : 1;
    rotate(goat.head, idle * Math.sin(time * 1.1) * 2.5 - lift * 9, [95, 108]);
    rotate(goat.tail, idle * Math.sin(time * (hopping ? 30 : 5)) * 9, [188, 104]);
    rotate(goat.ear, time % 3.7 < 0.3 ? idle * Math.sin((time % 3.7) * 42) * 14 : 0, [82, 56]);
    rotate(goat.bell, idle * Math.sin(time * (walking || hopping ? 9 : 1.6)) * (walking || hopping ? 16 : 4), [70, 112]);

    const blink = !still && time % 4.3 < 0.14;
    goat.eye.setAttribute("transform", blink ? "translate(0 54) scale(1 0.1)" : "");
  }

  function celebrate() {
    walk = 1;
    bubble.textContent = "Mäh! Happy New Year!";
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.remove("show");
      bubble.textContent = "";
    }, 2200);

    if (reducedMotion.matches) {
      render(0);
      return;
    }
    hopStart = time;
    const box = goatButton.getBoundingClientRect();
    const colors = ["#ffd166", "#ff5a4f", "#fff3c4", "#e63946"];
    for (let i = 0; i < 90; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.8;
      const speed = 120 + Math.random() * 380;
      sparks.push({
        x: box.left + box.width / 2,
        y: box.top + box.height * 0.45,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1 + Math.random() * 0.9,
        color: colors[i % colors.length],
      });
    }
  }

  /* ---------- Render loop ---------- */

  function render(dt) {
    pan += (pointer - pan) * Math.min(1, dt * 3);
    ctx.drawImage(backdrop, 0, 0, width, height);

    ctx.fillStyle = "#fff";
    for (const star of stars) {
      ctx.globalAlpha = 0.45 + Math.sin(time * 1.5 + star.phase) * 0.35;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const layer of layers) {
      drawSnowfield(layer);
      const offset = -pan * layer.depth;
      for (const tree of layer.trees) {
        const x = tree.x * width + offset;
        drawTree(tree, snowY(layer, x) + height * 0.008, offset, layer.haze);
      }
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    for (const flake of flakes) {
      flake.y += (12 + flake.r * 14) * dt;
      flake.x += Math.sin(time * 0.8 + flake.phase) * 10 * dt;
      if (flake.y > height + 4) flake.y = -4;
      ctx.moveTo(flake.x + flake.r, flake.y);
      ctx.arc(flake.x, flake.y, flake.r, 0, TAU);
    }
    ctx.fill();

    sparks = sparks.filter((s) => (s.life -= dt) > 0);
    for (const s of sparks) {
      s.vy += 320 * dt;
      s.vx *= 1 - dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.min(1, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.8, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    animateGoat(dt);
  }

  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    time += dt;
    render(dt);
    frame = requestAnimationFrame(tick);
  }

  function start() {
    cancelAnimationFrame(frame);
    last = 0;
    if (reducedMotion.matches) {
      walk = 1;
      sparks = [];
      render(0);
    } else if (!document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    walkDistance = width - goatButton.parentElement.getBoundingClientRect().left;
    paintBackdrop(scale);
    build();
    if (reducedMotion.matches) render(0);
  }

  goatButton.addEventListener("click", celebrate);
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", (event) => {
    pointer = (event.clientX / width) * 2 - 1;
  });
  document.addEventListener("visibilitychange", start);
  reducedMotion.addEventListener("change", start);

  resize();
  animateGoat(0);
  start();
})();
