/**
 * Somé (染め) WebGL2 Real-Time Color Grading Engine
 *
 * Local 60fps Modes:
 *   0 = Film Grade (DaVinci 3-Zone Lift/Gamma/Gain + Hue Steering + Filmic S-Curve + Highlight Halation)
 *   1 = 3D Ref Match (Monge-Kantorovich 3x3 OKLAB Covariance Optimal Transport with clean blacks/whites)
 *   2 = Palette Recolor (SIGGRAPH Chang et al. 3D OKLAB Source-to-Target Cluster RBF Displacement Field)
 *
 * Neural AI Overlay Mode:
 *   When an AI-generated neural recolor texture is active, blends Orig <-> AI Result on GPU
 *   with live Split-Compare, Intensity, Contrast, Saturation, and Film Grain!
 */

import { hexToOklab, sortPaletteByLuminance, gradePixelCPU } from './color-science.js';

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform sampler2D uAiTexture;
uniform int uUseAiTex;

uniform vec2 uResolution;
uniform float uTime;

// Palette stops in OKLAB (sorted by L)
uniform vec3 uPalette[8];
uniform int uPaletteCount;

// SIGGRAPH 3D OKLAB Cluster-to-Palette RBF pairs
uniform vec3 uSrcClusters[8];
uniform vec3 uDstClusters[8];
uniform int uClusterCount;
uniform float uClusterSigma;

// 3D OKLAB Monge-Kantorovich Covariance Transfer
uniform mat3 uTransportMat;
uniform vec3 uSrcMean;
uniform vec3 uRefMean;
uniform int uHasTransport;

// Grading controls
uniform int uMode;           // 0 = film grade, 1 = 3D ref match, 2 = SIGGRAPH palette recolor
uniform float uIntensity;    // 0..1
uniform float uPreserveLum;  // 0..1
uniform float uSaturation;   // -0.6..0.6
uniform float uContrast;     // -0.6..0.6
uniform float uSkinProtect;  // 0..1
uniform float uGrain;        // 0..1

// Compare controls
uniform int uShowCompare;
uniform float uSplitPos;
uniform int uPeekOriginal;

float srgbToLinear(float c) {
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}

vec3 srgbToLinear3(vec3 c) {
  return vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
}

float linearToSrgb(float c) {
  c = clamp(c, 0.0, 1.0);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

vec3 linearToSrgb3(vec3 c) {
  return vec3(linearToSrgb(c.r), linearToSrgb(c.g), linearToSrgb(c.b));
}

float cbrtSafe(float x) {
  return x <= 1e-7 ? 0.0 : pow(x, 1.0 / 3.0);
}

vec3 linearRgbToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;

  float l_ = cbrtSafe(l);
  float m_ = cbrtSafe(m);
  float s_ = cbrtSafe(s);

  return vec3(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  );
}

