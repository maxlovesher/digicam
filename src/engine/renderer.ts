import { buildCurveLut, CURVE_LUT_SIZE } from '../lib/curve';
import { getLut, type Lut } from '../lib/luts';
import { paletteOf, paletteRgb } from '../lib/lofi';
import { GRADE_ZONES, HSL_COLORS, type Settings } from '../lib/types';
import { stampText } from '../lib/stamp';
import { BLUR_FRAG, BRIGHT_FRAG, COPY_FRAG, MAIN_FRAG, VERT } from './shaders';
import { drawStamp, STAMP_SCALE } from './stamp';

export type ImageSource = ImageBitmap | HTMLCanvasElement | OffscreenCanvas;

interface Target {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
}

/** A blurred copy of the source at one scale; `b` is scratch space for the separable passes. */
interface BlurLevel {
  a: Target;
  b: Target;
  passes: number;
}

/** Long edge (px) and pass count of each blur level: texture detail, clarity, dehaze. */
const BLUR_LEVELS: [number, number][] = [
  [1024, 1],
  [160, 2],
  [40, 2],
];

/** Long edge (px) of the digicam glow, and how far apart each blur pass samples to spread it wide. */
const BLOOM_EDGE = 512;
const BLOOM_STEPS = [1, 2, 4];

/** The moment of the tape and glitch effects that still pictures show. */
const STILL_TIME = 0.4;

const unit = (v: number) => Math.min(1, Math.max(0, v / 100));

class Program {
  readonly prog: WebGLProgram;
  private locs = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string) {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Shader link failed: ${gl.getProgramInfoLog(prog)}`);
    this.prog = prog;
  }

  loc(name: string): WebGLUniformLocation | null {
    if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.prog, name));
    return this.locs.get(name)!;
  }
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(sh)}`);
  return sh;
}

