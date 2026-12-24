/** Repeatable pseudo-random numbers, so the sample looks the same on every visit. */
function randomFrom(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Soft streaky clouds from layered noise. Computed per pixel: stacked see-through gradients leave a dither pattern. */
function clouds(rnd: () => number): HTMLCanvasElement {
  const w = 500;
  const h = 143;
  const grid = Array.from({ length: 64 * 64 }, rnd);
  const noise = (x: number, y: number) => {
    const [xi, yi] = [Math.floor(x), Math.floor(y)];
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const [u, v] = [smooth(x - xi), smooth(y - yi)];
    const at = (i: number, j: number) => grid[(i & 63) + (j & 63) * 64];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const low = y / h;
    for (let x = 0; x < w; x++) {
      const [nx, ny] = [x / 62, y / 17 + x / 260]; // stretched sideways, slightly slanted
      const n = noise(nx, ny) * 0.52 + noise(nx * 2.1, ny * 2.1 + 9) * 0.27 + noise(nx * 4.3, ny * 4.3 + 21) * 0.14 + noise(nx * 9, ny * 9 + 40) * 0.07;
      const cover = Math.min(1, Math.max(0, (n - 0.47) / 0.26));
      const fade = Math.min(1, (1 - low) * 3);
      img.data.set([228 + low * 27, 208 - low * 6, 226 - low * 46, cover * fade * 205], (y * w + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Draws the sample picture: a seaside at dusk, with colors, skies, shadows and small lights for looks to work on.
 * Drawn rather than shipped, so there is no photo to download or license.
 */
export function drawSample(width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const W = 1500;
  const H = 1000;
  canvas.width = width;
  canvas.height = Math.round((width * H) / W);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(width / W, width / W);
  const rnd = randomFrom(20031);
  const horizon = 560;

  const fill = (stops: [number, string][], x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
  };
  const glow = (x: number, y: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color}, ${alpha})`);
    g.addColorStop(0.3, `rgba(${color}, ${alpha * 0.4})`);
    g.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  // sky and sun
  fill([[0, '#2f4f86'], [0.45, '#7d8fc0'], [0.78, '#eab196'], [1, '#ffd7a0']], 0, 0, 0, horizon);
  ctx.fillRect(0, 0, W, horizon);
  glow(1010, 470, 520, '255, 214, 150', 0.85);
  ctx.fillStyle = '#fff6dc';
  ctx.beginPath();
  ctx.arc(1010, 470, 44, 0, Math.PI * 2);
  ctx.fill();

  // clouds
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(clouds(rnd), 0, 0, W, 430);

  // far hills
  for (const [base, height, color] of [[horizon, 120, '#8f86a8'], [horizon, 70, '#5d6286']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, base);
    const shift = height * 0.7;
    for (let x = 0; x <= W; x += 10) {
      const y = Math.sin(x / 170 + shift) * 0.35 + Math.sin(x / 67 + shift * 2) * 0.14 + Math.sin(x / 390) * 0.4;
      ctx.lineTo(x, base - height * (0.45 + y * 0.6) * (1 - x / 2600));
    }
    ctx.lineTo(W, base);
    ctx.fill();
  }

  // sea, with the sun's path on it
  fill([[0, '#c39a9c'], [0.25, '#66749c'], [1, '#22406a']], 0, horizon, 0, 800);
  ctx.fillRect(0, horizon, W, 260);
  for (let i = 0; i < 900; i++) {
    const depth = rnd();
    const y = horizon + 3 + depth * 230;
    const spread = 40 + depth * 260;
    const sun = rnd() < 0.6;
    const x = sun ? 1010 + (rnd() + rnd() - 1) * spread : rnd() * W;
    ctx.fillStyle = sun ? `rgba(255, 226, 176, ${0.25 + rnd() * 0.5})` : `rgba(190, 205, 235, ${rnd() * 0.18})`;
    ctx.fillRect(x, y, 8 + depth * 46 * rnd(), 1 + depth * 3);
  }

  // sand
  fill([[0, '#c79d7b'], [1, '#6b4a45']], 0, 760, 0, H);
  ctx.beginPath();
  ctx.moveTo(0, 770);
  ctx.bezierCurveTo(420, 730, 900, 830, W, 790);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(60, 34, 34, 0.16)' : 'rgba(255, 226, 190, 0.16)';
    ctx.fillRect(rnd() * W, 815 + rnd() * 185, 2 + rnd() * 5, 2);
  }

  // beach huts
  const huts = ['#d8556a', '#f0c04c', '#3f9e98', '#efe6da', '#4a74c4'];
  huts.forEach((color, i) => {
    const x = 70 + i * 142;
    const y = 640 + i * 6;
    ctx.fillStyle = 'rgba(40, 24, 40, 0.35)';
    ctx.fillRect(x - 8, y + 186, 140, 14);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 118, 190);
    ctx.fillStyle = 'rgba(30, 20, 50, 0.13)';
    for (let k = 0; k < 6; k++) ctx.fillRect(x + k * 20, y, 3, 190);
    fill([[0, 'rgba(30, 18, 52, 0.42)'], [1, 'rgba(255, 196, 140, 0.18)']], x, 0, x + 118, 0);
    ctx.fillRect(x, y, 118, 190);
    ctx.fillStyle = '#4b3444';
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 4);
    ctx.lineTo(x + 59, y - 62);
    ctx.lineTo(x + 130, y + 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(42, 26, 44, 0.8)';
    ctx.fillRect(x + 36, y + 66, 46, 124);
    ctx.fillStyle = i % 2 ? '#ffdc94' : 'rgba(255, 226, 176, 0.35)';
    ctx.fillRect(x + 43, y + 76, 32, 34);
  });

  // string lights
  const poles = [30, 800, 1190, 1580];
  for (let i = 0; i < poles.length - 1; i++) {
    const [a, b] = [poles[i], poles[i + 1]];
    ctx.strokeStyle = '#2b2136';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(a, 470);
    ctx.lineTo(a, 880);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    const at = (t: number): [number, number] => [a + (b - a) * t, 474 + Math.sin(t * Math.PI) * 74];
    for (let t = 0; t <= 1.001; t += 0.05) ctx.lineTo(...at(t));
    ctx.stroke();
    const lamps = Math.round((b - a) / 55);
    for (let k = 1; k < lamps; k++) {
      const [x, y] = at(k / lamps);
      glow(x, y + 9, 46, '255, 196, 110', 0.7);
      ctx.fillStyle = '#fffbe9';
      ctx.beginPath();
      ctx.arc(x, y + 9, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}

export async function sampleFile(): Promise<File> {
  const canvas = drawSample(2400);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Could not draw the sample picture');
  return new File([blob], 'sample.jpg', { type: 'image/jpeg' });
}