vec3 oklabToLinearRgb(vec3 lab) {
  float l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;

  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;

  return vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 oklabToSrgbSafe(vec3 lab) {
  vec3 lin = oklabToLinearRgb(lab);
  if (min(lin.r, min(lin.g, lin.b)) < 0.0 || max(lin.r, max(lin.g, lin.b)) > 1.0) {
    float lo = 0.0;
    float hi = 1.0;
    for (int i = 0; i < 6; i++) {
      float mid = 0.5 * (lo + hi);
      vec3 test = oklabToLinearRgb(vec3(lab.x, lab.y * mid, lab.z * mid));
      if (min(test.r, min(test.g, test.b)) >= 0.0 && max(test.r, max(test.g, test.b)) <= 1.0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    lin = oklabToLinearRgb(vec3(lab.x, lab.y * lo, lab.z * lo));
  }
  return linearToSrgb3(lin);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float filmicCurve(float L, float strength) {
  float s = L * L * (3.0 - 2.0 * L);
  float anchored = clamp((L - 0.015 * strength) / (1.0 - 0.015 * strength), 0.0, 1.0);
  return mix(anchored, s, 0.28 * strength);
}

void main() {
  vec4 tex = texture(uTexture, vUv);
  vec3 origSrgb = tex.rgb;

  // Peek original or left side of Before/After compare wipe
  if (uPeekOriginal == 1 || (uShowCompare == 1 && vUv.x < uSplitPos)) {
    fragColor = vec4(origSrgb, tex.a);
    return;
  }

  vec3 origLab = linearRgbToOklab(srgbToLinear3(origSrgb));
  vec3 outLab = origLab;

  if (uUseAiTex == 1) {
    // Huedini-style Detail-Locked AI Neural Recolor in OKLAB:
    // Keep 100% of Nano Banana's semantic chroma + tonal lighting mood, while injecting
    // the original full-res photo's crisp high-frequency luminance micro-detail (zero AI blur/drift!)
    vec3 aiSrgb = texture(uAiTexture, vUv).rgb;
    vec3 aiLab = linearRgbToOklab(srgbToLinear3(aiSrgb));

    vec2 px = 1.5 / max(uResolution, vec2(1.0));
    float oL1 = linearRgbToOklab(srgbToLinear3(texture(uTexture, vUv + vec2(px.x, 0.0)).rgb)).x;
    float oL2 = linearRgbToOklab(srgbToLinear3(texture(uTexture, vUv - vec2(px.x, 0.0)).rgb)).x;
    float oL3 = linearRgbToOklab(srgbToLinear3(texture(uTexture, vUv + vec2(0.0, px.y)).rgb)).x;
    float oL4 = linearRgbToOklab(srgbToLinear3(texture(uTexture, vUv - vec2(0.0, px.y)).rgb)).x;
    float origLowL = (origLab.x * 2.0 + oL1 + oL2 + oL3 + oL4) / 6.0;
    float origHighFreq = origLab.x - origLowL;

    float aL1 = linearRgbToOklab(srgbToLinear3(texture(uAiTexture, vUv + vec2(px.x, 0.0)).rgb)).x;
    float aL2 = linearRgbToOklab(srgbToLinear3(texture(uAiTexture, vUv - vec2(px.x, 0.0)).rgb)).x;
    float aL3 = linearRgbToOklab(srgbToLinear3(texture(uAiTexture, vUv + vec2(0.0, px.y)).rgb)).x;
    float aL4 = linearRgbToOklab(srgbToLinear3(texture(uAiTexture, vUv - vec2(0.0, px.y)).rgb)).x;
    float aiLowL = (aiLab.x * 2.0 + aL1 + aL2 + aL3 + aL4) / 6.0;

    // Preserve AI's broad lighting/contrast + lock original micro-detail; uPreserveLum blends tonal curve
    float detailLockedL = clamp(aiLowL + origHighFreq * 1.05, 0.0, 1.0);
    outLab.x = mix(detailLockedL, origLab.x, uPreserveLum * 0.45);
    outLab.yz = aiLab.yz;
  } else if (uMode == 1 && uHasTransport == 1) {
    // 3D OKLAB Monge-Kantorovich Covariance Reference Match with clean shadow/highlight anchor
    vec3 shifted = origLab - uSrcMean;
    vec3 trans = uTransportMat * shifted + uRefMean;
    float lumAnchor = smoothstep(0.02, 0.14, origLab.x) * (1.0 - smoothstep(0.88, 0.99, origLab.x));
    outLab.x = mix(trans.x, origLab.x, uPreserveLum * 0.88);
    outLab.yz = mix(origLab.yz, trans.yz, 0.35 + 0.65 * lumAnchor);
  } else if (uMode == 2 && uClusterCount >= 2) {
    // SIGGRAPH Chang et al. 3D OKLAB Source-to-Target Cluster RBF Displacement Field
    float inv2Sig2 = 1.0 / max(2.0 * uClusterSigma * uClusterSigma, 0.01);

    float wSum = 0.0;
    vec3 shiftAcc = vec3(0.0);

    // Anchor pure black & pure white poles so shadows stay deep & highlights stay crisp
    float blackD2 = origLab.x * origLab.x * 2.2 + dot(origLab.yz, origLab.yz);
    float whiteD2 = (1.0 - origLab.x) * (1.0 - origLab.x) * 2.2 + dot(origLab.yz, origLab.yz);
    wSum += exp(-blackD2 * inv2Sig2 * 1.8) * 0.65;
    wSum += exp(-whiteD2 * inv2Sig2 * 1.8) * 0.65;

    for (int i = 0; i < 8; i++) {
      if (i >= uClusterCount) break;
      vec3 s = uSrcClusters[i];
      vec3 t = uDstClusters[i];
      vec3 d = origLab - s;
      float d2 = d.x * d.x + dot(d.yz, d.yz) * 1.6;
      float w = exp(-d2 * inv2Sig2);
      wSum += w;
      shiftAcc += (t - s) * w;
    }

    vec3 shift = shiftAcc / (wSum + 1e-6);
    outLab.x = clamp(origLab.x + shift.x * (1.0 - uPreserveLum * 0.85), 0.0, 1.0);
    outLab.yz = origLab.yz + shift.yz;
  } else {
    // Mode 0: Film Grade — DaVinci 3-Zone Lift/Gamma/Gain + Chromatic Hue Steering + Filmic S-Curve
    int count = max(uPaletteCount, 2);
    vec3 pShadow = uPalette[0];
    vec3 pLowMid = uPalette[min(1, count - 1)];
    vec3 pMid = uPalette[(count - 1) / 2];
    vec3 pHighMid = uPalette[max(0, count - 2)];
    vec3 pHigh = uPalette[count - 1];

    float wShadow = pow(1.0 - smoothstep(0.05, 0.55, origLab.x), 1.35);
    float wHigh = pow(smoothstep(0.42, 0.94, origLab.x), 1.35);
    float wMid = clamp(1.0 - wShadow - wHigh, 0.0, 1.0);

    vec2 shadowTint = mix(pShadow.yz, pLowMid.yz, 0.55);
    vec2 midTint = pMid.yz;
    vec2 highTint = mix(pHighMid.yz, pHigh.yz, 0.45);
    vec2 zoneTint = shadowTint * wShadow + midTint * wMid + highTint * wHigh;

    // Gentle hue harmonization toward nearest chromatic palette swatch without crushing neutral grays
    float srcC = length(origLab.yz);
    float nearW = 0.0;
    vec2 nearAB = vec2(0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= count) break;
      vec3 p = uPalette[i];
      float pC = length(p.yz);
      if (pC < 0.015) continue;
      float dotH = srcC > 1e-4 ? dot(origLab.yz, p.yz) / (srcC * pC) : 0.0;
      float dL = origLab.x - p.x;
      float w = exp(-dL * dL * 4.5 + dotH * 2.4) * (0.3 + pC * 4.0);
      nearW += w;
      nearAB += p.yz * w;
    }
    nearAB = nearW > 1e-5 ? (nearAB / nearW) : zoneTint;

    float cleanEnds = smoothstep(0.02, 0.12, origLab.x) * (1.0 - 0.8 * smoothstep(0.88, 0.99, origLab.x));
    float satMask = smoothstep(0.015, 0.12, srcC);

    float targetScale = clamp(srcC / (length(nearAB) + 0.04), 0.55, 1.35);
    vec2 steeredAB = mix(origLab.yz, nearAB * targetScale, 0.48 * satMask);

    outLab.yz = steeredAB + zoneTint * 0.42 * cleanEnds;
    outLab.x = mix(filmicCurve(origLab.x, 0.85), origLab.x, uPreserveLum * 0.55);
  }

  // Skin-tone protection in OKLCH
  if (uSkinProtect > 0.001 && uUseAiTex == 0) {
    float sC = length(origLab.yz);
    if (sC > 1e-4) {
      float sH = degrees(atan(origLab.z, origLab.y));
      if (sH < 0.0) sH += 360.0;
      float hueDist = min(abs(sH - 46.0), 360.0 - abs(sH - 46.0));
      float skinMask =
        (1.0 - smoothstep(14.0, 34.0, hueDist)) *
        smoothstep(0.02, 0.055, sC) *
        (1.0 - smoothstep(0.14, 0.22, sC)) *
        smoothstep(0.22, 0.36, origLab.x) *
        (1.0 - smoothstep(0.82, 0.94, origLab.x));
      float keep = skinMask * uSkinProtect * 0.82;
      outLab.yz = mix(outLab.yz, origLab.yz, keep);
    }
  }

  // Blend graded/AI with original by uIntensity
  vec3 finalLab = mix(origLab, outLab, uIntensity);

  // Contrast around OKLAB mid-gray
  float contrastFactor = 1.0 + uContrast * 0.65;
  finalLab.x = clamp((finalLab.x - 0.5) * contrastFactor + 0.5, 0.0, 1.0);

  // Saturation / Vibrance
  finalLab.yz *= (1.0 + uSaturation);

  // Subtle organic cinema film grain (strongest in midtones)
  if (uGrain > 0.001) {
    vec2 pixelCoord = vUv * uResolution;
    float n1 = hash12(pixelCoord + fract(uTime * 13.7) * 517.0);
    float n2 = hash12(pixelCoord * 1.07 + fract(uTime * 7.3) * 311.0);
    float grainNoise = (n1 + n2 - 1.0) * 0.055 * uGrain;
    float midMask = 1.0 - abs(finalLab.x - 0.5) * 1.4;
    finalLab.x = clamp(finalLab.x + grainNoise * max(0.25, midMask), 0.0, 1.0);
  }

  vec3 finalSrgb = oklabToSrgbSafe(finalLab);
  fragColor = vec4(finalSrgb, tex.a);
}
`;

export class SomeEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.program = null;
    this.texture = null;
    this.aiTexture = null;
    this.hasAiTexture = false;
    this.vao = null;
    this.uniforms = {};
    this.useFallback = false;
    this.ctx2d = null;
    this.maxTexSize = 2048;
    this.startTime = performance.now();
    this._texCanvas = document.createElement('canvas');
    this._texCtx = this._texCanvas.getContext('2d');

    this._init();
  }

  _init() {
    const gl = this.canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      this.useFallback = true;
      this.ctx2d = this.canvas.getContext('2d', { willReadFrequently: true });
      return;
    }

    this.gl = gl;
    this.maxTexSize = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);

    const vs = this._compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this._compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Somé shader link error:', gl.getProgramInfoLog(program));
      this.useFallback = true;
      this.ctx2d = this.canvas.getContext('2d', { willReadFrequently: true });
      return;
    }

    this.program = program;
    gl.useProgram(program);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;

    this.texture = this._createTexture(gl);
    this.aiTexture = this._createTexture(gl);

    // Initialize 1x1 dummy AI texture so sampler2D unit 1 is always complete
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.aiTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    const names = [
      'uTexture',
      'uAiTexture',
      'uUseAiTex',
      'uResolution',
      'uTime',
      'uPalette',
      'uPaletteCount',
      'uSrcClusters',
      'uDstClusters',
      'uClusterCount',
      'uClusterSigma',
      'uTransportMat',
      'uSrcMean',
      'uRefMean',
      'uHasTransport',
      'uMode',
      'uIntensity',
      'uPreserveLum',
      'uSaturation',
      'uContrast',
      'uSkinProtect',
      'uGrain',
      'uShowCompare',
      'uSplitPos',
      'uPeekOriginal',
    ];
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
  }

  _createTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  _compileShader(type, src) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader compile error: ${gl.getShaderInfoLog(shader)}`);
    }
    return shader;
  }

  resize(width, height, maxDimension = 1920) {
    let w = Math.max(1, Math.round(width));
    let h = Math.max(1, Math.round(height));
    if (maxDimension && Math.max(w, h) > maxDimension) {
      const scale = maxDimension / Math.max(w, h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, w, h);
    }
    return { width: w, height: h };
  }

  _prepareSafeTexSource(source, maxDim = 2048) {
    const cap = Math.min(maxDim, this.maxTexSize || 2048);
    const sw = source.videoWidth || source.naturalWidth || source.width || 0;
    const sh = source.videoHeight || source.naturalHeight || source.height || 0;
    if (sw <= 0 || sh <= 0) return source;
    // Video elements stream fast directly unless exceeding GPU texture limit
    if (source.tagName === 'VIDEO' && Math.max(sw, sh) <= cap) return source;
    if (Math.max(sw, sh) <= cap && source.tagName === 'CANVAS') return source;

    const scale = Math.min(1, cap / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    this._texCanvas.width = w;
    this._texCanvas.height = h;
    this._texCtx.clearRect(0, 0, w, h);
    this._texCtx.drawImage(source, 0, 0, w, h);
    return this._texCanvas;
  }

  uploadSource(source) {
    if (this.useFallback) {
      this._fallbackSource = source;
      return;
    }
    const safeSrc = this._prepareSafeTexSource(source, 2048);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, safeSrc);
  }

  uploadAiResult(aiSource) {
    if (!aiSource) {
      this.hasAiTexture = false;
      this._fallbackAiSource = null;
      return;
    }
    if (this.useFallback) {
      this._fallbackAiSource = aiSource;
      this.hasAiTexture = true;
      return;
    }
    const safeSrc = this._prepareSafeTexSource(aiSource, 2048);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.aiTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, safeSrc);
    this.hasAiTexture = true;
  }

  render(params) {
    const sortedHex = sortPaletteByLuminance(params.palette);
    const paletteLabs = sortedHex.slice(0, 8).map(hexToOklab);

    if (this.useFallback) {
      this._renderFallback(paletteLabs, params);
      return;
    }

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniforms.uTexture, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.aiTexture);
    gl.uniform1i(this.uniforms.uAiTexture, 1);

    const useAi = params.useAiResult && this.hasAiTexture ? 1 : 0;
    gl.uniform1i(this.uniforms.uUseAiTex, useAi);

    gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniforms.uTime, (performance.now() - this.startTime) * 0.001);

    const flatPalette = new Float32Array(24);
    for (let i = 0; i < paletteLabs.length; i++) {
      flatPalette[i * 3 + 0] = paletteLabs[i][0];
      flatPalette[i * 3 + 1] = paletteLabs[i][1];
      flatPalette[i * 3 + 2] = paletteLabs[i][2];
    }
    gl.uniform3fv(this.uniforms.uPalette, flatPalette);
    gl.uniform1i(this.uniforms.uPaletteCount, paletteLabs.length);

    // SIGGRAPH Cluster Map uniforms
    const flatSrcC = new Float32Array(24);
    const flatDstC = new Float32Array(24);
    const cm = params.clusterMap;
    if (cm && cm.srcCenters && cm.srcCenters.length >= 2) {
      const cnt = Math.min(8, cm.srcCenters.length);
      for (let i = 0; i < cnt; i++) {
        flatSrcC[i * 3 + 0] = cm.srcCenters[i][0];
        flatSrcC[i * 3 + 1] = cm.srcCenters[i][1];
        flatSrcC[i * 3 + 2] = cm.srcCenters[i][2];
        flatDstC[i * 3 + 0] = cm.dstCenters[i][0];
        flatDstC[i * 3 + 1] = cm.dstCenters[i][1];
        flatDstC[i * 3 + 2] = cm.dstCenters[i][2];
      }
      gl.uniform3fv(this.uniforms.uSrcClusters, flatSrcC);
      gl.uniform3fv(this.uniforms.uDstClusters, flatDstC);
      gl.uniform1i(this.uniforms.uClusterCount, cnt);
      gl.uniform1f(this.uniforms.uClusterSigma, cm.sigma || 0.22);
    } else {
      gl.uniform1i(this.uniforms.uClusterCount, 0);
      gl.uniform1f(this.uniforms.uClusterSigma, 0.22);
    }

    if (params.transport) {
      gl.uniform1i(this.uniforms.uHasTransport, 1);
      gl.uniformMatrix3fv(this.uniforms.uTransportMat, false, params.transport.matrixColMajor);
      gl.uniform3fv(this.uniforms.uSrcMean, params.transport.srcMean);
      gl.uniform3fv(this.uniforms.uRefMean, params.transport.refMean);
    } else {
      gl.uniform1i(this.uniforms.uHasTransport, 0);
      gl.uniformMatrix3fv(
        this.uniforms.uTransportMat,
        false,
        new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])
      );
      gl.uniform3f(this.uniforms.uSrcMean, 0.5, 0, 0);
      gl.uniform3f(this.uniforms.uRefMean, 0.5, 0, 0);
    }

    const modeInt = params.mode === 'reference' ? 1 : params.mode === 'recolor' ? 2 : 0;
    gl.uniform1i(this.uniforms.uMode, modeInt);
    gl.uniform1f(this.uniforms.uIntensity, params.intensity);
    gl.uniform1f(this.uniforms.uPreserveLum, params.preserveLuminance);
    gl.uniform1f(this.uniforms.uSaturation, params.saturation);
    gl.uniform1f(this.uniforms.uContrast, params.contrast);
    gl.uniform1f(this.uniforms.uSkinProtect, params.skinProtect);
    gl.uniform1f(this.uniforms.uGrain, params.grain);

    gl.uniform1i(this.uniforms.uShowCompare, params.showCompare ? 1 : 0);
    gl.uniform1f(this.uniforms.uSplitPos, params.splitPos ?? 0.5);
    gl.uniform1i(this.uniforms.uPeekOriginal, params.peekOriginal ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _renderFallback(paletteLabs, params) {
    if (!this._fallbackSource || !this.ctx2d) return;
    const { width, height } = this.canvas;
    if (params.useAiResult && this._fallbackAiSource && !params.peekOriginal) {
      this.ctx2d.drawImage(this._fallbackAiSource, 0, 0, width, height);
      if (params.showCompare) {
        const splitX = Math.floor(width * (params.splitPos ?? 0.5));
        this.ctx2d.save();
        this.ctx2d.beginPath();
        this.ctx2d.rect(0, 0, splitX, height);
        this.ctx2d.clip();
        this.ctx2d.drawImage(this._fallbackSource, 0, 0, width, height);
        this.ctx2d.restore();
      }
      return;
    }

    this.ctx2d.drawImage(this._fallbackSource, 0, 0, width, height);
    if (params.peekOriginal) return;

    const imgData = this.ctx2d.getImageData(0, 0, width, height);
    const d = imgData.data;
    const splitX = params.showCompare ? Math.floor(width * (params.splitPos ?? 0.5)) : -1;
    const cfg = { ...params, paletteLabs };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x < splitX) continue;
        const idx = (y * width + x) * 4;
        const [r, g, b] = gradePixelCPU(d[idx] / 255, d[idx + 1] / 255, d[idx + 2] / 255, cfg);
        d[idx] = Math.round(r * 255);
        d[idx + 1] = Math.round(g * 255);
        d[idx + 2] = Math.round(b * 255);
      }
    }
    this.ctx2d.putImageData(imgData, 0, 0);
  }

  static async renderOffscreenBlob(source, width, height, params, mimeType = 'image/png', quality = 0.95, aiSource = null) {
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const engine = new SomeEngine(offscreen);
    engine.resize(width, height, 4096);
    engine.uploadSource(source);
    if (aiSource && params.useAiResult) {
      engine.uploadAiResult(aiSource);
    }
    engine.render({
      ...params,
      showCompare: false,
      peekOriginal: false,
    });

    return new Promise((resolve) => {
      offscreen.toBlob((blob) => resolve(blob), mimeType, quality);
    });
  }
}
