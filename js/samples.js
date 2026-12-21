/**
 * Built-in Rich Procedural Sample Scenes (Images + Live Animated Video Canvas)
 * Allows instant offline testing of both Photo & Video color grading and Reference Matching
 * with rich lighting, skin tones, sky gradients, foliage, architecture, and neon reflections.
 */

export const SAMPLE_MEDIA = [
  {
    id: 'neon-street',
    name: 'Cyber Alley',
    type: 'image',
    width: 1280,
    height: 800,
    description: 'Rainy dusk cityscape with streetlights & reflections',
  },
  {
    id: 'golden-coast',
    name: 'Coastal Cliffs',
    type: 'image',
    width: 1280,
    height: 800,
    description: 'Sunlit ocean, warm sandstone cliffs, pine trees & sky',
  },
  {
    id: 'studio-portrait',
    name: 'Studio Portrait',
    type: 'image',
    width: 1280,
    height: 800,
    description: 'Key-lit portrait silhouette & warm skin tones for skin protection test',
  },
  {
    id: 'motion-reel',
    name: 'Motion Reel (Live Video)',
    type: 'video-sim',
    width: 960,
    height: 540,
    duration: 12,
    description: 'Real-time 60fps cinematic motion scene for frame-by-frame video grading',
  },
];

export const SAMPLE_REFERENCES = [
  {
    id: 'ref-monet',
    name: 'Impressionist Dawn',
    palette: ['#182640', '#385C7D', '#6E9A9E', '#E39D7B', '#F9DFB8'],
  },
  {
    id: 'ref-blade',
    name: 'Rainy Neon Still',
    palette: ['#0B0D1A', '#1A3459', '#257D96', '#EB4D7B', '#FFD9B3'],
  },
  {
    id: 'ref-desert',
    name: 'Sahara Editorial',
    palette: ['#24150E', '#6B3B22', '#B86E3D', '#E3AA6B', '#FAF0D7'],
  },
  {
    id: 'ref-botanical',
    name: 'Emerald Greenhouse',
    palette: ['#0C1C15', '#1F4A36', '#467D5C', '#A6B88A', '#F0EFE2'],
  },
];

/**
 * Draw one of the rich procedural sample scenes onto an offscreen canvas.
 */
export function renderSampleImage(sampleId) {
  const meta = SAMPLE_MEDIA.find((s) => s.id === sampleId) || SAMPLE_MEDIA[0];
  const canvas = document.createElement('canvas');
  canvas.width = meta.width;
  canvas.height = meta.height;
  const ctx = canvas.getContext('2d');

  if (sampleId === 'golden-coast') {
    drawCoastalLandscape(ctx, canvas.width, canvas.height);
  } else if (sampleId === 'studio-portrait') {
    drawStudioPortrait(ctx, canvas.width, canvas.height);
  } else {
    drawNeonCityscape(ctx, canvas.width, canvas.height, 0);
  }
  return canvas;
}

/**
 * Draw a synthetic Reference Image thumbnail (painterly gradient composition) for quick reference testing.
 */