/**
 * GPU develop engine: load an image (or a video frame) once, then render any Settings to its canvas.
 * Loading a same-sized frame again reuses every GPU buffer, so video playback stays cheap.
 */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly maxSize: number;
  /** When the loaded picture was taken; the date stamp shows it. */
  stampDate: number | null = null;
  /** Shows the picture as in a mirror. The date stamp stays readable. */
  mirror = false;
  /** Seconds into the video, which moves the noise, the tape and the glitches. null = a still picture. */
  time: number | null = null;
  private gl: WebGL2RenderingContext;
  private main: Program;
  private blur: Program;
  private copy: Program;
  private bright: Program;
  private src: WebGLTexture | null = null;
  private blurs: BlurLevel[] = [];
  private bloom: BlurLevel | null = null;
  private bloomReady = false;
  private stampTex: WebGLTexture;
  private stampKey = '';
  private stampAspect = 1;
  private curveTex: WebGLTexture;
  private curveKey = '';
  private lutTex: WebGLTexture;
  private lutKey = '';
  private lutSize = 2;
  private imgW = 0;
  private imgH = 0;

  constructor(canvas: HTMLCanvasElement = document.createElement('canvas')) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.main = new Program(gl, VERT, MAIN_FRAG);
    this.blur = new Program(gl, VERT, BLUR_FRAG);
    this.copy = new Program(gl, VERT, COPY_FRAG);
    this.bright = new Program(gl, VERT, BRIGHT_FRAG);
    this.curveTex = this.createTexture(false);
    this.stampTex = this.createTexture(true);
    this.lutTex = gl.createTexture()!;
    // 2³ identity so the sampler always has something valid bound
    this.uploadLut(2, new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 0, 0, 0, 255, 255, 0, 255, 0, 255, 255, 255, 255, 255]));
    const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    this.maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), dims[0], dims[1], 16384);
  }

  get width() {
    return this.imgW;
  }
  get height() {
    return this.imgH;
  }

  setImage(img: ImageSource): void {
    const gl = this.gl;
    const w = img.width;
    const h = img.height;
    const reuse = this.src !== null && w === this.imgW && h === this.imgH;
    this.imgW = w;
    this.imgH = h;
    this.bloomReady = false;

    if (reuse) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.src);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } else {
      if (this.src) gl.deleteTexture(this.src);
      this.src = this.createTexture(true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      for (const level of this.blurs) {
        this.deleteTarget(level.a);
        this.deleteTarget(level.b);
      }
      this.dropBloom();
      // Blur sizes are relative to the image, so the look is the same at preview and export size.
      this.blurs = BLUR_LEVELS.map(([edge, passes]) => this.createLevel(edge, passes));
    }
    // createTarget() rebinds TEXTURE0, so bind the source again before building its mipmaps —
    // without them the (mipmapped) source texture is incomplete and samples as black.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const level of this.blurs) this.runBlur(level);
  }

  render(s: Settings, width = this.imgW, height = this.imgH): void {
    if (!this.src) return;
    const { gl, canvas } = this;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.updateCurve(s);
    const lut = s.lut.id && s.lut.amount > 0 ? getLut(s.lut.id) : undefined;
    this.updateLut(lut);
    const d = s.digicam;
    if (d.glow > 0) this.updateBloom();
    if (d.stamp > 0) this.updateStamp(stampText(d, this.stampDate));

    const p = this.main;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(p.prog);

    // Unit 5 is the LUT. With no glow yet, any valid texture will do for uBloom: it isn't read.
    const textures: [string, number, WebGLTexture][] = [
      ['uSrc', 0, this.src],
      ['uBlurS', 1, this.blurs[0].a.tex],
      ['uBlurM', 2, this.blurs[1].a.tex],
      ['uBlurL', 3, this.blurs[2].a.tex],
      ['uCurve', 4, this.curveTex],
      ['uBloom', 6, (this.bloom ?? this.blurs[0]).a.tex],
      ['uStamp', 7, this.stampTex],
    ];
    for (const [name, i, tex] of textures) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(p.loc(name), i);
    }
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    gl.uniform1i(p.loc('uLut'), 5);

    const f = (name: string, v: number) => gl.uniform1f(p.loc(name), v);
    f('uExposure', s.exposure);
    f('uContrast', s.contrast / 100);
    f('uHighlights', s.highlights / 100);
    f('uShadows', s.shadows / 100);
    f('uWhites', s.whites / 100);
    f('uBlacks', s.blacks / 100);
    f('uTemp', s.temp / 100);
    f('uTint', s.tint / 100);
    f('uVibrance', s.vibrance / 100);
    f('uSaturation', s.saturation / 100);
    f('uTexture', s.texture / 100);
    f('uClarity', s.clarity / 100);
    f('uDehaze', s.dehaze / 100);
    f('uBlending', s.grading.blending / 100);
    f('uBalance', s.grading.balance / 100);
    f('uLutAmount', lut ? s.lut.amount / 100 : 0);
    f('uLutSize', this.lutSize);
    const v = s.vignette;
    gl.uniform4f(p.loc('uVignette'), v.amount / 100, v.midpoint / 100, v.roundness / 100, v.feather / 100);
    const gr = s.grain;
    gl.uniform3f(p.loc('uGrain'), gr.amount / 100, gr.size / 100, gr.roughness / 100);
    gl.uniform2f(p.loc('uImageSize'), this.imgW, this.imgH);
    f('uFlash', unit(d.flash));
    f('uGlow', unit(d.glow));
    f('uFringe', unit(d.fringe));
    f('uNoise', unit(d.noise));
    f('uLowres', unit(d.lowres));
    f('uStampOn', unit(d.stamp));
    gl.uniform4f(p.loc('uStampRect'), ...this.stampRect());
    gl.uniform1i(p.loc('uMirror'), this.mirror ? 1 : 0);
    // Stills get a moment where every effect shows. The noise repeats after a few seconds, which nobody can see.
    const frame = this.time === null ? 0 : Math.floor(this.time * 30) + 1;
    gl.uniform2f(p.loc('uSeed'), (frame * 73) % 199, (frame * 131) % 211);
    f('uTime', this.time === null ? STILL_TIME : this.time % 200);
    const l = s.lofi;
    f('uVhs', unit(l.vhs));
    f('uGlitch', unit(l.glitch));
    f('uPixel', unit(l.pixel));
    f('uCrush', unit(l.crush));
    f('uScan', unit(l.scan));
    f('uFisheye', unit(l.fisheye));
    f('uLeak', unit(l.leak));
    f('uSmear', unit(l.smear));
    f('uMush', unit(l.mush));
    const palette = paletteOf(l.palette);
    f('uPalette', unit(l.paletteAmount));
    gl.uniform1i(p.loc('uPalSteps'), palette.steps ? 1 : 0);
    gl.uniform3fv(p.loc('uPal'), paletteRgb(palette));

    const hsl = new Float32Array(24);
    let hslOn = false;
    HSL_COLORS.forEach((c, i) => {
      const a = s.hsl[c];
      hsl.set([a.hue / 100, a.sat / 100, a.lum / 100], i * 3);
      if (a.hue || a.sat || a.lum) hslOn = true;
    });
    gl.uniform1i(p.loc('uHslOn'), hslOn ? 1 : 0);
    gl.uniform3fv(p.loc('uHsl'), hsl);

    const grade = new Float32Array(12);
    GRADE_ZONES.forEach((z, i) => {
      const g = s.grading[z];
      grade.set([g.hue, g.sat / 100, g.lum / 100], i * 3);
    });
    gl.uniform3fv(p.loc('uGrade'), grade);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Reads the last render back as RGBA rows, top row first. */
  readPixels(): Uint8ClampedArray {
    const { gl } = this;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const flipped = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, flipped);
    const out = new Uint8ClampedArray(w * h * 4);
    const row = w * 4;
    for (let y = 0; y < h; y++) out.set(flipped.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    return out;
  }

  toBlob(type: string, quality?: number): Promise<Blob> {
    return new Promise((resolve, reject) =>
      this.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality),
    );
  }

  dispose(): void {
    const gl = this.gl;
    if (this.src) gl.deleteTexture(this.src);
    for (const level of this.blurs) {
      this.deleteTarget(level.a);
      this.deleteTarget(level.b);
    }
    this.dropBloom();
    gl.deleteTexture(this.curveTex);
    gl.deleteTexture(this.stampTex);
    gl.deleteTexture(this.lutTex);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private updateCurve(s: Settings) {
    const key = JSON.stringify(s.curve);
    if (key === this.curveKey) return;
    this.curveKey = key;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CURVE_LUT_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildCurveLut(s.curve));
  }

  /** Builds the glow the first time a look needs it for this picture, so other looks don't pay for it. */
  private updateBloom() {
    if (this.bloomReady) return;
    this.bloomReady = true;
    this.bloom ??= this.createLevel(BLOOM_EDGE, 1);
    const { a, b } = this.bloom;
    this.pass(a, this.bright, this.src!);
    for (const step of BLOOM_STEPS) {
      this.pass(b, this.blur, a.tex, [step / a.w, 0]);
      this.pass(a, this.blur, b.tex, [0, step / a.h]);
    }
  }

  private dropBloom() {
    if (this.bloom) {
      this.deleteTarget(this.bloom.a);
      this.deleteTarget(this.bloom.b);
    }
    this.bloom = null;
    this.bloomReady = false;
  }

  private updateStamp(text: string) {
    if (text === this.stampKey) return;
    this.stampKey = text;
    const gl = this.gl;
    const mask = drawStamp(text);
    this.stampAspect = mask.width / mask.height;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.stampTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Bottom right corner, sized by the picture's short side so preview and export match. */
  private stampRect(): [number, number, number, number] {
    const { imgW, imgH } = this;
    const short = Math.min(imgW, imgH);
    let h = short * 0.042 * STAMP_SCALE;
    let w = h * this.stampAspect;
    const fit = Math.min(1, (imgW * 0.92) / w); // long texts shrink to fit
    w *= fit;
    h *= fit;
    const margin = short * 0.04;
    return [(imgW - margin - w) / imgW, (imgH - margin - h) / imgH, w / imgW, h / imgH];
  }

  /** Uploads the LUT only when it changes; when off, the old texture just sits unused. */
  private updateLut(lut: Lut | undefined) {
    if (!lut || lut.id === this.lutKey) return;
    this.lutKey = lut.id;
    this.uploadLut(lut.size, lut.data);
  }

  /** RGB bytes, red fastest — the .cube order maps directly onto a 3D texture's x/y/z. */
  private uploadLut(size: number, data: Uint8Array) {
    const gl = this.gl;
    this.lutSize = size;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, size, size, size, 0, gl.RGB, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  }

  private createTexture(mipmap: boolean): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Two scratch targets whose long edge is at most `edge`. */
  private createLevel(edge: number, passes: number): BlurLevel {
    const scale = Math.min(1, edge / Math.max(this.imgW, this.imgH));
    const w = Math.max(1, Math.round(this.imgW * scale));
    const h = Math.max(1, Math.round(this.imgH * scale));
    return { a: this.createTarget(w, h), b: this.createTarget(w, h), passes };
  }

  private createTarget(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.createTexture(false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  private deleteTarget(t: Target) {
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
  }

  private pass(target: Target, prog: Program, input: WebGLTexture, dir?: [number, number]) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, target.w, target.h);
    gl.useProgram(prog.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input);
    gl.uniform1i(prog.loc('uTex'), 0);
    if (dir) gl.uniform2f(prog.loc('uDir'), dir[0], dir[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private runBlur({ a, b, passes }: BlurLevel) {
    this.pass(a, this.copy, this.src!);
    for (let i = 0; i < passes; i++) {
      this.pass(b, this.blur, a.tex, [1 / a.w, 0]);
      this.pass(a, this.blur, b.tex, [0, 1 / a.h]);
    }
  }
}
