/**
 * woodCanvas.ts — Procedural wood grain drawn on plain 2D canvases.
 *
 * No three.js here on purpose: BlueprintCanvas (the 2D blueprint on Create
 * Quote) only needs these, and importing woodTextures would pull the whole
 * 3D library into that page. woodTextures builds its 3D materials on top of
 * these canvases.
 */

// ═══════════════════════════════════════════════════════════════════════════
// SEEDED RANDOM — deterministic noise for consistent textures across renders
// ═══════════════════════════════════════════════════════════════════════════

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// DOUG-FIR 2×4 TEXTURE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Creates a procedural doug-fir lumber texture canvas.
 * Realistic warm honey-amber base with dark grain lines, subtle heartwood
 * variation, and occasional small knots typical of #2 construction grade.
 */
export function createDougFirCanvas(
  width = 512,
  height = 512,
  seed = 42,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);

  // Base color — light doug-fir heartwood (pale honey)
  ctx.fillStyle = "#D4B87A";
  ctx.fillRect(0, 0, width, height);

  // Subtle heartwood color variation (wider warm/cool bands)
  for (let i = 0; i < 6; i++) {
    const y = rand() * height;
    const bandH = 40 + rand() * 100;
    const hue = rand() > 0.5 ? "rgba(190, 160, 100," : "rgba(215, 190, 130,";
    const grad = ctx.createLinearGradient(0, y, 0, y + bandH);
    grad.addColorStop(0, hue + "0)");
    grad.addColorStop(0.5, hue + "0.15)");
    grad.addColorStop(1, hue + "0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, width, bandH);
  }

  // Primary grain lines — long, slightly wavy, running along the length
  for (let i = 0; i < 60; i++) {
    const baseY = (i / 60) * height + (rand() - 0.5) * 12;
    const darkness = 0.08 + rand() * 0.18;
    const lineWidth = 0.5 + rand() * 2.0;

    ctx.beginPath();
    ctx.moveTo(0, baseY);

    // Wavy grain path
    for (let x = 0; x <= width; x += 8) {
      const wave = Math.sin(x * 0.008 + rand() * 6) * (2 + rand() * 5);
      const jitter = (rand() - 0.5) * 1.5;
      ctx.lineTo(x, baseY + wave + jitter);
    }

    ctx.strokeStyle = `rgba(90, 55, 20, ${darkness})`;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // Secondary fine grain — tighter, thinner lines between primary grain
  for (let i = 0; i < 120; i++) {
    const baseY = rand() * height;
    const darkness = 0.04 + rand() * 0.08;

    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += 12) {
      const wave = Math.sin(x * 0.012 + rand() * 10) * (1 + rand() * 2);
      ctx.lineTo(x, baseY + wave);
    }
    ctx.strokeStyle = `rgba(100, 65, 25, ${darkness})`;
    ctx.lineWidth = 0.3 + rand() * 0.6;
    ctx.stroke();
  }

  // Earlywood / latewood annual ring banding (subtle light/dark stripes)
  for (let i = 0; i < 12; i++) {
    const y = (i / 12) * height + rand() * 30;
    const bandH = 8 + rand() * 20;
    // Latewood is darker and denser
    const isLatewood = rand() > 0.4;
    const alpha = isLatewood ? 0.06 + rand() * 0.1 : 0.03 + rand() * 0.05;
    const color = isLatewood ? "70, 40, 15" : "220, 180, 120";

    ctx.fillStyle = `rgba(${color}, ${alpha})`;
    ctx.fillRect(0, y, width, bandH);
  }

  // Small knots (2-4 per board, typical of #2 grade doug-fir)
  const numKnots = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < numKnots; k++) {
    const kx = 60 + rand() * (width - 120);
    const ky = 60 + rand() * (height - 120);
    const kr = 6 + rand() * 14;

    // Dark knot center
    const knotGrad = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr);
    knotGrad.addColorStop(0, "rgba(60, 35, 15, 0.7)");
    knotGrad.addColorStop(0.4, "rgba(80, 50, 25, 0.5)");
    knotGrad.addColorStop(0.7, "rgba(120, 75, 35, 0.25)");
    knotGrad.addColorStop(1, "rgba(160, 110, 60, 0)");

    ctx.beginPath();
    ctx.ellipse(kx, ky, kr, kr * (0.7 + rand() * 0.3), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = knotGrad;
    ctx.fill();

    // Ring lines around knot
    for (let ring = 0; ring < 4; ring++) {
      const rr = kr * (0.3 + ring * 0.2) + rand() * 2;
      ctx.beginPath();
      ctx.ellipse(kx, ky, rr, rr * (0.6 + rand() * 0.3), rand() * 0.3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(70, 40, 18, ${0.15 + rand() * 0.15})`;
      ctx.lineWidth = 0.5 + rand() * 0.8;
      ctx.stroke();
    }
  }

  // Surface roughness noise — fine speckle
  for (let i = 0; i < 3000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(230, 200, 150, ${0.03 + rand() * 0.06})`
      : `rgba(80, 50, 20, ${0.02 + rand() * 0.05})`;
    ctx.fillRect(x, y, 1 + rand() * 2, 1);
  }

  return canvas;
}

// ═══════════════════════════════════════════════════════════════════════════
// PLYWOOD TEXTURE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Creates a procedural plywood texture canvas.
 * Shows visible ply layers, cross-grain pattern, and the characteristic
 * patchwork of veneer sheets with slightly different tones.
 */
export function createPlywoodCanvas(
  width = 512,
  height = 512,
  seed = 137,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);

  // Base — lighter birch/pine veneer typical of construction ply
  ctx.fillStyle = "#CCBA84";
  ctx.fillRect(0, 0, width, height);

  // Veneer sheet patches — plywood face has glued veneer sheets with
  // slightly different tones. Divide into 2-3 horizontal bands.
  const numPatches = 2 + Math.floor(rand() * 2);
  let patchY = 0;
  for (let p = 0; p < numPatches; p++) {
    const patchH = height / numPatches + (rand() - 0.5) * 40;
    const toneShift = (rand() - 0.5) * 30;
    const r = Math.min(255, Math.max(0, 191 + toneShift));
    const g = Math.min(255, Math.max(0, 160 + toneShift * 0.8));
    const b = Math.min(255, Math.max(0, 106 + toneShift * 0.5));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.3)`;
    ctx.fillRect(0, patchY, width, patchH);

    // Seam line between veneer sheets
    if (p > 0) {
      ctx.beginPath();
      ctx.moveTo(0, patchY);
      for (let x = 0; x <= width; x += 20) {
        ctx.lineTo(x, patchY + (rand() - 0.5) * 1.5);
      }
      ctx.strokeStyle = `rgba(100, 70, 35, 0.25)`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    patchY += patchH;
  }

  // Face grain — horizontal lines (face veneer grain runs one direction)
  for (let i = 0; i < 80; i++) {
    const baseY = (i / 80) * height + (rand() - 0.5) * 8;
    const darkness = 0.05 + rand() * 0.12;

    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += 10) {
      const wave = Math.sin(x * 0.006 + rand() * 8) * (1.5 + rand() * 3);
      ctx.lineTo(x, baseY + wave);
    }
    ctx.strokeStyle = `rgba(110, 75, 30, ${darkness})`;
    ctx.lineWidth = 0.4 + rand() * 1.2;
    ctx.stroke();
  }

  // Cross-grain hints — faint perpendicular lines showing inner ply layers
  // bleeding through the face (common on construction grade ply)
  for (let i = 0; i < 25; i++) {
    const baseX = rand() * width;
    ctx.beginPath();
    ctx.moveTo(baseX, 0);
    for (let y = 0; y <= height; y += 15) {
      const wave = Math.sin(y * 0.01 + rand() * 6) * 2;
      ctx.lineTo(baseX + wave, y);
    }
    ctx.strokeStyle = `rgba(130, 90, 45, ${0.03 + rand() * 0.06})`;
    ctx.lineWidth = 0.5 + rand() * 1;
    ctx.stroke();
  }

  // Surface texture noise — plywood has a slightly rougher surface
  for (let i = 0; i < 4000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(220, 190, 140, ${0.03 + rand() * 0.05})`
      : `rgba(90, 60, 25, ${0.02 + rand() * 0.04})`;
    ctx.fillRect(x, y, 1 + rand(), 1 + rand());
  }

  // Occasional small voids/defects typical of CDX ply
  for (let i = 0; i < 3; i++) {
    const dx = 40 + rand() * (width - 80);
    const dy = 40 + rand() * (height - 80);
    const dw = 3 + rand() * 8;
    const dh = 1 + rand() * 3;
    ctx.fillStyle = `rgba(80, 55, 25, ${0.15 + rand() * 0.15})`;
    ctx.fillRect(dx, dy, dw, dh);
  }

  return canvas;
}