export function renderSampleReference(refId) {
  const ref = SAMPLE_REFERENCES.find((r) => r.id === refId) || SAMPLE_REFERENCES[0];
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  const [c0, c1, c2, c3, c4] = ref.palette;

  // Painterly banded sky/horizon/foreground composition so covariance stats are realistic
  const sky = ctx.createLinearGradient(0, 0, 0, 190);
  sky.addColorStop(0, c1);
  sky.addColorStop(0.55, c2);
  sky.addColorStop(0.88, c3);
  sky.addColorStop(1, c4);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 480, 300);

  // Glowing orb / sun
  const orb = ctx.createRadialGradient(330, 115, 10, 330, 115, 140);
  orb.addColorStop(0, c4);
  orb.addColorStop(0.45, c3);
  orb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, 480, 300);

  // Layered silhouettes
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.quadraticCurveTo(130, 145, 250, 190);
  ctx.quadraticCurveTo(380, 230, 480, 175);
  ctx.lineTo(480, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = c0;
  ctx.beginPath();
  ctx.moveTo(0, 245);
  ctx.quadraticCurveTo(170, 210, 340, 255);
  ctx.lineTo(480, 235);
  ctx.lineTo(480, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

/**
 * Draw frame at time `t` (seconds) for the Live Motion Reel video simulator.
 */
export function drawMotionReelFrame(ctx, w, h, t) {
  drawNeonCityscape(ctx, w, h, t);
}

function drawNeonCityscape(ctx, w, h, t = 0) {
  // Twilight sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
  sky.addColorStop(0, '#121829');
  sky.addColorStop(0.45, '#253552');
  sky.addColorStop(0.78, '#6B5A6E');
  sky.addColorStop(1, '#D88D6B');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft moving clouds / atmospheric haze
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 270 + t * (14 + i * 3)) % (w + 320)) - 160;
    const cy = h * (0.14 + (i % 3) * 0.11);
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 180);
    grad.addColorStop(0, 'rgba(248, 198, 152, 0.22)');
    grad.addColorStop(0.5, 'rgba(130, 112, 146, 0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h * 0.65);
  }

  // Horizon glow
  const horizonY = h * 0.6;
  const sunGlow = ctx.createRadialGradient(w * 0.5, horizonY, 20, w * 0.5, horizonY, w * 0.45);
  sunGlow.addColorStop(0, 'rgba(255, 214, 158, 0.78)');
  sunGlow.addColorStop(0.35, 'rgba(232, 122, 92, 0.35)');
  sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // Distant skyline buildings
  const buildings = [
    [0.02, 0.11, 0.42, '#1A2233'],
    [0.12, 0.09, 0.5, '#1E2A3F'],
    [0.20, 0.10, 0.36, '#172030'],
    [0.29, 0.08, 0.46, '#233045'],
    [0.62, 0.09, 0.48, '#1E293D'],
    [0.70, 0.11, 0.39, '#182131'],
    [0.80, 0.10, 0.53, '#202D42'],
    [0.89, 0.11, 0.44, '#161E2C'],
  ];

  for (let bIdx = 0; bIdx < buildings.length; bIdx++) {
    const [rx, rw, rh, col] = buildings[bIdx];
    const bx = rx * w;
    const bw = rw * w;
    const bh = rh * h;
    const by = horizonY - bh + h * 0.05;
    ctx.fillStyle = col;
    ctx.fillRect(bx, by, bw, bh + h * 0.1);

    // Lit windows
    const cols = 4;
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = Math.sin(bIdx * 31 + r * 17 + c * 13);
        if (seed > -0.15) {
          const warm = seed > 0.35;
          ctx.fillStyle = warm ? 'rgba(255, 216, 148, 0.72)' : 'rgba(130, 216, 232, 0.55)';
          ctx.fillRect(
            bx + bw * (0.12 + c * 0.21),
            by + bh * (0.08 + r * 0.095),
            bw * 0.12,
            bh * 0.045
          );
        }
      }
    }
  }

  // Wet asphalt street with perspective
  const roadGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  roadGrad.addColorStop(0, '#1B202C');
  roadGrad.addColorStop(0.5, '#151924');
  roadGrad.addColorStop(1, '#0C0F17');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Neon signs on left & right facades
  const pulse = 0.85 + 0.15 * Math.sin(t * 2.8);
  const signs = [
    { x: w * 0.18, y: h * 0.37, sw: w * 0.08, sh: h * 0.12, color: `rgba(255, 86, 130, ${0.88 * pulse})`, glow: 'rgba(255, 74, 120, 0.35)' },
    { x: w * 0.74, y: h * 0.33, sw: w * 0.09, sh: h * 0.14, color: `rgba(64, 224, 224, ${0.88 * pulse})`, glow: 'rgba(54, 214, 224, 0.35)' },
    { x: w * 0.26, y: h * 0.47, sw: w * 0.06, sh: h * 0.07, color: `rgba(255, 196, 86, 0.9)`, glow: 'rgba(255, 186, 72, 0.32)' },
  ];

  for (const s of signs) {
    const g = ctx.createRadialGradient(s.x + s.sw / 2, s.y + s.sh / 2, 4, s.x + s.sw / 2, s.y + s.sh / 2, s.sw * 2.2);
    g.addColorStop(0, s.glow);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(s.x - s.sw * 2, s.y - s.sh * 2, s.sw * 5, s.sh * 5);

    ctx.fillStyle = s.color;
    ctx.fillRect(s.x, s.y, s.sw, s.sh);

    // Wet street reflection streak
    const refGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    refGrad.addColorStop(0, s.glow);
    refGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = refGrad;
    ctx.fillRect(s.x - 10, horizonY + 8, s.sw + 20, h - horizonY - 12);
  }

  // Animated light trails / moving car headlights & taillights
  const phase = (t * 0.32) % 1;
  const carY = horizonY + (h - horizonY) * (0.12 + phase * 0.78);
  const spread = 16 + phase * 180;
  const carScale = 0.25 + phase * 1.1;

  // Center lane dashes moving toward viewer
  ctx.fillStyle = 'rgba(240, 210, 155, 0.52)';
  for (let i = 0; i < 7; i++) {
    const p = ((i / 7 + t * 0.45) % 1);
    const dy = horizonY + Math.pow(p, 1.8) * (h - horizonY);
    const dw = 3 + p * 12;
    const dh = 6 + p * 36;
    ctx.fillRect(w * 0.5 - dw / 2, dy, dw, dh);
  }

  // Headlight glow left lane & taillight right lane
  const headL = ctx.createRadialGradient(w * 0.5 - spread, carY, 2, w * 0.5 - spread, carY, 44 * carScale);
  headL.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  headL.addColorStop(0.4, 'rgba(255, 214, 148, 0.45)');
  headL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = headL;
  ctx.beginPath();
  ctx.arc(w * 0.5 - spread, carY, 44 * carScale, 0, Math.PI * 2);
  ctx.fill();

  const tailR = ctx.createRadialGradient(w * 0.5 + spread * 0.9, carY * 0.96, 2, w * 0.5 + spread * 0.9, carY * 0.96, 48 * carScale);
  tailR.addColorStop(0, 'rgba(255, 76, 86, 0.95)');
  tailR.addColorStop(0.4, 'rgba(230, 48, 72, 0.42)');
  tailR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tailR;
  ctx.beginPath();
  ctx.arc(w * 0.5 + spread * 0.9, carY * 0.96, 48 * carScale, 0, Math.PI * 2);
  ctx.fill();

  // Foreground rain streaks
  ctx.strokeStyle = 'rgba(205, 224, 245, 0.14)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    const rx = ((i * 73.7 + t * 80) % w);
    const ry = ((i * 137.3 + t * 540) % h);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 22);
  }
  ctx.stroke();
}

