import * as THREE from 'three';

export interface ProceduralTexturePack {
  stoneAlbedoRoyal: THREE.CanvasTexture;
  stoneAlbedoQuartz: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  fabricRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeRng(seedStart: number) {
  let seed = seedStart >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * Converts a grayscale height canvas into a proper tangent-space RGB normal map via Sobel gradients.
 */
function heightCanvasToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const oCtx = out.getContext('2d')!;
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const dz = 1.0 / strength;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dstImg, 0, 0);
  return out;
}

function makeStoneCanvas(
  baseHex: string,
  altHex: string,
  mortarHex: string,
  speckleA: string,
  speckleB: string,
  veinHex: string,
): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeRng(1337);

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const w = size / cols;
    const offset = r % 2 === 0 ? 0 : w * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * w + offset + 5;
      const y = r * h + 5;
      const bw = w - 10;
      const bh = h - 10;

      // Subtle per-block tonal shift + vertical lighting gradient
      const grad = ctx.createLinearGradient(x, y, x, y + bh);
      grad.addColorStop(0, rand() > 0.45 ? baseHex : altHex);
      grad.addColorStop(1, mortarHex);
      ctx.fillStyle = baseHex;
      ctx.fillRect(x, y, bw, bh);

      ctx.globalAlpha = 0.24;
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, bw, bh);
      ctx.globalAlpha = 1;

      // Chiseled bevel highlight & shadow for depth/AO
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, bw - 4, bh - 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 4, y + 4, bw - 6, bh - 6);

      // Subtle mineral crack/vein inside select blocks
      if (rand() > 0.45) {
        ctx.strokeStyle = veinHex;
        ctx.lineWidth = 1.2 + rand() * 1.4;
        ctx.beginPath();
        let vx = x + rand() * bw;
        let vy = y + rand() * bh * 0.3;
        ctx.moveTo(vx, vy);
        for (let s = 0; s < 4; s++) {
          vx += (rand() - 0.5) * 44;
          vy += rand() * 28;
          ctx.lineTo(Math.max(x + 6, Math.min(x + bw - 6, vx)), Math.min(y + bh - 6, vy));
        }
        ctx.stroke();
      }
    }
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? speckleA : speckleB;
    const rx = rand() * size;
    const ry = rand() * size;
    const s = 1 + rand() * 3.5;
    ctx.fillRect(rx, ry, s, s);
  }
  return canvas;
}

function makeStoneHeightCanvas(): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeRng(7331);

  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const w = size / cols;
    const offset = r % 2 === 0 ? 0 : w * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * w + offset + 6;
      const y = r * h + 6;
      const bw = w - 12;
      const bh = h - 12;
      const lvl = Math.floor(175 + rand() * 35);
      ctx.fillStyle = `rgb(${lvl},${lvl},${lvl})`;
      ctx.fillRect(x, y, bw, bh);

      // Soft inner bevel ramp
      ctx.strokeStyle = 'rgb(110,110,110)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  }

  for (let i = 0; i < 2200; i++) {
    const v = Math.floor(140 + rand() * 95);
    ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 2);
  }
  return canvas;
}

function makeStoneRoughnessCanvas(heightCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const dstImg = ctx.createImageData(w, h);
  const dst = dstImg.data;
  for (let i = 0; i < src.length; i += 4) {
    // Recessed mortar is rougher (~0.94), chiseled block face has subtle polished sheen (~0.62–0.76)
    const ht = src[i] / 255;
    const rough = Math.round((0.94 - ht * 0.30) * 255);
    dst[i] = rough;
    dst[i + 1] = rough;
    dst[i + 2] = rough;
    dst[i + 3] = 255;
  }
  ctx.putImageData(dstImg, 0, 0);
  return out;
}

/**
 * Brushed forged metal height & roughness canvases (plate armor scratches + forged grain).
 */
function makeMetalMaps(): {height: HTMLCanvasElement; roughness: HTMLCanvasElement} {
  const size = 256;
  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hCtx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  const rand = makeRng(9041);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#4c4c4c'; // base roughness ~0.30 for forged steel
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed streaks
  for (let y = 0; y < size; y++) {
    const shade = Math.floor(116 + rand() * 28);
    hCtx.fillStyle = `rgba(${shade},${shade},${shade},0.35)`;
    hCtx.fillRect(0, y, size, 1);

    const rShade = Math.floor(62 + rand() * 38);
    rCtx.fillStyle = `rgba(${rShade},${rShade},${rShade},0.4)`;
    rCtx.fillRect(0, y, size, 1);
  }

  // Fine combat micro-scratches for realistic forged character
  for (let i = 0; i < 95; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const len = 10 + rand() * 34;
    const ang = (rand() - 0.5) * 1.4;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;

    hCtx.strokeStyle = rand() > 0.35 ? 'rgba(60,60,60,0.45)' : 'rgba(185,185,185,0.35)';
    hCtx.lineWidth = 0.8 + rand() * 0.8;
    hCtx.beginPath();
    hCtx.moveTo(sx, sy);
    hCtx.lineTo(ex, ey);
    hCtx.stroke();

    rCtx.strokeStyle = 'rgba(155,155,155,0.45)';
    rCtx.lineWidth = 1;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(ex, ey);
    rCtx.stroke();
  }
  return {height, roughness: rough};
}