// ═══════════════════════════════════════════════════════════════════════════
// PLYWOOD EDGE TEXTURE (cross-section showing laminated layers)
// ═══════════════════════════════════════════════════════════════════════════

export function createPlywoodEdgeCanvas(
  width = 256,
  height = 64,
  seed = 200,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);

  // Base
  ctx.fillStyle = "#C8AA72";
  ctx.fillRect(0, 0, width, height);

  // Alternating ply layers (typically 5-7 for 3/4" plywood)
  const numPlies = 5 + Math.floor(rand() * 3);
  const plyH = height / numPlies;
  for (let p = 0; p < numPlies; p++) {
    const y = p * plyH;
    const isOdd = p % 2 === 1;
    // Alternate grain direction (odd plies are cross-grain, appear slightly different)
    const toneShift = isOdd ? 15 : -10;
    const r = 175 + toneShift + rand() * 15;
    const g = 140 + toneShift * 0.7 + rand() * 10;
    const b = 80 + toneShift * 0.3 + rand() * 8;
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, y, width, plyH);

    // Glue line between plies
    if (p > 0) {
      ctx.fillStyle = `rgba(120, 80, 30, ${0.3 + rand() * 0.2})`;
      ctx.fillRect(0, y - 0.5, width, 1);
    }

    // Grain lines in each ply (horizontal for face, vertical dots for cross)
    if (isOdd) {
      // Cross-grain ply: small dots/dashes (end grain view)
      for (let d = 0; d < 60; d++) {
        const dx = rand() * width;
        const dy = y + rand() * plyH;
        ctx.fillStyle = `rgba(100, 65, 25, ${0.1 + rand() * 0.15})`;
        ctx.fillRect(dx, dy, 1, 1);
      }
    } else {
      // Face grain ply: horizontal lines
      for (let l = 0; l < 6; l++) {
        const ly = y + (l / 6) * plyH + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        for (let x = 0; x <= width; x += 8) {
          ctx.lineTo(x, ly + (rand() - 0.5) * 1);
        }
        ctx.strokeStyle = `rgba(100, 65, 25, ${0.08 + rand() * 0.1})`;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }
  }

  return canvas;
}

