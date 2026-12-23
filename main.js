(() => {
  "use strict";

  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");
  const backdrop = document.createElement("canvas");
  const goatButton = document.querySelector(".goat");
  const treeButton = document.querySelector(".fir");
  const snowmanButton = document.querySelector(".snowman");
  const houseButton = document.querySelector(".house");
  const musicButton = document.querySelector(".music");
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

  /* ---------- Christmas tree ---------- */

  // Tiers from bottom to top: [base y, tip y, half width], in tree heights.
  const FIR_TIERS = [
    [-0.1, -0.5, 0.27],
    [-0.31, -0.68, 0.215],
    [-0.51, -0.83, 0.16],
    [-0.69, -0.95, 0.1],
  ];
  const LIGHT_COLORS = ["255, 209, 102", "255, 90, 79", "120, 200, 255", "126, 226, 150"];

  // Lights hang in a shallow garland along the lower part of each tier.
  const lights = FIR_TIERS.flatMap(([base, , half], tier) => {
    const count = 7 - tier;
    return Array.from({ length: count }, (_, i) => {
      const across = (i / (count - 1)) * 2 - 1;
      return {
        x: across * half * 0.76,
        y: base - 0.055 + (1 - across * across) * 0.035,
        color: LIGHT_COLORS[(i + tier) % LIGHT_COLORS.length],
        phase: ((i * 5 + tier * 3) % 8) / 8 * TAU,
      };
    });
  });

  const FLASH_SECONDS = 4;
  let flashUntil = 0;

  // Size and position of the tree, shared by the drawing and its click target.
  function treeBox() {
    const narrow = width < 640;
    return {
      h: height * (narrow ? 0.21 : 0.35),
      x: width * (narrow ? 0.28 : 0.315),
      y: height * (narrow ? 0.825 : 0.905),
    };
  }

  function placeTarget(button, { h, x, y }, halfWidth, tall) {
    // No flashing or jumping for visitors who have asked for reduced motion.
    button.hidden = reducedMotion.matches;
    Object.assign(button.style, {
      left: `${x - h * halfWidth}px`,
      top: `${y - h * tall}px`,
      width: `${h * halfWidth * 2}px`,
      height: `${h * tall}px`,
    });
  }

  function placeTargets() {
    placeTarget(treeButton, treeBox(), 0.28, 1.02);
    placeTarget(snowmanButton, snowmanBox(), 0.3, 1.1);

    // Switching a light is not motion, so the house always stays clickable.
    const { scale, cx, ground } = wenkenhofBox();
    const [left, right] = width < 640 ? [-218, 200] : [-258, 280];
    houseButton.hidden = false;
    Object.assign(houseButton.style, {
      left: `${cx + left * scale}px`,
      top: `${ground - 170 * scale}px`,
      width: `${(right - left) * scale}px`,
      height: `${170 * scale}px`,
    });
  }

  function flashLights() {
    flashUntil = time + FLASH_SECONDS;
    for (const light of lights) light.next = 0;
  }

  function drawChristmasTree(offsetX) {
    const box = treeBox();
    const h = box.h;
    const baseX = box.x + offsetX;
    const baseY = box.y;
    treeButton.style.transform = `translateX(${offsetX.toFixed(1)}px)`;
    const sway = Math.sin(time * 0.8) * 0.006;
    const at = (x, y) => [baseX + (x + sway * y * y) * h, baseY + y * h];

    ctx.fillStyle = "rgba(49, 64, 107, 0.25)";
    ctx.beginPath();
    ctx.ellipse(baseX, baseY, h * 0.25, h * 0.025, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#5b3d2e";
    ctx.fillRect(baseX - h * 0.03, baseY - h * 0.14, h * 0.06, h * 0.14);

    FIR_TIERS.forEach(([base, tip, half], i) => {
      const top = at(0, tip);
      ctx.fillStyle = i % 2 ? "#2a6149" : "#235540";
      ctx.beginPath();
      ctx.moveTo(...top);
      ctx.quadraticCurveTo(...at(half * 0.4, (base + tip) / 2), ...at(half, base));
      ctx.quadraticCurveTo(...at(0, base + 0.06), ...at(-half, base));
      ctx.quadraticCurveTo(...at(-half * 0.4, (base + tip) / 2), ...top);
      ctx.fill();
      // Snow resting on both ends of the boughs.
      ctx.strokeStyle = "rgba(238, 242, 251, 0.9)";
      ctx.lineWidth = h * 0.014;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(...at(side * half * 0.97, base - 0.006));
        ctx.quadraticCurveTo(...at(side * half * 0.72, base - 0.05), ...at(side * half * 0.5, base - 0.13));
      }
      ctx.stroke();
    });

    // Each bulb blinks slowly on its own beat; all stay lit without motion.
    // After a click they switch at random for a few seconds.
    const flashing = time < flashUntil;
    for (const light of lights) {
      const pulse = 0.5 + Math.sin(time * 3.2 + light.phase) * 0.5;
      let on = reducedMotion.matches ? 1 : 0.15 + 0.85 * pulse * pulse;
      if (flashing && !reducedMotion.matches) {
        if (time >= light.next) {
          light.lit = Math.random() < 0.5;
          // At least 0.17 s per state, so no bulb flashes over 3 times a second.
          light.next = time + 0.17 + Math.random() * 0.2;
        }
        on = light.lit ? 1 : 0.05;
      }
      const [x, y] = at(light.x, light.y);
      const radius = h * 0.045;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(${light.color}, ${0.75 * on})`);
      glow.addColorStop(1, `rgba(${light.color}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.fillStyle = `rgba(${light.color}, ${0.4 + 0.6 * on})`;
      ctx.beginPath();
      ctx.arc(x, y, h * 0.012, 0, TAU);
      ctx.fill();
    }

    const [starX, starY] = at(0, -0.97);
    ctx.fillStyle = "#ffd977";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = h * (i % 2 ? 0.018 : 0.043);
      const angle = (i / 10) * TAU - Math.PI / 2;
      ctx.lineTo(starX + Math.cos(angle) * r, starY + Math.sin(angle) * r);
    }
    ctx.fill();
  }

  /* ---------- Snowman ---------- */

  const RISE_SECONDS = 0.4;
  const FALL_SECONDS = 0.25;
  let snowmanStart = -10;

  function snowmanBox() {
    const narrow = width < 640;
    return {
      h: height * (narrow ? 0.125 : 0.185),
      x: width * (narrow ? 0.115 : 0.195),
      y: height * (narrow ? 0.835 : 0.915),
    };
  }

  function stretchSnowman() {
    if (time - snowmanStart > RISE_SECONDS + FALL_SECONDS) snowmanStart = time;
  }

  // 1 is fully stretched, 0 is at rest and negative values are squashed.
  function snowmanStretch() {
    if (reducedMotion.matches) return 0;
    const t = time - snowmanStart;
    if (t < RISE_SECONDS) return Math.sin((t / RISE_SECONDS) * (Math.PI / 2));
    const falling = t - RISE_SECONDS;
    if (falling < FALL_SECONDS) return 1 - (falling / FALL_SECONDS) ** 2;
    const landed = falling - FALL_SECONDS;
    return landed < 1.4 ? -0.6 * Math.exp(-5 * landed) * Math.sin(landed * 14) : 0;
  }

  function drawSnowman(offsetX) {
    const box = snowmanBox();
    const h = box.h;
    const baseX = box.x + offsetX;
    const baseY = box.y;
    snowmanButton.style.transform = `translateX(${offsetX.toFixed(1)}px)`;
    const stretch = snowmanStretch();
    const gap = Math.max(0, stretch) * h * 0.13;
    const still = reducedMotion.matches;
    const wave = still ? 0 : Math.sin(time * 2.1) * 0.18;
    const flutter = still ? 0 : Math.sin(time * 2.8) * 0.015;

    // Ground shadow.
    ctx.fillStyle = "rgba(49, 64, 107, 0.25)";
    ctx.beginPath();
    ctx.ellipse(baseX, baseY, h * 0.27, h * 0.036, 0, 0, TAU);
    ctx.fill();

    // Stretch from the ground up, getting thinner when tall and wider when squashed.
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.scale(1 - stretch * 0.14, 1 + stretch * 0.32);
    ctx.translate(-baseX, -baseY);

    // Helper to draw a snow sphere lit warmly from the left and shaded cool on the right.
    const snowball = (cx, cy, r) => {
      const grad = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.25, r * 0.1, cx, cy, r * 1.15);
      grad.addColorStop(0, "#fffdf8");
      grad.addColorStop(0.65, "#e6ecf9");
      grad.addColorStop(1, "#b4c3e2");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
    };

    const r1 = h * 0.24;
    const r2 = h * 0.18;
    const r3 = h * 0.13;
    const y1 = baseY - r1 * 0.9;
    const y2 = y1 - r1 * 0.82 - r2 * 0.72 - gap;
    const y3 = y2 - r2 * 0.84 - r3 * 0.68 - gap;

    // Twig arms (behind torso edge).
    ctx.strokeStyle = "#5b3d2e";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.5, h * 0.022);
    // Left arm angled slightly down.
    ctx.beginPath();
    ctx.moveTo(baseX - r2 * 0.85, y2 - r2 * 0.1);
    ctx.lineTo(baseX - r2 * 2.05, y2 - r2 * 0.55);
    ctx.moveTo(baseX - r2 * 1.65, y2 - r2 * 0.4);
    ctx.lineTo(baseX - r2 * 1.9, y2 - r2 * 0.85);
    ctx.moveTo(baseX - r2 * 1.75, y2 - r2 * 0.44);
    ctx.lineTo(baseX - r2 * 2.2, y2 - r2 * 0.32);
    ctx.stroke();

    // Right arm waving gently toward the Christmas tree.
    ctx.save();
    ctx.translate(baseX + r2 * 0.85, y2 - r2 * 0.1);
    ctx.rotate(-0.35 + wave);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(r2 * 1.25, -r2 * 0.45);
    ctx.moveTo(r2 * 0.85, -r2 * 0.3);
    ctx.lineTo(r2 * 1.15, -r2 * 0.78);
    ctx.moveTo(r2 * 0.95, -r2 * 0.34);
    ctx.lineTo(r2 * 1.38, -r2 * 0.18);
    ctx.stroke();
    ctx.restore();

    // Three stacked snowballs.
    snowball(baseX, y1, r1);
    snowball(baseX, y2, r2);
    snowball(baseX, y3, r3);

    // Coal buttons.
    ctx.fillStyle = "#22283d";
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(baseX + h * 0.015, y2 + i * r2 * 0.42, h * 0.018, 0, TAU);
      ctx.fill();
    }

    // Scarf around the neck with a fluttering tail.
    const neckY = y2 - r2 * 0.82;
    ctx.fillStyle = "#c62f36";
    ctx.beginPath();
    ctx.moveTo(baseX + r3 * 0.3, neckY + h * 0.01);
    ctx.quadraticCurveTo(
      baseX + r3 * 0.7 + flutter * h,
      neckY + h * 0.1,
      baseX + r3 * 0.95 + flutter * h * 1.6,
      neckY + h * 0.18
    );
    ctx.lineTo(baseX + r3 * 0.42 + flutter * h * 1.6, neckY + h * 0.2);
    ctx.quadraticCurveTo(
      baseX + r3 * 0.28 + flutter * h,
      neckY + h * 0.1,
      baseX + r3 * 0.02,
      neckY + h * 0.02
    );
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#f4d58a";
    ctx.lineWidth = Math.max(1, h * 0.014);
    ctx.beginPath();
    ctx.moveTo(baseX + r3 * 0.46 + flutter * h * 1.4, neckY + h * 0.15);
    ctx.lineTo(baseX + r3 * 0.88 + flutter * h * 1.4, neckY + h * 0.13);
    ctx.stroke();

    ctx.fillStyle = "#c62f36";
    ctx.beginPath();
    ctx.roundRect(baseX - r3 * 0.95, neckY - h * 0.028, r3 * 1.9, h * 0.062, h * 0.025);
    ctx.fill();

    // Coal eyes and smile.
    ctx.fillStyle = "#22283d";
    ctx.beginPath();
    ctx.arc(baseX - r3 * 0.28, y3 - r3 * 0.2, h * 0.015, 0, TAU);
    ctx.arc(baseX + r3 * 0.38, y3 - r3 * 0.2, h * 0.015, 0, TAU);
    ctx.fill();
    for (let i = -2; i <= 2; i++) {
      const a = 0.25 + (i + 2) * 0.13;
      ctx.beginPath();
      ctx.arc(
        baseX + r3 * 0.08 + Math.cos(a * Math.PI) * r3 * 0.42,
        y3 + r3 * 0.08 + Math.sin(a * Math.PI) * r3 * 0.34,
        h * 0.009,
        0,
        TAU
      );
      ctx.fill();
    }

    // Carrot nose pointing right toward the tree.
    ctx.fillStyle = "#e87a2e";
    ctx.beginPath();
    ctx.moveTo(baseX + r3 * 0.06, y3 - r3 * 0.05);
    ctx.lineTo(baseX + r3 * 1.15, y3 + r3 * 0.04);
    ctx.lineTo(baseX + r3 * 0.06, y3 + r3 * 0.14);
    ctx.closePath();
    ctx.fill();

    // Slightly tilted top hat with red band and snow dusting.
    ctx.save();
    ctx.translate(baseX - r3 * 0.08, y3 - r3 * 0.88);
    ctx.rotate(-0.12);
    ctx.fillStyle = "#22283d";
    ctx.beginPath();
    ctx.roundRect(-r3 * 1.15, -h * 0.018, r3 * 2.3, h * 0.042, h * 0.016);
    ctx.fill();
    ctx.fillRect(-r3 * 0.72, -h * 0.17, r3 * 1.44, h * 0.155);
    ctx.fillStyle = "#c62f36";
    ctx.fillRect(-r3 * 0.72, -h * 0.052, r3 * 1.44, h * 0.034);
    ctx.fillStyle = "#eef2fb";
    ctx.beginPath();
    ctx.roundRect(-r3 * 0.74, -h * 0.18, r3 * 1.48, h * 0.028, h * 0.014);
    ctx.fill();
    ctx.restore();
    ctx.restore();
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

    // The estate gets its own transparent layer, so that tinting it cannot
    // touch the sky or the hill behind it.
    const estate = document.createElement("canvas");
    estate.width = backdrop.width;
    estate.height = backdrop.height;
    const e = estate.getContext("2d");
    e.scale(scale, scale);
    drawWenkenhof(e);

    // Dusk wash so the cream walls sit in the blue hour.
    e.globalCompositeOperation = "source-atop";
    e.fillStyle = "rgba(90, 100, 150, 0.16)";
    e.fillRect(0, 0, width, height);

    g.drawImage(estate, 0, 0, width, height);
  }

  /* ---------- Alter Wenkenhof ---------- */

  // Lit state of every window, in drawing order.
  const windowLights = [];

  function wenkenhofBox() {
    return {
      scale: Math.min(width / 1100, height / 900, 1.05),
      cx: width * (width < 640 ? 0.5 : 0.52),
      ground: height * 0.72,
    };
  }

  function switchWindows() {
    // The right-hand house is drawn last and never covered, so flipping one
    // of its windows guarantees a visible change on every click.
    const certain = windowLights.length - 1 - Math.floor(Math.random() * 4);
    windowLights.forEach((lit, i) => {
      if (i === certain || Math.random() < 0.3) windowLights[i] = !lit;
    });
    paintBackdrop(canvas.width / width);
    if (reducedMotion.matches) render(0);
  }

  function drawWenkenhof(g) {
    const narrow = width < 640;
    const { scale, cx, ground } = wenkenhofBox();
    let windowIndex = 0;
    const u = (n) => n * scale;

    // Dusk-tinted palette from the entrance photo.
    const wall = "#e8dfd4";
    const wallDeep = "#d4c8bb";
    const stone = "#d4a69a";
    const stoneDeep = "#b8867a";
    const shutter = "#8faf9a";
    const shutterDeep = "#6f8f7a";
    const tile = "#6a5246";
    const tileLit = "#8a6a58";
    const snow = "#eef2fb";
    const light = "#ffd896";
    const iron = "#2a2a32";

    const hipRoof = (x, y, w, h, peak = 0.5) => {
      g.fillStyle = tile;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w * peak, y - h);
      g.lineTo(x + w, y);
      g.closePath();
      g.fill();
      // Snow cap with tile peeking through at the ridge.
      g.fillStyle = snow;
      g.beginPath();
      g.moveTo(x + w * 0.04, y - h * 0.08);
      g.lineTo(x + w * peak, y - h);
      g.lineTo(x + w * 0.96, y - h * 0.08);
      g.quadraticCurveTo(x + w * peak, y - h * 0.55, x + w * 0.04, y - h * 0.08);
      g.fill();
      g.strokeStyle = tileLit;
      g.lineWidth = Math.max(1, u(1.2));
      g.beginPath();
      g.moveTo(x + w * peak, y - h);
      g.lineTo(x + w * 0.18, y - h * 0.12);
      g.moveTo(x + w * peak, y - h);
      g.lineTo(x + w * 0.82, y - h * 0.12);
      g.stroke();
    };

    const windowWithShutters = (x, y, w, h, lit = true) => {
      const sw = w * 0.38;
      g.fillStyle = shutter;
      g.fillRect(x - sw - 1, y, sw, h);
      g.fillRect(x + w + 1, y, sw, h);
      g.fillStyle = shutterDeep;
      for (let i = 1; i < 5; i++) {
        const ly = y + (i * h) / 5;
        g.fillRect(x - sw, ly, sw - 1, 1);
        g.fillRect(x + w + 2, ly, sw - 1, 1);
      }
      const index = windowIndex++;
      windowLights[index] ??= lit;
      g.fillStyle = windowLights[index] ? light : "#3a4568";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#f5f0ea";
      g.lineWidth = Math.max(1, u(1.4));
      g.strokeRect(x, y, w, h);
      g.beginPath();
      g.moveTo(x + w / 2, y);
      g.lineTo(x + w / 2, y + h);
      g.moveTo(x, y + h / 2);
      g.lineTo(x + w, y + h / 2);
      g.stroke();
    };

    const pillar = (x, y, w, h) => {
      g.fillStyle = stone;
      g.fillRect(x, y - h, w, h);
      g.fillStyle = stoneDeep;
      g.fillRect(x + w * 0.08, y - h, w * 0.12, h);
      g.fillStyle = snow;
      g.fillRect(x - u(2), y - h - u(4), w + u(4), u(6));
      // Metal urn finial.
      g.fillStyle = iron;
      g.beginPath();
      g.ellipse(x + w / 2, y - h - u(10), w * 0.28, u(7), 0, 0, TAU);
      g.fill();
      g.fillRect(x + w / 2 - u(1.5), y - h - u(22), u(3), u(12));
      g.beginPath();
      g.ellipse(x + w / 2, y - h - u(24), w * 0.18, u(4), 0, 0, TAU);
      g.fill();
    };

    // Rear courtyard wing, seen through the gate.
    {
      const rx = cx - u(40);
      const ry = ground - u(78);
      const rw = u(narrow ? 110 : 150);
      const rh = u(48);
      g.fillStyle = wallDeep;
      g.fillRect(rx, ry, rw, rh);
      hipRoof(rx - u(6), ry, rw + u(12), u(28));
      for (let i = 0; i < 3; i++) {
        windowWithShutters(rx + u(18) + i * u(42), ry + u(14), u(14), u(18), i !== 1);
      }
      // Tiny dormers on the rear roof.
      for (let i = 0; i < 2; i++) {
        const dx = rx + u(40) + i * u(50);
        g.fillStyle = wall;
        g.beginPath();
        g.moveTo(dx, ry - u(8));
        g.lineTo(dx + u(10), ry - u(22));
        g.lineTo(dx + u(20), ry - u(8));
        g.fill();
        g.fillStyle = snow;
        g.beginPath();
        g.moveTo(dx - u(2), ry - u(8));
        g.lineTo(dx + u(10), ry - u(24));
        g.lineTo(dx + u(22), ry - u(8));
        g.fill();
      }
    }

    // Connecting wing between the pavilion and the gate.
    if (!narrow) {
      const wx = cx - u(95);
      const wy = ground - u(70);
      const ww = u(90);
      const wh = u(52);
      g.fillStyle = wall;
      g.fillRect(wx, wy, ww, wh);
      hipRoof(wx - u(4), wy, ww + u(8), u(22), 0.45);
      windowWithShutters(wx + u(16), wy + u(12), u(12), u(16));
      windowWithShutters(wx + u(52), wy + u(12), u(12), u(16));
      // Climbing trellis.
      g.strokeStyle = "rgba(90, 110, 80, 0.55)";
      g.lineWidth = Math.max(1, u(1.2));
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(wx + u(8) + i * u(20), wy + wh);
        g.lineTo(wx + u(8) + i * u(20), wy + u(8));
        g.stroke();
      }
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(wx + u(6), wy + u(16) + i * u(12));
        g.lineTo(wx + ww - u(6), wy + u(16) + i * u(12));
        g.stroke();
      }
      g.fillStyle = "#5a7058";
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        g.ellipse(wx + u(14) + (i % 4) * u(18), wy + u(20) + Math.floor(i / 4) * u(16), u(5), u(7), 0, 0, TAU);
        g.fill();
      }
    }

    // Main pavilion (left): arcade, balcony, dormer, weathervane.
    {
      const px = cx - u(narrow ? 210 : 250);
      const py = ground - u(118);
      const pw = u(narrow ? 145 : 168);
      const ph = u(118);

      g.fillStyle = wall;
      g.fillRect(px, py, pw, ph);
      // Side return, slightly darker for depth.
      g.fillStyle = wallDeep;
      g.fillRect(px + pw, py + u(8), u(18), ph - u(8));
      hipRoof(px - u(8), py, pw + u(34), u(52), 0.48);

      // Sandstone arcade with three arches.
      const arcadeY = py + u(62);
      const arcadeH = ph - u(62);
      g.fillStyle = stone;
      g.fillRect(px + u(8), arcadeY, pw - u(16), arcadeH);
      const archW = (pw - u(28)) / 3;
      for (let i = 0; i < 3; i++) {
        const ax = px + u(14) + i * archW;
        g.fillStyle = light;
        g.beginPath();
        g.moveTo(ax + u(4), arcadeY + arcadeH);
        g.lineTo(ax + u(4), arcadeY + u(18));
        g.arc(ax + archW / 2, arcadeY + u(18), archW / 2 - u(4), Math.PI, 0);
        g.lineTo(ax + archW - u(4), arcadeY + arcadeH);
        g.fill();
        g.fillStyle = stoneDeep;
        g.fillRect(ax + archW - u(5), arcadeY + u(4), u(6), arcadeH - u(4));
      }
      g.fillStyle = stoneDeep;
      g.fillRect(px + u(8), arcadeY, u(6), arcadeH);

      // Upper windows and balcony.
      windowWithShutters(px + u(22), py + u(18), u(18), u(28));
      windowWithShutters(px + u(72), py + u(18), u(18), u(28));
      windowWithShutters(px + u(122), py + u(18), u(18), u(28));
      const bx = px + u(62);
      const by = py + u(50);
      g.fillStyle = wallDeep;
      g.fillRect(bx, by, u(40), u(8));
      g.strokeStyle = iron;
      g.lineWidth = Math.max(1, u(1.5));
      g.strokeRect(bx, by - u(10), u(40), u(12));
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(bx + u(4) + i * u(8), by + u(2));
        g.lineTo(bx + u(4) + i * u(8), by - u(10));
        g.stroke();
      }

      // Eyebrow dormer and weathervane.
      const dx = px + pw * 0.48;
      g.fillStyle = wall;
      g.beginPath();
      g.arc(dx, py - u(4), u(14), Math.PI, 0);
      g.fill();
      g.fillStyle = snow;
      g.beginPath();
      g.arc(dx, py - u(4), u(16), Math.PI, 0);
      g.fill();
      g.fillStyle = light;
      g.beginPath();
      g.arc(dx, py - u(2), u(7), Math.PI, 0);
      g.lineTo(dx + u(7), py + u(4));
      g.lineTo(dx - u(7), py + u(4));
      g.fill();
      g.strokeStyle = iron;
      g.lineWidth = Math.max(1, u(1.3));
      g.beginPath();
      g.moveTo(dx, py - u(20));
      g.lineTo(dx, py - u(42));
      g.moveTo(dx - u(10), py - u(34));
      g.lineTo(dx + u(10), py - u(34));
      g.moveTo(dx, py - u(42));
      g.lineTo(dx + u(8), py - u(38));
      g.stroke();
    }

    // Right-hand house.
    {
      const rx = cx + u(narrow ? 55 : 70);
      const ry = ground - u(100);
      const rw = u(narrow ? 130 : 200);
      const rh = u(100);
      g.fillStyle = wall;
      g.fillRect(rx, ry, rw, rh);
      hipRoof(rx - u(6), ry, rw + u(18), u(42), 0.55);
      // Chimney.
      g.fillStyle = stoneDeep;
      g.fillRect(rx + rw * 0.72, ry - u(48), u(14), u(28));
      g.fillStyle = snow;
      g.fillRect(rx + rw * 0.72 - u(2), ry - u(50), u(18), u(5));
      const winCount = narrow ? 2 : 4;
      for (let i = 0; i < winCount; i++) {
        windowWithShutters(rx + u(18) + i * u(46), ry + u(18), u(14), u(24), i % 2 === 0);
        windowWithShutters(rx + u(18) + i * u(46), ry + u(56), u(14), u(24), i !== 1);
      }
    }

    // Cobblestone drive leading toward the viewer.
    {
      const drive = g.createLinearGradient(cx, ground - u(20), cx, ground + u(70));
      drive.addColorStop(0, "#9a9aab");
      drive.addColorStop(1, "#b8bccf");
      g.fillStyle = drive;
      g.beginPath();
      g.moveTo(cx - u(48), ground - u(4));
      g.lineTo(cx + u(48), ground - u(4));
      g.lineTo(cx + u(110), ground + u(72));
      g.lineTo(cx - u(110), ground + u(72));
      g.closePath();
      g.fill();
      g.fillStyle = "rgba(70, 72, 90, 0.22)";
      for (let row = 0; row < 7; row++) {
        const y = ground + u(4) + row * u(9);
        const spread = u(42) + row * u(8);
        for (let i = -4; i <= 4; i++) {
          g.beginPath();
          g.ellipse(cx + i * (spread / 4) + (row % 2) * u(4), y, u(3.5), u(2.2), 0, 0, TAU);
          g.fill();
        }
      }
    }

    // Gate pillars and pale iron gate.
    {
      const gateY = ground - u(2);
      const gap = u(52);
      pillar(cx - gap / 2 - u(16), gateY, u(16), u(58));
      pillar(cx + gap / 2, gateY, u(16), u(58));
      g.strokeStyle = "#d8dce8";
      g.lineWidth = Math.max(1.2, u(1.6));
      for (let i = 0; i < 6; i++) {
        const x = cx - gap / 2 + u(4) + i * ((gap - u(8)) / 5);
        g.beginPath();
        g.moveTo(x, gateY - u(4));
        g.lineTo(x, gateY - u(48));
        g.stroke();
      }
      g.beginPath();
      g.moveTo(cx - gap / 2 + u(2), gateY - u(14));
      g.lineTo(cx + gap / 2 - u(2), gateY - u(14));
      g.moveTo(cx - gap / 2 + u(2), gateY - u(36));
      g.lineTo(cx + gap / 2 - u(2), gateY - u(36));
      g.stroke();
    }

    // Clipped hedge curving along the drive.
    {
      g.fillStyle = "#3f5a48";
      g.beginPath();
      g.moveTo(cx - u(200), ground + u(8));
      g.quadraticCurveTo(cx - u(130), ground - u(18), cx - u(70), ground + u(2));
      g.quadraticCurveTo(cx - u(100), ground + u(18), cx - u(200), ground + u(22));
      g.fill();
      g.beginPath();
      g.moveTo(cx + u(70), ground + u(2));
      g.quadraticCurveTo(cx + u(150), ground - u(16), cx + u(240), ground + u(10));
      g.quadraticCurveTo(cx + u(160), ground + u(24), cx + u(70), ground + u(20));
      g.fill();
      g.fillStyle = snow;
      g.beginPath();
      g.moveTo(cx - u(196), ground + u(4));
      g.quadraticCurveTo(cx - u(130), ground - u(22), cx - u(74), ground - u(2));
      g.quadraticCurveTo(cx - u(130), ground - u(6), cx - u(196), ground + u(4));
      g.fill();
      g.beginPath();
      g.moveTo(cx + u(74), ground - u(2));
      g.quadraticCurveTo(cx + u(150), ground - u(20), cx + u(234), ground + u(6));
      g.quadraticCurveTo(cx + u(150), ground - u(4), cx + u(74), ground - u(2));
      g.fill();
    }

    // A narrower layout draws fewer windows, so forget any surplus.
    windowLights.length = windowIndex;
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
    // Trees frame the Wenkenhof; the centre of the park stays clear.
    layers = [
      layer(0.705, 7, 5, 0.3, ["#b9bcdc", "#a8b2d6"], (narrow
        ? [[0.08, 0.16], [0.92, 0.17]]
        : [[0.05, 0.18], [0.16, 0.14], [0.84, 0.15], [0.96, 0.18]]
      ).map(([x, s], i) => makeTree(11 + i * 7, x, s))),
      layer(0.775, 5, 12, 0.1, ["#d5dbf0", "#b4c2e2"], (narrow
        ? [[0.0, 0.26], [1.0, 0.24]]
        : [[0.1, 0.3], [0.22, 0.22], [0.8, 0.24], [0.92, 0.28]]
      ).map(([x, s], i) => makeTree(101 + i * 13, x, s))),
      layer(0.86, 4, 24, 0, ["#eef1fc", "#b9c8e6"], (narrow
        ? [[-0.05, 0.34], [1.05, 0.36]]
        : [[0.02, 0.44], [0.98, 0.42]]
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

  let audio = null;
  let bleatEnd = 0;

  // Browsers only allow sound after a click, so this is first called from one.
  function openAudio() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    audio = audio || new Context();
    if (audio.state !== "running") audio.resume().catch(() => {});
    return audio;
  }

  // A goat's "Mäh", synthesised so that no sound file is needed.
  function bleat() {
    if (!openAudio()) return;

    const start = audio.currentTime + 0.02;
    if (start < bleatEnd) return;
    const length = 0.95;
    bleatEnd = start + length;

    // Vocal cords: a buzzy tone that rises a little, then falls.
    const voice = audio.createOscillator();
    voice.type = "sawtooth";
    voice.frequency.setValueAtTime(330, start);
    voice.frequency.linearRampToValueAtTime(390, start + 0.2);
    voice.frequency.linearRampToValueAtTime(290, start + length);

    // The quaver that makes it a bleat: pitch and loudness wobble together.
    const quaver = audio.createOscillator();
    quaver.frequency.value = 11;
    const pitchDepth = audio.createGain();
    pitchDepth.gain.value = 24;
    quaver.connect(pitchDepth).connect(voice.frequency);
    const tremolo = audio.createGain();
    tremolo.gain.value = 0.65;
    const loudnessDepth = audio.createGain();
    loudnessDepth.gain.value = 0.35;
    quaver.connect(loudnessDepth).connect(tremolo.gain);

    // Resonances of an open "ä", plus a little of the raw tone for the hum.
    for (const [frequency, q, level] of [[750, 5, 1], [1650, 8, 0.7], [2700, 10, 0.4]]) {
      const formant = audio.createBiquadFilter();
      formant.type = "bandpass";
      formant.frequency.value = frequency;
      formant.Q.value = q;
      const gain = audio.createGain();
      gain.gain.value = level;
      voice.connect(formant).connect(gain).connect(tremolo);
    }
    const hum = audio.createGain();
    hum.gain.value = 0.12;
    voice.connect(hum).connect(tremolo);

    // Lips closed for the "M", then open.
    const mouth = audio.createBiquadFilter();
    mouth.type = "lowpass";
    mouth.frequency.setValueAtTime(400, start);
    mouth.frequency.setValueAtTime(400, start + 0.09);
    mouth.frequency.exponentialRampToValueAtTime(5000, start + 0.18);

    const volume = audio.createGain();
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.6, start + 0.06);
    volume.gain.setValueAtTime(0.6, start + length - 0.3);
    volume.gain.linearRampToValueAtTime(0, start + length);
    tremolo.connect(mouth).connect(volume).connect(audio.destination);

    for (const oscillator of [voice, quaver]) {
      oscillator.start(start);
      oscillator.stop(start + length);
    }
  }

  function celebrate(clicked) {
    if (clicked) bleat();
    walk = 1;
    // Only announce the bubble to screen readers when the visitor asked for it.
    bubble.setAttribute("aria-live", clicked ? "polite" : "off");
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

  /* ---------- Music ---------- */

  // An original slow waltz for music box. Notes are MIDI numbers.
  const BEAT = 0.64;
  const LOOKAHEAD = 1.5;
  const MUSIC_VOLUME = 0.5;
  const F = [41, 57, 60];
  const AM = [45, 60, 64];
  const BB = [46, 58, 62];
  const C = [48, 58, 64];
  const DM = [50, 57, 65];
  // Each bar: its chord, then the melody as [note, beats].
  const WALTZ = [
    [F, [81, 2], [79, 1]],
    [DM, [77, 2], [81, 1]],
    [BB, [74, 2], [77, 1]],
    [C, [79, 3]],
    [F, [84, 2], [81, 1]],
    [AM, [79, 2], [76, 1]],
    [BB, [77, 1], [74, 1], [77, 1]],
    [C, [76, 3]],
    [DM, [77, 1], [81, 1], [86, 1]],
    [BB, [86, 2], [82, 1]],
    [F, [84, 2], [81, 1]],
    [C, [79, 3]],
    [BB, [74, 1], [77, 1], [82, 1]],
    [C, [79, 2], [76, 1]],
    [F, [77, 3]],
    [F],
  ];

  let musicOn = false;
  let musicVolume = null;
  let musicTimer = 0;
  let nextBar = 0;
  let nextBarTime = 0;

  // A soft bell: a pure tone with two quickly fading overtones.
  function playNote(note, start, loudness, ring) {
    const pitch = 440 * 2 ** ((note - 69) / 12);
    for (const [multiple, level, fade] of [[1, 1, 1], [2, 0.22, 0.5], [4, 0.07, 0.2]]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const end = start + ring * fade;
      tone.frequency.value = pitch * multiple;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loudness * level, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      tone.connect(gain).connect(musicVolume);
      tone.start(start);
      tone.stop(end);
    }
  }

  function scheduleMusic() {
    while (nextBarTime < audio.currentTime + LOOKAHEAD) {
      const [chord, ...melody] = WALTZ[nextBar];
      chord.forEach((note, beat) => {
        playNote(note, nextBarTime + beat * BEAT, beat ? 0.07 : 0.13, 2.2);
      });
      let beat = 0;
      for (const [note, beats] of melody) {
        playNote(note, nextBarTime + beat * BEAT, 0.2, 1.4 + beats * 0.5);
        beat += beats;
      }
      nextBar = (nextBar + 1) % WALTZ.length;
      nextBarTime += 3 * BEAT;
    }
  }

  function setMusic(on) {
    if (on === musicOn || !openAudio()) return;
    if (!musicVolume) {
      musicVolume = audio.createGain();
      musicVolume.gain.value = 0;
      musicVolume.connect(audio.destination);
      // A quiet echo gives the music box some winter air.
      const echo = audio.createDelay(1);
      echo.delayTime.value = BEAT / 2;
      const repeat = audio.createGain();
      repeat.gain.value = 0.28;
      musicVolume.connect(echo).connect(repeat).connect(echo);
      repeat.connect(audio.destination);
    }
    musicOn = on;
    musicButton.setAttribute("aria-pressed", String(on));
    clearInterval(musicTimer);
    musicVolume.gain.cancelScheduledValues(audio.currentTime);
    musicVolume.gain.setTargetAtTime(on ? MUSIC_VOLUME : 0, audio.currentTime, on ? 0.6 : 0.15);
    if (on) {
      nextBarTime = Math.max(nextBarTime, audio.currentTime + 0.1);
      scheduleMusic();
      musicTimer = setInterval(scheduleMusic, 300);
    }
  }

  // The first click or tap anywhere starts the music, except on the music
  // button, which does its own switching.
  function startMusic(event) {
    document.removeEventListener("pointerup", startMusic);
    document.removeEventListener("click", startMusic);
    if (!musicButton.contains(event.target)) setMusic(true);
  }

  /* ---------- Hints ---------- */

  // Now and then something happens by itself, to show what can be clicked.
  // This runs on scene time, so it pauses in hidden tabs and never starts
  // for visitors who have asked for reduced motion.
  const hints = [flashLights, stretchSnowman, switchWindows, () => celebrate(false)];
  let nextHint = 7;
  let lastHint = null;

  function postponeHint() {
    nextHint = time + 3 + Math.random() * 5;
  }

  function maybeHint() {
    if (time < nextHint) return;
    const choices = hints.filter((hint) => hint !== lastHint);
    lastHint = choices[Math.floor(Math.random() * choices.length)];
    lastHint();
    postponeHint();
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

    drawSnowman(-pan * 24);
    drawChristmasTree(-pan * 24);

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
    maybeHint();
    render(dt);
    frame = requestAnimationFrame(tick);
  }

  function start() {
    cancelAnimationFrame(frame);
    last = 0;
    placeTargets();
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
    placeTargets();
    if (reducedMotion.matches) render(0);
  }

  goatButton.addEventListener("click", () => celebrate(true));
  treeButton.addEventListener("click", flashLights);
  snowmanButton.addEventListener("click", stretchSnowman);
  houseButton.addEventListener("click", switchWindows);
  for (const button of [goatButton, treeButton, snowmanButton, houseButton]) {
    button.addEventListener("click", postponeHint);
  }
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", (event) => {
    pointer = (event.clientX / width) * 2 - 1;
  });
  document.addEventListener("visibilitychange", start);
  document.addEventListener("visibilitychange", () => {
    if (!audio) return;
    (document.hidden ? audio.suspend() : audio.resume()).catch(() => {});
  });
  document.addEventListener("pointerup", startMusic);
  document.addEventListener("click", startMusic);
  musicButton.addEventListener("click", () => setMusic(!musicOn));
  musicButton.hidden = false;
  reducedMotion.addEventListener("change", start);

  resize();
  animateGoat(0);
  start();
})();