/**
 * Woven wool/linen micro-weave height & roughness maps for capes, cloaks, and robes.
 */
function makeFabricMaps(): {height: HTMLCanvasElement; roughness: HTMLCanvasElement} {
  const size = 256;
  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hCtx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4'; // matte cloth ~0.83 roughness
  rCtx.fillRect(0, 0, size, size);

  const step = 4;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const warp = ((x / step) + (y / step)) % 2 === 0;
      hCtx.fillStyle = warp ? '#a6a6a6' : '#585858';
      hCtx.fillRect(x, y, step - 1, step - 1);
      rCtx.fillStyle = warp ? '#c8c8c8' : '#e6e6e6';
      rCtx.fillRect(x, y, step - 1, step - 1);
    }
  }
  return {height, roughness: rough};
}

function makeContactShadowCanvas(): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(6, 4, 14, 0.72)');
  grad.addColorStop(0.5, 'rgba(6, 4, 14, 0.34)');
  grad.addColorStop(1, 'rgba(6, 4, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function configureRepeat(tex: THREE.CanvasTexture, rx: number, ry: number, maxAnisotropy: number, isSrgb: boolean) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const stoneRoyal = configureRepeat(
    new THREE.CanvasTexture(
      makeStoneCanvas(
        '#41305b',
        '#36274e',
        '#1b112a',
        'rgba(255,236,196,0.08)',
        'rgba(12,6,24,0.22)',
        'rgba(192,132,252,0.12)',
      ),
    ),
    3,
    6,
    maxAnisotropy,
    true,
  );

  const stoneQuartz = configureRepeat(
    new THREE.CanvasTexture(
      makeStoneCanvas(
        '#ece4d5',
        '#e2d8c5',
        '#b2a288',
        'rgba(255,255,255,0.26)',
        'rgba(116,96,68,0.16)',
        'rgba(168,125,212,0.12)',
      ),
    ),
    3,
    6,
    maxAnisotropy,
    true,
  );

  const stoneHeightCanvas = makeStoneHeightCanvas();
  const stoneBump = configureRepeat(new THREE.CanvasTexture(stoneHeightCanvas), 3, 6, maxAnisotropy, false);
  const stoneNormal = configureRepeat(
    new THREE.CanvasTexture(heightCanvasToNormalCanvas(stoneHeightCanvas, 3.0)),
    3,
    6,
    maxAnisotropy,
    false,
  );
  const stoneRoughness = configureRepeat(
    new THREE.CanvasTexture(makeStoneRoughnessCanvas(stoneHeightCanvas)),
    3,
    6,
    maxAnisotropy,
    false,
  );

  const metalMaps = makeMetalMaps();
  const metalNormal = configureRepeat(
    new THREE.CanvasTexture(heightCanvasToNormalCanvas(metalMaps.height, 1.9)),
    2,
    2,
    maxAnisotropy,
    false,
  );
  const metalRoughness = configureRepeat(new THREE.CanvasTexture(metalMaps.roughness), 2, 2, maxAnisotropy, false);

  const fabricMaps = makeFabricMaps();
  const fabricNormal = configureRepeat(
    new THREE.CanvasTexture(heightCanvasToNormalCanvas(fabricMaps.height, 1.6)),
    4,
    4,
    maxAnisotropy,
    false,
  );
  const fabricRoughness = configureRepeat(new THREE.CanvasTexture(fabricMaps.roughness), 4, 4, maxAnisotropy, false);

  const contactShadow = new THREE.CanvasTexture(makeContactShadowCanvas());
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    stoneAlbedoRoyal: stoneRoyal,
    stoneAlbedoQuartz: stoneQuartz,
    stoneBump,
    stoneNormal,
    stoneRoughness,
    metalNormal,
    metalRoughness,
    fabricNormal,
    fabricRoughness,
    contactShadow,
    dispose() {
      stoneRoyal.dispose();
      stoneQuartz.dispose();
      stoneBump.dispose();
      stoneNormal.dispose();
      stoneRoughness.dispose();
      metalNormal.dispose();
      metalRoughness.dispose();
      fabricNormal.dispose();
      fabricRoughness.dispose();
      contactShadow.dispose();
    },
  };
}