function drawCoastalLandscape(ctx, w, h) {
  // Crisp coastal blue sky to warm horizon
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
  sky.addColorStop(0, '#2B6299');
  sky.addColorStop(0.55, '#77AED1');
  sky.addColorStop(0.88, '#E8CEB0');
  sky.addColorStop(1, '#F6DFBA');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.58);

  // Soft sunlit clouds
  const clouds = [
    [0.24, 0.22, 160, 48],
    [0.58, 0.16, 210, 56],
    [0.80, 0.27, 145, 42],
  ];
  for (const [cx, cy, rx, ry] of clouds) {
    const cg = ctx.createRadialGradient(cx * w, cy * h, 10, cx * w, cy * h, rx);
    cg.addColorStop(0, 'rgba(255, 250, 242, 0.85)');
    cg.addColorStop(0.6, 'rgba(248, 232, 214, 0.35)');
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cg;
    ctx.save();
    ctx.translate(cx * w, cy * h);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sun disk + warm flare
  const sun = ctx.createRadialGradient(w * 0.72, h * 0.44, 12, w * 0.72, h * 0.44, 210);
  sun.addColorStop(0, '#FFF8E2');
  sun.addColorStop(0.25, 'rgba(255, 224, 162, 0.75)');
  sun.addColorStop(1, 'rgba(255, 180, 110, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Turquoise ocean
  const sea = ctx.createLinearGradient(0, h * 0.56, 0, h);
  sea.addColorStop(0, '#2B6E82');
  sea.addColorStop(0.45, '#1F566B');
  sea.addColorStop(1, '#133747');
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);

  // Ocean sun shimmer
  for (let i = 0; i < 42; i++) {
    const p = i / 42;
    const wy = h * (0.57 + p * 0.38);
    const ww = 30 + p * 180 + Math.sin(i * 4.1) * 24;
    ctx.fillStyle = `rgba(255, 228, 178, ${0.32 * (1 - p * 0.55)})`;
    ctx.fillRect(w * 0.72 - ww / 2 + Math.sin(i * 2.3) * 22, wy, ww, 3 + p * 3);
  }

  // Distant mountain range
  ctx.fillStyle = '#536D82';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.56);
  ctx.lineTo(w * 0.18, h * 0.45);
  ctx.lineTo(w * 0.36, h * 0.52);
  ctx.lineTo(w * 0.54, h * 0.46);
  ctx.lineTo(w * 0.68, h * 0.56);
  ctx.closePath();
  ctx.fill();

  // Warm sandstone cliff on left foreground
  const cliff = ctx.createLinearGradient(0, h * 0.4, w * 0.45, h);
  cliff.addColorStop(0, '#C78A5B');
  cliff.addColorStop(0.5, '#8F593A');
  cliff.addColorStop(1, '#4A2D1F');
  ctx.fillStyle = cliff;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.46);
  ctx.quadraticCurveTo(w * 0.16, h * 0.48, w * 0.28, h * 0.64);
  ctx.quadraticCurveTo(w * 0.37, h * 0.76, w * 0.48, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Lush coastal pine foliage on cliff top
  const foliage = [
    [0.06, 0.49, 78, '#2C5C3D'],
    [0.14, 0.52, 66, '#3B7048'],
    [0.21, 0.58, 52, '#244D34'],
    [0.08, 0.61, 88, '#1E3F2C'],
  ];
  for (const [fx, fy, fr, col] of foliage) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx * w, fy * h, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sandy beach cove + foam wave
  const sand = ctx.createLinearGradient(w * 0.35, h * 0.85, w, h);
  sand.addColorStop(0, '#E3C39B');
  sand.addColorStop(1, '#B38862');
  ctx.fillStyle = sand;
  ctx.beginPath();
  ctx.moveTo(w * 0.35, h);
  ctx.quadraticCurveTo(w * 0.58, h * 0.86, w, h * 0.82);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 252, 245, 0.72)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(w * 0.38, h * 0.99);
  ctx.quadraticCurveTo(w * 0.6, h * 0.84, w, h * 0.805);
  ctx.stroke();
}