// ═══════════════════════════════════════════════════════════════════════════
// CONSTRUCTION LUMBER TEXTURE — clean, straight grain like dimensional pine/fir
// ═══════════════════════════════════════════════════════════════════════════

export function createConstructionLumberCanvas(
  width = 512,
  height = 512,
  seed = 42,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);

  // Pale pine/fir base — lighter than doug fir
  ctx.fillStyle = "#E2D1A8";
  ctx.fillRect(0, 0, width, height);

  // Subtle warm/cool banding (very gentle)
  for (let i = 0; i < 4; i++) {
    const y = rand() * height;
    const bandH = 60 + rand() * 120;
    const warm = rand() > 0.5;
    const color = warm ? "210, 185, 140" : "225, 205, 165";
    const grad = ctx.createLinearGradient(0, y, 0, y + bandH);
    grad.addColorStop(0, `rgba(${color}, 0)`);
    grad.addColorStop(0.5, `rgba(${color}, 0.12)`);
    grad.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, width, bandH);
  }

  // Straight grain lines — long, mostly parallel, minimal wave
  for (let i = 0; i < 35; i++) {
    const baseY = (i / 35) * height + (rand() - 0.5) * 8;
    const darkness = 0.05 + rand() * 0.12;
    const lineWidth = 0.4 + rand() * 1.2;

    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += 16) {
      const wave = Math.sin(x * 0.003 + rand() * 6) * (0.5 + rand() * 1.5);
      ctx.lineTo(x, baseY + wave);
    }
    ctx.strokeStyle = `rgba(160, 120, 60, ${darkness})`;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // Fine secondary grain — very subtle
  for (let i = 0; i < 50; i++) {
    const baseY = rand() * height;
    const darkness = 0.02 + rand() * 0.05;

    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += 20) {
      const wave = Math.sin(x * 0.004 + rand() * 10) * (0.3 + rand() * 0.8);
      ctx.lineTo(x, baseY + wave);
    }
    ctx.strokeStyle = `rgba(170, 130, 70, ${darkness})`;
    ctx.lineWidth = 0.2 + rand() * 0.4;
    ctx.stroke();
  }

  // Latewood banding — very subtle
  for (let i = 0; i < 6; i++) {
    const y = (i / 6) * height + rand() * 40;
    const bandH = 6 + rand() * 14;
    const alpha = 0.02 + rand() * 0.05;
    ctx.fillStyle = `rgba(150, 110, 55, ${alpha})`;
    ctx.fillRect(0, y, width, bandH);
  }

  // Occasional small knot (0-2 per board)
  const numKnots = Math.floor(rand() * 2.5);
  for (let k = 0; k < numKnots; k++) {
    const kx = 80 + rand() * (width - 160);
    const ky = 80 + rand() * (height - 160);
    const kr = 4 + rand() * 8;

    const knotGrad = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr);
    knotGrad.addColorStop(0, "rgba(100, 65, 30, 0.5)");
    knotGrad.addColorStop(0.5, "rgba(130, 90, 45, 0.3)");
    knotGrad.addColorStop(1, "rgba(180, 140, 80, 0)");

    ctx.beginPath();
    ctx.ellipse(kx, ky, kr, kr * (0.7 + rand() * 0.3), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = knotGrad;
    ctx.fill();

    for (let ring = 0; ring < 3; ring++) {
      const rr = kr * (0.3 + ring * 0.25) + rand() * 1.5;
      ctx.beginPath();
      ctx.ellipse(kx, ky, rr, rr * (0.6 + rand() * 0.3), rand() * 0.2, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(120, 80, 35, ${0.08 + rand() * 0.1})`;
      ctx.lineWidth = 0.4 + rand() * 0.5;
      ctx.stroke();
    }
  }

  // Minimal surface noise
  for (let i = 0; i < 800; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(240, 220, 180, ${0.02 + rand() * 0.04})`
      : `rgba(140, 100, 50, ${0.01 + rand() * 0.03})`;
    ctx.fillRect(x, y, 1 + rand(), 1);
  }

  return canvas;
}

// ═══════════════════════════════════════════════════════════════════════════
// 2D CANVAS PATTERN GENERATORS (for BlueprintCanvas)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Creates a CanvasPattern for 2D wood grain rendering in the blueprint view.
 */
export function create2DWoodPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const canvas = createDougFirCanvas(128, 128, 42);
  if (!canvas) return null;
  return ctx.createPattern(canvas, "repeat");
}

