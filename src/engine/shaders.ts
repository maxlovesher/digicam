/** Fullscreen triangle from gl_VertexID — no vertex buffers needed. vUv (0,0) is bottom-left. */
export const VERT = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Downsample pass. The source is mipmapped, so sampling into a smaller target averages correctly. */
export const COPY_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
void main() { outColor = texture(uTex, vUv); }`;

/** Keeps only the bright parts of the picture, which are then blurred into the digicam glow. */
export const BRIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  outColor = vec4(c * smoothstep(0.6, 0.95, max(max(c.r, c.g), c.b)), 1.0);
}`;

/** One direction of a separable 9-tap Gaussian. */
export const BLUR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
const float W[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
void main() {
  vec4 c = texture(uTex, vUv) * W[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i);
    c += texture(uTex, vUv + o) * W[i];
    c += texture(uTex, vUv - o) * W[i];
  }
  outColor = c;
}`;

/**
 * The whole Lightroom-style develop pipeline in one pass. Order roughly follows Lightroom:
 * local contrast (texture/clarity/dehaze) → white balance → exposure → contrast → tone ranges →
 * tone curve → color mixer → vibrance/saturation → color grading → vignette → grain.
 * The digicam effects sit where a camera would add them: lens and sensor resolution first, flash with
 * the exposure, then glow, noise and the date stamp on the finished picture.
 * Blurred copies of the source (uBlurS/M/L) are precomputed once per image.
 */
export const MAIN_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSrc;
uniform sampler2D uBlurS;
uniform sampler2D uBlurM;
uniform sampler2D uBlurL;
uniform sampler2D uCurve;

uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;
uniform float uTemp;
uniform float uTint;
uniform float uVibrance;
uniform float uSaturation;
uniform float uTexture;
uniform float uClarity;
uniform float uDehaze;
uniform vec4 uVignette;   // amount, midpoint, roundness, feather
uniform vec3 uGrain;      // amount, size, roughness
uniform vec2 uImageSize;
uniform bool uHslOn;
uniform vec3 uHsl[8];     // hue, sat, lum per color, -1..1
uniform vec3 uGrade[4];   // shadows, midtones, highlights, global: hue (deg), sat 0..1, lum -1..1
uniform float uBlending;
uniform float uBalance;
uniform sampler3D uLut;
uniform float uLutAmount; // 0 = off
uniform float uLutSize;
uniform sampler2D uBloom;
uniform sampler2D uStamp;
uniform float uFlash;     // digicam effects, all 0..1
uniform float uGlow;
uniform float uFringe;
uniform float uNoise;
uniform float uLowres;
uniform float uStampOn;
uniform vec4 uStampRect;  // left, top, width, height (uv)
uniform bool uMirror;      // flips the picture but not the date stamp
uniform vec2 uSeed;        // moves the noise from frame to frame in videos
uniform float uTime;       // seconds
uniform float uVhs;        // lo-fi effects, all 0..1
uniform float uGlitch;
uniform float uPixel;
uniform float uCrush;
uniform float uScan;
uniform float uFisheye;
uniform float uLeak;
uniform float uSmear;
uniform float uMush;
uniform float uPalette;
uniform bool uPalSteps;
uniform vec3 uPal[5];      // dark to bright

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float CURVE_N = 1024.0;
const float CENTERS[9] = float[](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0, 360.0);

float luma(vec3 c) { return dot(c, LUMA); }

vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toGamma(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  float h = 0.0;
  float s = 0.0;
  if (d > 1e-5) {
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y <= 0.0) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(hue2rgb(p, q, hsl.x + 1.0 / 3.0), hue2rgb(p, q, hsl.x), hue2rgb(p, q, hsl.x - 1.0 / 3.0));
}
vec3 hueColor(float deg) {
  return clamp(abs(mod(deg / 60.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

// Color-mixer adjustment for a hue, blended smoothly between the two nearest color bands.
vec3 hslAdjust(float hueDeg) {
  for (int i = 0; i < 8; i++) {
    if (hueDeg < CENTERS[i + 1]) {
      float t = smoothstep(0.0, 1.0, (hueDeg - CENTERS[i]) / (CENTERS[i + 1] - CENTERS[i]));
      return mix(uHsl[i], uHsl[(i + 1) % 8], t);
    }
  }
  return uHsl[0];
}

vec3 gradeZone(vec3 z, float w) {
  vec3 col = hueColor(z.x);
  vec3 off = col - luma(col);
  return (off * z.y * 0.5 + z.z * 0.2) * w;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}

float longEdge() { return max(uImageSize.x, uImageSize.y); }
/** Number of square cells across and down, with n along the long edge. */
vec2 cells(float n) { return max(floor(uImageSize / longEdge() * n + 0.5), 1.0); }
float pixelCount() { return mix(420.0, 60.0, pow(uPixel, 0.5)); }
/** The mip level where one texel covers one of n cells. */
float lodFor(float n) { return max(log2(longEdge() / n), 0.0); }

// Lo-fi effects that move the picture around. Returns where to read the source for this point of the frame.
vec2 warp(vec2 uv) {
  float tick = floor(uTime * 30.0);
  if (uFisheye > 0.0) {
    vec2 fit = uImageSize / min(uImageSize.x, uImageSize.y);
    vec2 p = (uv - 0.5) * 2.0 * fit;
    p *= mix(1.0, mix(0.42, 1.0, smoothstep(0.0, 1.25, length(p))), uFisheye);
    uv = p / fit * 0.5 + 0.5;
  }
  if (uVhs > 0.0) {
    float line = floor(uv.y * 240.0);
    float x = (vnoise(vec2(uv.y * 22.0, uTime * 4.0)) - 0.5) * 0.010 + (hash12(vec2(line, tick)) - 0.5) * 0.003;
    // the tracking band rolls through, and the last lines are always torn
    float band = 1.0 - smoothstep(0.0, 0.05, abs(uv.y - fract(uTime * 0.11 + 0.7)));
    float torn = smoothstep(0.955, 0.985, uv.y);
    x += (hash12(vec2(line, tick + 9.0)) - 0.35) * (band * 0.05 + torn * 0.16);
    uv.x += x * uVhs;
  }
  if (uGlitch > 0.0) {
    float beat = floor(uTime * 9.0);
    // short bursts, with calmer moments in between
    float amp = uGlitch * (hash12(vec2(beat, 4.0)) > 0.45 || uTime < 0.45 && uTime > 0.35 ? 1.0 : 0.25);
    for (int i = 0; i < 2; i++) {
      float n = float(i);
      float row = floor(uv.y * (i == 0 ? 9.0 : 31.0) + hash12(vec2(beat, n)) * 5.0);
      float pick = hash12(vec2(row, beat + n * 17.0));
      if (pick > 1.0 - 0.42 * amp) uv.x += (hash12(vec2(row + 3.0, beat)) - 0.5) * (i == 0 ? 0.30 : 0.16) * amp;
    }
    uv.x = fract(uv.x);
  }
  if (uPixel > 0.0) {
    vec2 grid = cells(pixelCount());
    uv = (floor(uv * grid) + 0.5) / grid;
  }
  return uv;
}

// The source at a mip level; below 0 picks the level that fits the output, as usual.
vec3 tap(vec2 p, float lod) {
  return lod < 0.0 ? texture(uSrc, p).rgb : textureLod(uSrc, p, lod).rgb;
}
// A cheap lens focuses red and blue at slightly different sizes, so edges near the corners split.
vec3 tapLens(vec2 p, float lod) {
  vec3 c = tap(p, lod);
  if (uFringe > 0.0) {
    vec2 off = (p - 0.5) * uFringe * 0.011;
    c.r = tap(p - off, lod).r;
    c.b = tap(p + off, lod).b;
  }
  return c;
}
vec3 readSource(vec2 uv) {
  // Jumps in uv would make the automatic level blur the seams, so the lo-fi effects name one.
  bool moved = uFisheye + uVhs + uGlitch + uPixel > 0.0;
  float base = uPixel > 0.0 ? lodFor(pixelCount()) : 0.0;
  if (uLowres <= 0.0) return tapLens(uv, moved ? base : -1.0);
  // Pretend the sensor only had this many pixels across, whatever size is being drawn.
  float sensor = 2400.0 * pow(420.0 / 2400.0, uLowres);
  float lod = max(lodFor(sensor), base);
  vec3 c = tapLens(uv, lod);
  // Those cameras sharpened hard to hide it, and JPEG stored color at a fraction of the detail.
  c += (c - tap(uv, lod + 1.3)) * uLowres * 0.9;
  vec3 smeared = tapLens(uv, lod + 1.0 + uLowres);
  return clamp(luma(c) + mix(c - luma(c), smeared - luma(smeared), min(uLowres * 1.4, 1.0)), 0.0, 1.0);
}

// Tape bleeds color sideways, glitches pull red and blue apart, and bad compression works in blocks.
vec3 breakUp(vec3 c, vec2 uv) {
  float lod = uPixel > 0.0 ? lodFor(pixelCount()) : lodFor(900.0);
  if (uVhs > 0.0) {
    vec3 bleed = vec3(0.0);
    for (int i = 0; i < 6; i++) bleed += tap(uv - vec2((float(i) - 0.6) * 0.0095 * uVhs, 0.0), lod + 1.5) / 6.0;
    // tape is soft from side to side but keeps a bright ghost line after hard edges
    float soft = (luma(tap(uv - vec2(0.0024, 0.0), lod)) + luma(tap(uv + vec2(0.0024, 0.0), lod)) + luma(c)) / 3.0;
    float ghost = luma(c) - luma(tap(uv - vec2(0.012, 0.0), lod + 1.0));
    c = mix(luma(c), soft + ghost * 0.12, uVhs) + mix(c - luma(c), (bleed - luma(bleed)) * 1.35, uVhs);
  }
  if (uGlitch > 0.0) {
    float s = uGlitch * (0.006 + 0.016 * hash12(vec2(floor(uTime * 9.0), 8.0)));
    c.r += tap(uv + vec2(s, 0.0), lod).r - tap(uv, lod).r;
    c.b += tap(uv - vec2(s, 0.0), lod).b - tap(uv, lod).b;
  }
  if (uCrush > 0.0) {
    float n = mix(150.0, 62.0, uCrush);
    vec2 grid = cells(n);
    vec3 block = tap((floor(uv * grid) + 0.5) / grid, lodFor(n));
    float levels = mix(28.0, 7.0, uCrush);
    float detail = floor((luma(c) - luma(block)) * levels + 0.5) / levels;
    float flatY = floor(luma(block) * levels * 2.5 + 0.5) / (levels * 2.5);
    c = mix(c, flatY + detail + (block - luma(block)) * 1.1, min(uCrush * 1.5, 1.0));
  }
  return clamp(c, 0.0, 1.0);
}

// Early phones: a soft tiny picture, sharpened until it had halos, full of coarse colored specks.
vec3 smudge(vec3 c, vec2 uv) {
  float n = mix(900.0, 250.0, sqrt(uMush));
  vec2 cell = longEdge() / uImageSize / n;
  float lod = lodFor(n);
  // four taps between the cells hide the squares that one enlarged tap would show
  vec3 soft = vec3(0.0);
  for (int i = 0; i < 4; i++) soft += tap(uv + cell * 0.5 * vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0), lod) / 4.0;
  soft += (soft - tap(uv, lod + 2.0)) * 0.55;
  c = mix(c, soft, min(uMush * 3.0, 1.0));
  vec2 q = uv * uImageSize / longEdge() * 215.0 + uSeed;
  vec3 speck = vec3(vnoise(q), vnoise(q + 47.3), vnoise(q + 91.7)) - 0.5;
  vec3 blotch = vec3(vnoise(q * 0.4 + 7.0), vnoise(q * 0.4 + 61.0), vnoise(q * 0.4 + 113.0)) - 0.5;
  // dim light is where those sensors fell apart
  return c + (speck + (blotch - luma(blotch)) * 0.35) * vec3(1.0, 1.0, 0.75) * uMush * mix(0.135, 0.045, smoothstep(0.0, 0.8, luma(c)));
}

// Old sensors were read out column by column, so a bright light spilled into its whole column.
vec3 streaks(vec3 c, vec2 uv) {
  const int STEPS = 48; // fewer would miss small bulbs
  float lod = lodFor(140.0);
  float sum = 0.0;
  for (int i = 0; i < STEPS; i++) sum += smoothstep(0.86, 1.0, luma(tap(vec2(uv.x, (float(i) + 0.5) / float(STEPS)), lod)));
  // a small light already gives a clear line, while a bright sky must not wash out the picture
  float line = 0.55 * (1.0 - exp(-sum * 0.4));
  return 1.0 - (1.0 - c) * (1.0 - vec3(1.0, 0.90, 0.98) * line * uSmear);
}

void main() {
  vec2 at = vec2(vUv.x, 1.0 - vUv.y); // textures hold the image top row first
  vec2 frame = uMirror ? vec2(1.0 - at.x, at.y) : at; // the point in the finished frame
  vec2 uv = warp(frame);                              // the point of the scene that shows up there
  vec3 src = breakUp(readSource(uv), uv);
  if (uMush > 0.0) src = clamp(smudge(src, uv), 0.0, 1.0);
  if (uSmear > 0.0) src = streaks(src, uv);
  vec3 bS = texture(uBlurS, uv).rgb;
  vec3 bM = texture(uBlurM, uv).rgb;
  vec3 bL = texture(uBlurL, uv).rgb;

  // --- Texture / Clarity: add back (or remove) detail at two scales
  vec3 c = src;
  float y0 = luma(src);
  float midW = clamp(1.0 - pow(abs(y0 * 2.0 - 1.0), 2.0), 0.0, 1.0);
  c += uTexture * 0.9 * (src - bS);
  float clarityW = uClarity > 0.0 ? (0.4 + 0.6 * midW) : 1.0;
  c += uClarity * 0.8 * clarityW * (src - bM);
  // Negative clarity also lets bright areas bloom into their surroundings (the "dreamy" glow).
  if (uClarity < 0.0) c = mix(c, max(c, bM), -uClarity * 0.3);

  // --- Dehaze: positive strips the local haze floor, negative lays a bright veil over the image
  if (uDehaze > 0.0) {
    float dark = min(min(bL.r, bL.g), bL.b);
    float k = uDehaze * 0.6 * dark;
    c = (c - k) / max(1.0 - k, 0.2);
    c = mix(vec3(luma(c)), c, 1.0 + uDehaze * 0.25);
  } else if (uDehaze < 0.0) {
    vec3 veil = mix(vec3(luma(bL)), bL, 0.5) * 0.6 + 0.3;
    c = mix(c, veil, -uDehaze * 0.35);
  }
  c = max(c, 0.0);

  // --- White balance + exposure (linear light)
  vec3 lin = toLinear(c);
  vec3 wb = vec3(1.0 + 0.5 * uTemp + 0.12 * uTint, 1.0 - 0.4 * uTint, 1.0 - 0.75 * uTemp + 0.12 * uTint);
  wb /= luma(wb);
  lin *= wb * exp2(uExposure);
  // Built-in flash: lights the middle of the frame, hits bright things hardest, never reaches the background
  if (uFlash > 0.0) {
    vec2 fp = (frame - vec2(0.5, 0.47)) * uImageSize / max(uImageSize.x, uImageSize.y);
    float lit = 1.0 - smoothstep(0.08, 0.62, length(fp));
    float near = smoothstep(0.05, 0.7, luma(bM));
    float stops = lit * (0.3 + 0.8 * near) - (1.0 - lit) * (1.3 - 0.6 * near);
    lin *= exp2(uFlash * stops) * mix(vec3(1.0), vec3(0.97, 1.0, 1.06), uFlash * lit);
  }
  vec3 g = toGamma(lin);

  // --- Contrast: S-curve around mid grey
  float k = exp2(uContrast * 1.1);
  vec3 gc = clamp(g, 0.0, 1.0);
  vec3 lo = 0.5 * pow(2.0 * gc, vec3(k));
  vec3 hi = 1.0 - 0.5 * pow(2.0 * (1.0 - gc), vec3(k));
  g = mix(lo, hi, step(0.5, gc)) + (g - gc);

  // --- Highlights / Shadows / Whites / Blacks: luminance-masked lifts
  float Y = luma(g);
  float Yc = clamp(Y, 0.0, 1.0);
  float mS = 6.75 * Yc * (1.0 - Yc) * (1.0 - Yc);
  float mH = smoothstep(0.35, 0.8, Y) * (1.0 - 0.4 * smoothstep(0.9, 1.2, Y));
  float mW = smoothstep(0.5, 1.0, Y);
  float mB = 1.0 - smoothstep(0.0, 0.3, Y);
  float delta = uShadows * 0.16 * mS + uHighlights * 0.22 * mH + uWhites * 0.12 * mW + uBlacks * 0.12 * mB;
  float ratio = (Y + delta) / max(Y, 1e-4);
  g = mix(g + delta, g * ratio, 0.6 * smoothstep(0.02, 0.2, Y));

  // --- Tone curve (RGB master composed with R/G/B curves in one LUT)
  g = clamp(g, 0.0, 1.0);
  vec3 cu = g * ((CURVE_N - 1.0) / CURVE_N) + 0.5 / CURVE_N;
  g = vec3(texture(uCurve, vec2(cu.r, 0.5)).r, texture(uCurve, vec2(cu.g, 0.5)).g, texture(uCurve, vec2(cu.b, 0.5)).b);

  // --- Color mixer (HSL per color band)
  if (uHslOn) {
    vec3 hsl = rgb2hsl(g);
    float chroma = max(max(g.r, g.g), g.b) - min(min(g.r, g.g), g.b);
    float cw = smoothstep(0.0, 0.12, chroma);
    vec3 adj = hslAdjust(hsl.x * 360.0) * cw;
    hsl.x = fract(hsl.x + adj.x * (30.0 / 360.0));
    hsl.y = clamp(hsl.y * (1.0 + adj.y), 0.0, 1.0);
    hsl.z = clamp(hsl.z + adj.z * 0.22 * (1.0 - abs(hsl.z * 2.0 - 1.0) * 0.5), 0.0, 1.0);
    g = hsl2rgb(hsl);
  }

  // --- Vibrance (protects already-saturated colors) & Saturation
  float Yv = luma(g);
  float sat = max(max(g.r, g.g), g.b) - min(min(g.r, g.g), g.b);
  float v = uVibrance > 0.0 ? uVibrance * (1.0 - sat) : uVibrance;
  g = mix(vec3(Yv), g, 1.0 + v);
  g = mix(vec3(Yv), g, 1.0 + uSaturation);

  // --- Color grading: shadows / midtones / highlights wheels + global
  float Yg = clamp(luma(g), 0.0, 1.0);
  float width = mix(0.12, 0.5, uBlending);
  float pivot = 0.5 - uBalance * 0.3;
  float t = smoothstep(pivot - width, pivot + width, Yg);
  float wS = (1.0 - t) * (1.0 - t);
  float wH = t * t;
  float wM = 2.0 * t * (1.0 - t);
  g += gradeZone(uGrade[0], wS) + gradeZone(uGrade[1], wM * 1.6) + gradeZone(uGrade[2], wH) + gradeZone(uGrade[3], 1.0);

  // --- Creative LUT (.cube)
  if (uLutAmount > 0.0) {
    vec3 lc = clamp(g, 0.0, 1.0) * ((uLutSize - 1.0) / uLutSize) + 0.5 / uLutSize;
    g = mix(g, texture(uLut, lc).rgb, uLutAmount);
  }

  // --- Digicam glow: highlights spill over their edges
  // (like the noise below, it loses its color with the picture, so black and white stays that)
  float colorful = 1.0 + min(uSaturation, 0.0);
  if (uGlow > 0.0) {
    vec3 spill = texture(uBloom, uv).rgb;
    spill = mix(vec3(luma(spill)), spill, colorful);
    g = 1.0 - (1.0 - clamp(g, 0.0, 1.0)) * (1.0 - spill * uGlow * 0.75);
  }

  // --- Post-crop vignette
  if (uVignette.x != 0.0) {
    vec2 p = frame * 2.0 - 1.0;
    float aspect = uImageSize.x / uImageSize.y;
    float r = uVignette.z;
    vec2 circ = aspect >= 1.0 ? vec2(1.0, 1.0 / aspect) : vec2(aspect, 1.0);
    vec2 q = p * mix(vec2(1.0), circ, max(r, 0.0));
    float n = 2.0 + max(-r, 0.0) * 6.0;
    vec2 aq = abs(q);
    float d = pow(pow(aq.x, n) + pow(aq.y, n), 1.0 / n);
    float mid = mix(0.3, 1.4, uVignette.y);
    float f = mix(0.05, 1.2, uVignette.w);
    float m = smoothstep(mid - f * 0.5, mid + f * 0.5, d);
    if (uVignette.x < 0.0) g *= 1.0 + uVignette.x * m;
    else g = mix(g, vec3(1.0), uVignette.x * m);
  }

  // --- Light leak: warm light creeping in from the edges
  if (uLeak > 0.0) {
    float drift = uTime * 0.35;
    float a = (1.0 - smoothstep(0.0, 0.62, frame.x + (vnoise(vec2(frame.y * 2.2, drift)) - 0.6) * 0.6)) * (0.8 + 0.6 * vnoise(vec2(frame.y * 1.4 + 9.0, drift)));
    float b = (1.0 - smoothstep(0.0, 0.42, 1.0 - frame.x + (vnoise(vec2(frame.y * 3.0 + 20.0, drift * 1.3)) - 0.35) * 0.8)) * 0.9;
    vec3 leak = mix(vec3(1.0, 0.16, 0.03), vec3(1.0, 0.70, 0.30), min(a * a, 1.0)) * a + vec3(1.0, 0.22, 0.30) * b;
    g = 1.0 - (1.0 - clamp(g, 0.0, 1.0)) * (1.0 - clamp(leak * uLeak, 0.0, 1.0));
  }

  // --- Film grain (scaled to the image, so preview and export match)
  if (uGrain.x > 0.0) {
    vec2 px = frame * uImageSize / max(uImageSize.x, uImageSize.y);
    vec2 q = px * (1500.0 / mix(0.6, 3.5, uGrain.y)) + uSeed;
    float gn = mix(vnoise(q), vnoise(q * 2.7 + 31.7), uGrain.z * 0.6) - 0.5;
    float Yn = clamp(luma(g), 0.0, 1.0);
    g += gn * uGrain.x * 0.16 * (0.35 + 2.6 * Yn * (1.0 - Yn));
  }

  // --- Digicam noise: colored specks plus soft blotches, strongest in the dark
  if (uNoise > 0.0) {
    vec2 q = (uPixel > 0.0 ? uv : frame) * uImageSize / max(uImageSize.x, uImageSize.y) * 1100.0 + uSeed;
    vec3 fine = vec3(vnoise(q), vnoise(q + 47.3), vnoise(q + 91.7)) - 0.5;
    vec3 blotch = vec3(vnoise(q * 0.21 + 7.0), vnoise(q * 0.21 + 61.0), vnoise(q * 0.21 + 113.0)) - 0.5;
    vec3 n = mix(vec3(luma(fine)), fine, 0.6) + (blotch - luma(blotch)) * 0.45;
    n = mix(vec3(luma(n)), n, colorful);
    g += n * uNoise * 0.34 * mix(1.0, 0.3, clamp(luma(g), 0.0, 1.0));
  }

  // --- Date stamp: solid characters with a soft halo
  if (uStampOn > 0.0) {
    vec2 sp = (at - uStampRect.xy) / uStampRect.zw;
    vec2 inside = step(vec2(0.0), sp) * step(sp, vec2(1.0));
    vec2 mask = texture(uStamp, clamp(sp, 0.0, 1.0)).rg * inside.x * inside.y * uStampOn;
    g = 1.0 - (1.0 - clamp(g, 0.0, 1.0)) * (1.0 - vec3(1.0, 0.28, 0.04) * mask.g * 0.55);
    g = mix(g, vec3(1.0, 0.56, 0.16), mask.r * 0.95);
  }

  // --- Color map: brightness picks one of five colors
  if (uPalette > 0.0) {
    float t = clamp(luma(clamp(g, 0.0, 1.0)), 0.0, 1.0) * 4.0;
    if (uPalSteps) {
      vec2 cell = floor(uv * cells(uPixel > 0.0 ? pixelCount() : 300.0));
      float dots = fract(dot(mod(cell, 2.0), vec2(0.5, 0.75))) * 0.75 + 0.125; // 2x2 pattern between two colors
      t = floor(t + dots);
    }
    int i = int(min(floor(t), 3.0));
    g = mix(g, mix(uPal[i], uPal[i + 1], t - float(i)), uPalette);
  }

  // --- Tape dropouts: white specks that streak, thickest where the tracking is off
  if (uVhs > 0.0) {
    float tick = floor(uTime * 30.0);
    float line = floor(frame.y * 240.0);
    float band = 1.0 - smoothstep(0.0, 0.05, abs(frame.y - fract(uTime * 0.11 + 0.7)));
    float torn = smoothstep(0.955, 0.985, frame.y);
    float streak = vnoise(vec2(frame.x * 26.0 + hash12(vec2(line, tick)) * 90.0, line + tick * 3.0));
    float off = max(band, torn);
    bool dropout = hash12(vec2(line + 5.0, tick)) > 0.985; // elsewhere only the odd line
    g += smoothstep(0.90 - 0.32 * off, 1.0, streak) * uVhs * (dropout ? 0.8 : off * 0.75);
  }

  // --- Old TV: dark lines, colored stripes and a slow bright bar
  if (uScan > 0.0) {
    float lines = min(270.0 * uImageSize.y / min(uImageSize.x, uImageSize.y), uImageSize.y / 3.0);
    float dark = 0.5 + 0.5 * cos(frame.y * lines * 6.2832);
    float bar = smoothstep(0.75, 1.0, cos((frame.y - uTime * 0.17) * 6.2832));
    g *= (1.0 - uScan * 0.5 * dark) * (1.0 + uScan * (0.22 + 0.12 * bar));
  }

  // --- Fisheye: the edge of the lens
  if (uFisheye > 0.0) {
    vec2 p = (frame - 0.5) * 2.0 * uImageSize / min(uImageSize.x, uImageSize.y);
    float edge = mix(2.6, 1.02, uFisheye);
    g *= 1.0 - smoothstep(edge - 0.09, edge, length(p));
  }

  outColor = vec4(clamp(g, 0.0, 1.0), 1.0);
}`;