function drawStudioPortrait(ctx, w, h) {
  // Editorial studio backdrop with subtle key/rim lighting
  const bg = ctx.createRadialGradient(w * 0.46, h * 0.38, 40, w * 0.5, h * 0.5, w * 0.75);
  bg.addColorStop(0, '#4F5D73');
  bg.addColorStop(0.55, '#2A3342');
  bg.addColorStop(1, '#141821');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle colored gel rim light on right backdrop
  const rim = ctx.createRadialGradient(w * 0.76, h * 0.36, 15, w * 0.76, h * 0.36, w * 0.38);
  rim.addColorStop(0, 'rgba(244, 152, 102, 0.48)');
  rim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, h);

  // Subject shoulders / tailored jacket (neutral wool + crimson scarf accent)
  ctx.fillStyle = '#252B36';
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h);
  ctx.quadraticCurveTo(w * 0.30, h * 0.69, w * 0.44, h * 0.66);
  ctx.lineTo(w * 0.56, h * 0.66);
  ctx.quadraticCurveTo(w * 0.70, h * 0.69, w * 0.75, h);
  ctx.closePath();
  ctx.fill();

  // Warm terracotta/emerald editorial collar accent
  ctx.fillStyle = '#B84A39';
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h * 0.66);
  ctx.quadraticCurveTo(w * 0.5, h * 0.77, w * 0.58, h * 0.66);
  ctx.lineTo(w * 0.55, h * 0.86);
  ctx.lineTo(w * 0.45, h * 0.86);
  ctx.closePath();
  ctx.fill();

  // Neck with natural warm skin tone gradient
  const neck = ctx.createLinearGradient(w * 0.44, h * 0.56, w * 0.56, h * 0.68);
  neck.addColorStop(0, '#A86E51');
  neck.addColorStop(0.55, '#D49A79');
  neck.addColorStop(1, '#9A6349');
  ctx.fillStyle = neck;
  ctx.fillRect(w * 0.455, h * 0.54, w * 0.09, h * 0.14);

  // Back hair silhouette
  ctx.fillStyle = '#1E1614';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.39, w * 0.125, h * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face sculpted with realistic warm skin lighting (ideal for testing Skin Protection!)
  const face = ctx.createRadialGradient(w * 0.46, h * 0.38, 12, w * 0.5, h * 0.42, w * 0.14);
  face.addColorStop(0, '#F0C09F');
  face.addColorStop(0.52, '#D89B78');
  face.addColorStop(0.85, '#AE7355');
  face.addColorStop(1, '#7D4F3B');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.42, w * 0.092, h * 0.165, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm rim highlight on cheek
  const cheek = ctx.createRadialGradient(w * 0.57, h * 0.43, 4, w * 0.56, h * 0.43, w * 0.055);
  cheek.addColorStop(0, 'rgba(255, 212, 178, 0.55)');
  cheek.addColorStop(1, 'rgba(255, 212, 178, 0)');
  ctx.fillStyle = cheek;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.42, w * 0.092, h * 0.165, 0, 0, Math.PI * 2);
  ctx.fill();

  // Minimalist stylized facial features
  ctx.fillStyle = '#38251E';
  ctx.beginPath();
  ctx.ellipse(w * 0.462, h * 0.395, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.538, h * 0.395, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Catchlights in eyes
  ctx.fillStyle = '#FFF8EE';
  ctx.beginPath();
  ctx.arc(w * 0.459, h * 0.393, 2.6, 0, Math.PI * 2);
  ctx.arc(w * 0.535, h * 0.393, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Lips
  ctx.fillStyle = '#B8665B';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.495, 22, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Top hair sweep
  ctx.fillStyle = '#1B1412';
  ctx.beginPath();
  ctx.ellipse(w * 0.495, h * 0.285, w * 0.108, h * 0.075, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Color checker reference swatches subtly on right bottom studio wall for visual grading clarity
  const checker = ['#C45249', '#D99B4E', '#589C68', '#4A7FB8', '#9665B0', '#E8E4DC'];
  checker.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(w * 0.80 + (idx % 3) * 44, h * 0.72 + Math.floor(idx / 3) * 44, 38, 38);
  });
}