/**
 * Creates a CanvasPattern for 2D plywood rendering in the blueprint view.
 */
export function create2DPlywoodPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const canvas = createPlywoodCanvas(128, 128, 137);
  if (!canvas) return null;
  return ctx.createPattern(canvas, "repeat");
}

// ═══════════════════════════════════════════════════════════════════════════
// STUDIO PINE — pale kiln-dried pine/SPF for the 3D build guide
//
// Drawn to be mapped at real scale (lumberGeometry.ts): the canvas width is
// PINE_TILE_IN.u inches along the board, its height PINE_TILE_IN.v inches
// across it. Grain runs along the width and tiles seamlessly both ways — the
// waves use whole periods of the width, and every line is drawn again one
// tile above/below so it wraps. The lines are smooth curves (no per-point
// random phase), so nothing zigzags when the texture is minified.
// ═══════════════════════════════════════════════════════════════════════════

/** Inches one tile of the pine face texture covers: along × across the grain. */
export const PINE_TILE_IN = { u: 48, v: 8 } as const;
/** Inches one tile of the end-grain texture covers (square). */
export const END_GRAIN_TILE_IN = 4;

export function createPineFaceCanvas(width = 1024, height = 256, seed = 7): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);
  const TAU = Math.PI * 2;

  // Base: pale warm pine
  ctx.fillStyle = "#E9D3AF";
  ctx.fillRect(0, 0, width, height);

  /** Draw fn at y, y - height, y + height so it wraps vertically. */
  const wrapped = (fn: (dy: number) => void) => {
    fn(0);
    fn(-height);
    fn(height);
  };

  // Broad tonal streaks along the board (low contrast)
  for (let i = 0; i < 14; i++) {
    const y = rand() * height;
    const h = 10 + rand() * 50;
    const warm = rand() > 0.45;
    const a = 0.05 + rand() * 0.09;
    const c = warm ? "205, 160, 105" : "248, 232, 205";
    wrapped((dy) => {
      const g = ctx.createLinearGradient(0, y + dy, 0, y + dy + h);
      g.addColorStop(0, `rgba(${c}, 0)`);
      g.addColorStop(0.5, `rgba(${c}, ${a})`);
      g.addColorStop(1, `rgba(${c}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, y + dy, width, h);
    });
  }

  // Grain lines: smooth, long waves; a few lines carry a local "figure"
  // bulge (the arch you see where the saw cut across a growth ring).
  const lines = 34;
  for (let i = 0; i < lines; i++) {
    const baseY = (i / lines) * height + (rand() - 0.5) * 5;
    const k1 = 1 + Math.floor(rand() * 2);
    const k2 = 2 + Math.floor(rand() * 3);
    const p1 = rand() * TAU;
    const p2 = rand() * TAU;
    const a1 = 1 + rand() * 3;
    const a2 = 0.4 + rand() * 1.2;
    const figure = rand() < 0.35;
    const fx = rand() * width;
    const fw = 80 + rand() * 160;
    const fa = (rand() - 0.5) * 14;
    const alpha = 0.07 + rand() * 0.14;
    const lw = 0.6 + rand() * 1.8;
    const yAt = (x: number) => {
      let y = baseY + Math.sin((x / width) * TAU * k1 + p1) * a1 + Math.sin((x / width) * TAU * k2 + p2) * a2;
      if (figure) {
        // Distance to the figure centre, wrapping horizontally
        let d = Math.abs(x - fx);
        d = Math.min(d, width - d);
        y += fa * Math.exp(-(d * d) / (fw * fw));
      }
      return y;
    };
    wrapped((dy) => {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 4) {
        const y = yAt(x) + dy;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(165, 112, 62, ${alpha})`;
      ctx.lineWidth = lw;
      ctx.stroke();
    });
  }

  // Fine streak noise along the grain (fibre texture)
  for (let i = 0; i < 2600; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const len = 6 + rand() * 40;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? `rgba(250, 236, 212, ${0.05 + rand() * 0.08})` : `rgba(150, 105, 60, ${0.03 + rand() * 0.05})`;
    ctx.fillRect(x, y, len, 1);
    if (x + len > width) ctx.fillRect(x - width, y, len, 1);
  }

  // One small, faint knot (kept away from the wrap edges)
  if (rand() < 0.7) {
    const kx = width * (0.2 + rand() * 0.6);
    const ky = height * (0.25 + rand() * 0.5);
    const kr = 5 + rand() * 6;
    const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr * 2.2);
    g.addColorStop(0, "rgba(120, 72, 32, 0.55)");
    g.addColorStop(0.35, "rgba(150, 98, 50, 0.3)");
    g.addColorStop(1, "rgba(180, 130, 80, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 2.6, kr * 1.4, 0, 0, TAU);
    ctx.fill();
  }

  return canvas;
}

/**
 * End grain for a sawn board end: growth rings around a pith that sits off
 * the board (dimensional lumber is cut beside the heart, not through it).
 */
export function createEndGrainCanvas(size = 256, seed = 11): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rand = seededRandom(seed);

  ctx.fillStyle = "#D9BC92";
  ctx.fillRect(0, 0, size, size);

  // Pith off the lower-left, outside the face
  const cx = -size * (0.4 + rand() * 0.5);
  const cy = size * (1.2 + rand() * 0.5);
  const pxPerIn = size / END_GRAIN_TILE_IN;
  let r = Math.hypot(cx, cy - size) * 0.6;
  const rMax = Math.hypot(size - cx, cy) + 20;
  while (r < rMax) {
    const ring = pxPerIn * (0.1 + rand() * 0.16);
    // Latewood band: darker and thinner
    ctx.beginPath();
    ctx.arc(cx, cy, r + ring * 0.8, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(150, 100, 55, ${0.22 + rand() * 0.18})`;
    ctx.lineWidth = Math.max(1, ring * 0.25);
    ctx.stroke();
    r += ring;
  }

  // Saw-cut speckle
  for (let i = 0; i < 3000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? `rgba(245, 225, 195, ${0.05 + rand() * 0.08})` : `rgba(120, 80, 40, ${0.04 + rand() * 0.06})`;
    ctx.fillRect(x, y, 1 + rand() * 2, 1);
  }
  return canvas;
}
