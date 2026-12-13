// public/games-3d-shared.js - Shared Three.js 3D Arcade Scene, Bao Mascot, 6 Themes & Rounded Plaques
import * as THREE from 'three';

export const VALID_BG_THEMES = new Set(['sunflower', 'twilight', 'pastel', 'arcade', 'bedroom', 'lilac']);

export function createAudioPlayer() {
  let audioCtx = null;
  let masterGain = null;
  let soundVolume = 1.0;
  let isMuted = false;

  try {
    const savedVol = localStorage.getItem('ally_stream_volume');
    const savedMuted = localStorage.getItem('ally_stream_muted');
    if (savedVol !== null) soundVolume = Math.max(0, Math.min(100, parseFloat(savedVol))) / 100;
    if (savedMuted !== null) isMuted = savedMuted === 'true';
  } catch (e) {}

  function getCtx() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(isMuted ? 0 : soundVolume, audioCtx.currentTime);
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function updateAudioSettings(settings) {
    if (!settings) return;
    if (typeof settings.volume === 'number') {
      soundVolume = Math.max(0, Math.min(100, settings.volume)) / 100;
      try { localStorage.setItem('ally_stream_volume', String(settings.volume)); } catch (e) {}
    }
    if (typeof settings.muted === 'boolean') {
      isMuted = !!settings.muted;
      try { localStorage.setItem('ally_stream_muted', String(isMuted)); } catch (e) {}
    }
    if (masterGain && audioCtx) {
      try {
        masterGain.gain.setValueAtTime(isMuted ? 0 : soundVolume, audioCtx.currentTime);
      } catch (e) {}
    }
  }

  function playSound(type) {
    if (isMuted || soundVolume <= 0) return;
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(masterGain || ctx.destination);

      if (type === 'correct') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        osc.frequency.setValueAtTime(783.99, now + 0.16);
        osc.frequency.setValueAtTime(1046.50, now + 0.24);
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc.start(now);
        osc.stop(now + 0.6);
      } else if (type === 'all_found') {
        const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
        notes.forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.connect(g);
          g.connect(masterGain || ctx.destination);
          o.type = 'sine';
          o.frequency.setValueAtTime(freq, now + i * 0.1);
          g.gain.setValueAtTime(0.22, now + i * 0.1);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.55);
          o.start(now + i * 0.1);
          o.stop(now + i * 0.1 + 0.55);
        });
      } else if (type === 'tick') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(850, now);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
      } else if (type === 'buzzer') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.setValueAtTime(130, now + 0.2);
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.start(now);
        osc.stop(now + 0.55);
      }
    } catch (e) {}
  }

  function close() {
    if (audioCtx) {
      try { audioCtx.close(); } catch (e) {}
      audioCtx = null;
    }
  }

  return { updateAudioSettings, playSound, close };
}

export function createAvatarCache() {
  const cache = new Map();
  return function getAvatarImage(url, onReady) {
    if (!url) return null;
    const entry = cache.get(url);
    if (entry) {
      return entry.loaded && !entry.failed ? entry.img : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const record = { img, loaded: false, failed: false };
    cache.set(url, record);
    img.onload = () => {
      record.loaded = true;
      if (onReady) onReady();
    };
    img.onerror = () => {
      record.failed = true;
    };
    img.src = url;
    return null;
  };
}

export function createRoundedRectShape(w, h, r) {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.45, hh * 0.45);
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  shape.lineTo(hw, hh - cr);
  shape.quadraticCurveTo(hw, hh, hw - cr, hh);
  shape.lineTo(-hw + cr, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  shape.lineTo(-hw, -hh + cr);
  shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return shape;
}

export function createRoundedFrontCapGeometry(w, h, r) {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

export function createRoundedBodyGeometry(w, h, depth, r) {
  const shape = createRoundedRectShape(w, h, r);
  const bevel = 0.04;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 8
  });
  geo.center();
  return geo;
}

export function createCanvasSurface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

export function createBrightFrontMaterial(tex) {
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.22,
    roughness: 0.22
  });
}

export function createRoundedPlaque(w, h, depth, radius, sideHex, surface) {
  const group = new THREE.Group();
  const bodyGeo = createRoundedBodyGeometry(w, h, depth, radius);
  const sideMat = new THREE.MeshStandardMaterial({ color: sideHex, roughness: 0.28, metalness: 0.08 });
  const bodyMesh = new THREE.Mesh(bodyGeo, sideMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const frontGeo = createRoundedFrontCapGeometry(w * 0.995, h * 0.995, radius);
  const frontMat = createBrightFrontMaterial(surface.tex);
  const frontMesh = new THREE.Mesh(frontGeo, frontMat);
  frontMesh.position.z = depth / 2 + 0.004;
  group.add(frontMesh);

  return { group, bodyMesh, frontMesh, frontMat, sideMat };
}

export function drawRoundedBoardTexture(surface, bgHex, borderHex, cornerPx, lines) {
  const { canvas, ctx, tex } = surface;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, cornerPx);
  ctx.fill();

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.roundRect(4.5, 4.5, w - 9, h - 9, Math.max(4, cornerPx - 4));
  ctx.stroke();

  lines.forEach((l) => {
    ctx.fillStyle = l.color;
    ctx.font = l.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.text, w / 2, l.y, w - 48);
  });
  tex.needsUpdate = true;
}

export function createSceneAndBackdrop(container, initialTheme = 'sunflower') {
  const scene = new THREE.Scene();
  let activeBgTheme = VALID_BG_THEMES.has(initialTheme) ? initialTheme : 'sunflower';
  const skyTextureCache = new Map();

  function drawSoftClouds(ctx, alpha = 0.55) {
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    const drawCloud = (cx, cy, s) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 38 * s, 0, Math.PI * 2);
      ctx.arc(cx + 38 * s, cy - 12 * s, 48 * s, 0, Math.PI * 2);
      ctx.arc(cx + 84 * s, cy, 36 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    drawCloud(140, 170, 1.15);
    drawCloud(610, 260, 0.9);
    drawCloud(250, 410, 0.75);
  }

  function getSkyTexture(themeId) {
    if (skyTextureCache.has(themeId)) return skyTextureCache.get(themeId);
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');

    if (themeId === 'twilight') {
      const grad = ctx.createLinearGradient(0, 0, 0, 1024);
      grad.addColorStop(0.0, '#1e1b4b');
      grad.addColorStop(0.45, '#4c1d95');
      grad.addColorStop(0.78, '#9333ea');
      grad.addColorStop(0.94, '#f59e0b');
      grad.addColorStop(1.0, '#fde047');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      for (let i = 0; i < 42; i++) {
        ctx.beginPath();
        ctx.arc((i * 239 + 53) % 980 + 22, (i * 137 + 31) % 520 + 20, i % 3 === 0 ? 2.6 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (themeId === 'pastel') {
      const grad = ctx.createLinearGradient(0, 0, 0, 1024);
      grad.addColorStop(0.0, '#f9a8d4');
      grad.addColorStop(0.42, '#fbcfe8');
      grad.addColorStop(0.76, '#f3e8ff');
      grad.addColorStop(1.0, '#dcfce7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);
      drawSoftClouds(ctx, 0.62);
    } else if (themeId === 'arcade') {
      const grad = ctx.createLinearGradient(0, 0, 0, 1024);
      grad.addColorStop(0.0, '#0ea5e9');
      grad.addColorStop(0.50, '#7dd3fc');
      grad.addColorStop(1.0, '#e0f2fe');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);
      drawSoftClouds(ctx, 0.35);
    } else if (themeId === 'bedroom') {
      const wallGrad = ctx.createLinearGradient(0, 0, 0, 1024);
      wallGrad.addColorStop(0.0, '#140a2b');
      wallGrad.addColorStop(0.55, '#2b1354');
      wallGrad.addColorStop(0.88, '#3b1c6e');
      wallGrad.addColorStop(1.0, '#1e1038');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, 1024, 1024);

      const ledTop = ctx.createLinearGradient(0, 0, 0, 140);
      ledTop.addColorStop(0, 'rgba(216, 180, 254, 0.65)');
      ledTop.addColorStop(0.35, 'rgba(168, 85, 247, 0.35)');
      ledTop.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = ledTop;
      ctx.fillRect(0, 0, 1024, 140);

      const winX = 685, winY = 175, winW = 240, winH = 310;
      const winGlow = ctx.createRadialGradient(winX + winW / 2, winY + winH / 2, 30, winX + winW / 2, winY + winH / 2, 260);
      winGlow.addColorStop(0, 'rgba(192, 132, 252, 0.42)');
      winGlow.addColorStop(1, 'rgba(192, 132, 252, 0)');
      ctx.fillStyle = winGlow;
      ctx.fillRect(winX - 120, winY - 120, winW + 240, winH + 240);

      const skyWin = ctx.createLinearGradient(winX, winY, winX, winY + winH);
      skyWin.addColorStop(0, '#0f0a29');
      skyWin.addColorStop(1, '#311b6b');
      ctx.fillStyle = skyWin;
      ctx.beginPath();
      ctx.roundRect(winX, winY, winW, winH, 16);
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(winX + 175, winY + 70, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#190f3d';
      ctx.beginPath();
      ctx.arc(winX + 185, winY + 63, 21, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      [[42, 48], [88, 95], [130, 42], [58, 160], [195, 145], [115, 210]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.arc(winX + sx, winY + sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = '#1e1035';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(winX, winY, winW, winH, 16);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(winX + winW / 2, winY);
      ctx.lineTo(winX + winW / 2, winY + winH);
      ctx.moveTo(winX, winY + winH / 2);
      ctx.lineTo(winX + winW, winY + winH / 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(88, 28, 135, 0.72)';
      ctx.beginPath();
      ctx.roundRect(winX - 24, winY - 12, 46, winH + 34, 12);
      ctx.roundRect(winX + winW - 22, winY - 12, 46, winH + 34, 12);
      ctx.fill();

      ctx.fillStyle = 'rgba(24, 11, 51, 0.75)';
      ctx.beginPath();
      ctx.roundRect(80, 290, 210, 18, 8);
      ctx.fill();
      ctx.fillStyle = '#7e22ce';
      ctx.beginPath();
      ctx.roundRect(112, 246, 44, 44, 8);
      ctx.fill();
      ctx.fillStyle = '#581c87';
      ctx.beginPath();
      ctx.arc(134, 232, 24, 0, Math.PI * 2);
      ctx.fill();

      const lampGlow = ctx.createRadialGradient(135, 760, 12, 135, 760, 210);
      lampGlow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
      lampGlow.addColorStop(0.4, 'rgba(244, 114, 182, 0.28)');
      lampGlow.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = lampGlow;
      ctx.fillRect(0, 560, 360, 400);
    } else if (themeId === 'lilac') {
      const grad = ctx.createLinearGradient(0, 0, 0, 1024);
      grad.addColorStop(0.0, '#a78bfa');
      grad.addColorStop(0.40, '#c4b5fd');
      grad.addColorStop(0.75, '#e9d5ff');
      grad.addColorStop(1.0, '#f3e8ff');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);
      drawSoftClouds(ctx, 0.58);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, 1024);
      grad.addColorStop(0.0, '#38bdf8');
      grad.addColorStop(0.42, '#7dd3fc');
      grad.addColorStop(0.75, '#fef08a');
      grad.addColorStop(0.92, '#fde68a');
      grad.addColorStop(1.0, '#bbf7d0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);

      const sunGrad = ctx.createRadialGradient(820, 185, 20, 820, 185, 310);
      sunGrad.addColorStop(0, 'rgba(255, 253, 235, 0.95)');
      sunGrad.addColorStop(0.35, 'rgba(254, 240, 138, 0.45)');
      sunGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, 1024, 600);
      drawSoftClouds(ctx, 0.55);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    skyTextureCache.set(themeId, tex);
    return tex;
  }

  scene.fog = new THREE.FogExp2(0xfef3c7, 0.012);

  // Exact Think & Link 3D camera framing
  const BOARD_CENTER_Y = 0.60;
  const BOARD_HEIGHT = 8.4;
  const BOARD_WIDTH = 9.8;
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);

  function fitCamera() {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const distH = (BOARD_HEIGHT / 2) / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const distW = (BOARD_WIDTH / 2) / Math.tan(hFov / 2);
    camera.position.z = Math.max(distH, distW);
    camera.position.y = -0.35;
    camera.lookAt(0, BOARD_CENTER_Y, 0);
  }
  fitCamera();

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'default' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x86efac, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
  keyLight.position.set(5, 10, 8);
  keyLight.castShadow = false;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xfbbf24, 0.65);
  rimLight.position.set(-6, 4, -5);
  scene.add(rimLight);

  const meadow = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.82, metalness: 0.02 })
  );
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = -3.9;
  meadow.receiveShadow = true;
  scene.add(meadow);

  const hillMat1 = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.85 });
  const hillMat2 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.88 });
  const hillLeft = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), hillMat1);
  hillLeft.scale.set(2.1, 0.42, 0.8);
  hillLeft.position.set(-8.5, -5.2, -10.5);
  scene.add(hillLeft);

  const hillRight = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), hillMat2);
  hillRight.scale.set(2.2, 0.46, 0.8);
  hillRight.position.set(9.0, -5.4, -12.0);
  scene.add(hillRight);

  // Sunflower Prop Group
  const seedCanvas = document.createElement('canvas');
  seedCanvas.width = 128;
  seedCanvas.height = 128;
  const sCtx = seedCanvas.getContext('2d');
  sCtx.fillStyle = '#451a03';
  sCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 85; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i) * 5.8;
    sCtx.fillStyle = i % 2 === 0 ? '#78350f' : '#92400e';
    sCtx.beginPath();
    sCtx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3.2, 0, Math.PI * 2);
    sCtx.fill();
  }
  const seedTex = new THREE.CanvasTexture(seedCanvas);
  seedTex.colorSpace = THREE.SRGBColorSpace;

  const sfCenterMat = new THREE.MeshStandardMaterial({ map: seedTex, roughness: 0.78 });
  const sfPetalMatOuter = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
  const sfPetalMatInner = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
  const sfStemMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });
  const sfLeafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 });

  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(0.18, 0.28, 0, 0.68);
  petalShape.quadraticCurveTo(-0.18, 0.28, 0, 0);
  const sharedPetalGeo = new THREE.ExtrudeGeometry(petalShape, {
    depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2
  });
  sharedPetalGeo.center();
  const sharedSfCenterGeo = new THREE.CylinderGeometry(0.46, 0.44, 0.16, 20);

  function createSunflower3D(stemHeight, headScale) {
    const group = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * headScale, 0.12 * headScale, stemHeight, 10), sfStemMat);
    stem.position.y = stemHeight / 2;
    group.add(stem);

    const leafL = new THREE.Mesh(sharedPetalGeo, sfLeafMat);
    leafL.scale.set(1.4 * headScale, 1.3 * headScale, 1.0);
    leafL.position.set(-0.32 * headScale, stemHeight * 0.48, 0.05);
    leafL.rotation.z = 0.95;
    leafL.rotation.x = 0.2;
    group.add(leafL);

    const leafR = new THREE.Mesh(sharedPetalGeo, sfLeafMat);
    leafR.scale.set(1.3 * headScale, 1.2 * headScale, 1.0);
    leafR.position.set(0.32 * headScale, stemHeight * 0.32, 0.05);
    leafR.rotation.z = -0.95;
    leafR.rotation.x = 0.2;
    group.add(leafR);

    const head = new THREE.Group();
    head.position.set(0, stemHeight, 0.06);
    head.scale.setScalar(headScale);
    const center = new THREE.Mesh(sharedSfCenterGeo, sfCenterMat);
    center.rotation.x = Math.PI / 2;
    head.add(center);

    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const p = new THREE.Mesh(sharedPetalGeo, sfPetalMatOuter);
      p.position.set(Math.cos(angle) * 0.68, Math.sin(angle) * 0.68, -0.02);
      p.rotation.z = angle - Math.PI / 2;
      p.rotation.x = 0.14;
      head.add(p);
    }
    for (let i = 0; i < 14; i++) {
      const angle = ((i + 0.5) / 14) * Math.PI * 2;
      const p = new THREE.Mesh(sharedPetalGeo, sfPetalMatInner);
      p.scale.set(0.84, 0.84, 0.9);
      p.position.set(Math.cos(angle) * 0.58, Math.sin(angle) * 0.58, 0.03);
      p.rotation.z = angle - Math.PI / 2;
      p.rotation.x = 0.22;
      head.add(p);
    }
    group.add(head);
    return group;
  }

  const sfPlacements = [
    { x: -5.4, y: -3.9, z: -2.4, h: 3.0, s: 1.05, rotY: 0.30 },
    { x: -6.8, y: -3.9, z: -3.6, h: 4.5, s: 1.15, rotY: 0.38 },
    { x: -4.8, y: -3.9, z: -4.4, h: 5.2, s: 0.98, rotY: 0.22 },
    { x: -8.3, y: -3.9, z: -5.2, h: 3.7, s: 1.10, rotY: 0.40 },
    { x: -3.5, y: -3.9, z: -5.5, h: 2.4, s: 0.82, rotY: 0.12 },
    { x: 5.4,  y: -3.9, z: -2.4, h: 3.2, s: 1.05, rotY: -0.30 },
    { x: 6.9,  y: -3.9, z: -3.6, h: 4.7, s: 1.18, rotY: -0.38 },
    { x: 4.7,  y: -3.9, z: -4.4, h: 5.4, s: 0.98, rotY: -0.22 },
    { x: 8.4,  y: -3.9, z: -5.2, h: 3.8, s: 1.10, rotY: -0.40 },
    { x: 3.4,  y: -3.9, z: -5.5, h: 2.3, s: 0.82, rotY: -0.12 },
    { x: -5.8, y: -3.9, z: -6.2, h: 7.2, s: 1.08, rotY: 0.25 },
    { x: 5.7,  y: -3.9, z: -6.0, h: 7.0, s: 1.05, rotY: -0.25 }
  ];

  const sunflowerGroup = new THREE.Group();
  scene.add(sunflowerGroup);
  const sunflowers = sfPlacements.map((cfg, idx) => {
    const sf = createSunflower3D(cfg.h, cfg.s);
    sf.position.set(cfg.x, cfg.y, cfg.z);
    sf.rotation.y = cfg.rotY;
    sunflowerGroup.add(sf);
    return { group: sf, baseRotZ: (idx % 2 === 0 ? 1 : -1) * 0.04, speed: 0.9 + (idx % 4) * 0.22, phase: idx * 0.9 };
  });

  // Neon Arcade Cubes
  const arcadeGroup = new THREE.Group();
  arcadeGroup.visible = false;
  scene.add(arcadeGroup);
  const arcadeCubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const arcadeColors = [0x38bdf8, 0xfb7185, 0x4ade80, 0xfbbf24];
  const arcadeCubeMats = arcadeColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.1 }));
  const arcadeCubes = Array.from({ length: 10 }, (_, i) => {
    const mesh = new THREE.Mesh(arcadeCubeGeo, arcadeCubeMats[i % 4]);
    mesh.scale.setScalar(0.42 + (i % 3) * 0.18);
    mesh.position.set((Math.random() - 0.5) * 14, -0.8 + Math.random() * 5.2, -3.2 - Math.random() * 5.5);
    arcadeGroup.add(mesh);
    return { mesh, speed: 0.5 + (i % 4) * 0.2, offset: i * 0.7 };
  });

  // Lilac / Pastel Stalks
  const lilacGroup = new THREE.Group();
  lilacGroup.visible = false;
  scene.add(lilacGroup);
  const lilacMatA = new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.45 });
  const lilacMatB = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, roughness: 0.45 });
  const sharedLilacPuffGeo = new THREE.SphereGeometry(0.18, 10, 10);
  const lilacStalks = sfPlacements.map((cfg, idx) => {
    const g = new THREE.Group();
    const scale = cfg.s * 0.95;
    const stemHeight = cfg.h * 0.92;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.10 * scale, stemHeight, 8), sfStemMat);
    stem.position.y = stemHeight / 2;
    g.add(stem);

    const leafL = new THREE.Mesh(sharedPetalGeo, sfLeafMat);
    leafL.scale.set(1.2 * scale, 1.1 * scale, 1.0);
    leafL.position.set(-0.26 * scale, stemHeight * 0.42, 0.04);
    leafL.rotation.z = 0.9;
    g.add(leafL);

    const leafR = new THREE.Mesh(sharedPetalGeo, sfLeafMat);
    leafR.scale.set(1.2 * scale, 1.1 * scale, 1.0);
    leafR.position.set(0.26 * scale, stemHeight * 0.30, 0.04);
    leafR.rotation.z = -0.9;
    g.add(leafR);

    for (let k = 0; k < 14; k++) {
      const t = k / 13;
      const rad = (1 - t * 0.75) * 0.32 * scale;
      const ang = k * 2.4;
      const puff = new THREE.Mesh(sharedLilacPuffGeo, k % 2 === 0 ? lilacMatA : lilacMatB);
      puff.scale.setScalar((0.75 + (1 - t) * 0.45) * scale);
      puff.position.set(Math.cos(ang) * rad, stemHeight - 0.15 + t * 1.1 * scale, Math.sin(ang) * rad);
      g.add(puff);
    }
    g.position.set(cfg.x, cfg.y, cfg.z);
    lilacGroup.add(g);
    return { group: g, baseRotZ: (idx % 2 === 0 ? 1 : -1) * 0.03, speed: 0.85 + (idx % 4) * 0.2, phase: idx * 0.85 };
  });

  // Cozy Purple-Lit Bedroom Props (Zero text)
  const bedroomGroup = new THREE.Group();
  bedroomGroup.visible = false;
  scene.add(bedroomGroup);
  const fairyMatWarm = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 0.95 });
  const fairyMatPurple = new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0xa855f7, emissiveIntensity: 0.95 });
  const fairyGeo = new THREE.SphereGeometry(0.11, 12, 12);
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const bulb = new THREE.Mesh(fairyGeo, i % 2 === 0 ? fairyMatWarm : fairyMatPurple);
    bulb.position.set(-5.8 + t * 11.6, 4.65 + Math.sin(t * Math.PI) * -0.85, -2.1);
    bedroomGroup.add(bulb);
  }
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-5.2, -2.55, -2.2);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.85, 16), new THREE.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.4 }));
  lampBase.position.y = -0.85;
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.62, 0.68, 20), new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.75, roughness: 0.3 }));
  lampGroup.add(lampBase, lampShade);
  bedroomGroup.add(lampGroup);

  // Drifting Petals / Motes
  const driftingMatA = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
  const driftingMatB = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
  const driftingPetals = Array.from({ length: 18 }, (_, i) => {
    const mesh = new THREE.Mesh(sharedPetalGeo, i % 2 === 0 ? driftingMatA : driftingMatB);
    mesh.scale.setScalar(0.26 + Math.random() * 0.24);
    mesh.position.set((Math.random() - 0.5) * 16, -2.5 + Math.random() * 8.5, -2.5 - Math.random() * 5.0);
    scene.add(mesh);
    return { mesh, speedY: 0.16 + Math.random() * 0.22, swaySpeed: 0.8 + Math.random() * 0.9, phase: Math.random() * Math.PI * 2, rotSpeed: 0.5 + Math.random() * 0.9 };
  });

  function applyBackgroundTheme(themeId, onThemeApplied = null) {
    const next = VALID_BG_THEMES.has(themeId) ? themeId : 'sunflower';
    activeBgTheme = next;
    scene.background = getSkyTexture(next);

    sunflowerGroup.visible = (next === 'sunflower' || next === 'twilight');
    arcadeGroup.visible = (next === 'arcade');
    lilacGroup.visible = (next === 'lilac' || next === 'pastel');
    bedroomGroup.visible = (next === 'bedroom');

    const showPetals = (next !== 'arcade');
    driftingPetals.forEach((p) => { p.mesh.visible = showPetals; });

    if (next === 'twilight') {
      scene.fog.color.setHex(0x4c1d95); meadow.material.color.setHex(0x1e3a2f);
      hillMat1.color.setHex(0x14532d); hillMat2.color.setHex(0x166534);
      hemiLight.color.setHex(0xfde68a); hemiLight.groundColor.setHex(0x4c1d95); hemiLight.intensity = 1.15;
      rimLight.color.setHex(0xfbbf24); driftingMatA.color.setHex(0xfacc15); driftingMatB.color.setHex(0xf59e0b);
    } else if (next === 'pastel') {
      scene.fog.color.setHex(0xfbcfe8); meadow.material.color.setHex(0xbbf7d0);
      hillMat1.color.setHex(0x86efac); hillMat2.color.setHex(0xf9a8d4);
      hemiLight.color.setHex(0xffffff); hemiLight.groundColor.setHex(0xfbcfe8); hemiLight.intensity = 1.35;
      rimLight.color.setHex(0xf472b6); lilacMatA.color.setHex(0xf9a8d4); lilacMatB.color.setHex(0xfbcfe8);
      driftingMatA.color.setHex(0xf9a8d4); driftingMatB.color.setHex(0xe9d5ff);
    } else if (next === 'arcade') {
      scene.fog.color.setHex(0xbae6fd); meadow.material.color.setHex(0xe0f2fe);
      hillMat1.color.setHex(0xbae6fd); hillMat2.color.setHex(0x7dd3fc);
      hemiLight.color.setHex(0xffffff); hemiLight.groundColor.setHex(0x38bdf8); hemiLight.intensity = 1.25;
      rimLight.color.setHex(0xfb7185);
    } else if (next === 'bedroom') {
      scene.fog.color.setHex(0x2e1065); meadow.material.color.setHex(0x1e1038);
      hillMat1.color.setHex(0x2e1065); hillMat2.color.setHex(0x3b0764);
      hemiLight.color.setHex(0xe9d5ff); hemiLight.groundColor.setHex(0x3b0764); hemiLight.intensity = 1.18;
      rimLight.color.setHex(0xc084fc); driftingMatA.color.setHex(0xe9d5ff); driftingMatB.color.setHex(0xfde68a);
    } else if (next === 'lilac') {
      scene.fog.color.setHex(0xe9d5ff); meadow.material.color.setHex(0xd8b4fe);
      hillMat1.color.setHex(0xc084fc); hillMat2.color.setHex(0xa855f7);
      hemiLight.color.setHex(0xffffff); hemiLight.groundColor.setHex(0xd8b4fe); hemiLight.intensity = 1.32;
      rimLight.color.setHex(0xc084fc); lilacMatA.color.setHex(0xa855f7); lilacMatB.color.setHex(0xe9d5ff);
      driftingMatA.color.setHex(0xc084fc); driftingMatB.color.setHex(0xe9d5ff);
    } else {
      scene.fog.color.setHex(0xfef3c7); meadow.material.color.setHex(0x86efac);
      hillMat1.color.setHex(0x4ade80); hillMat2.color.setHex(0x22c55e);
      hemiLight.color.setHex(0xffffff); hemiLight.groundColor.setHex(0x86efac); hemiLight.intensity = 1.35;
      rimLight.color.setHex(0xfbbf24); driftingMatA.color.setHex(0xfacc15); driftingMatB.color.setHex(0xf59e0b);
    }

    if (onThemeApplied) onThemeApplied(next);
  }

  applyBackgroundTheme(activeBgTheme);

  function updateBackdrop(dt, dt60, elapsed) {
    camera.position.x = Math.sin(elapsed * 0.5) * 0.35;
    camera.lookAt(0, BOARD_CENTER_Y, 0);

    if (sunflowerGroup.visible) {
      for (let i = 0; i < sunflowers.length; i++) {
        const sf = sunflowers[i];
        sf.group.rotation.z = sf.baseRotZ + Math.sin(elapsed * sf.speed + sf.phase) * 0.055;
      }
    }
    if (lilacGroup.visible) {
      for (let i = 0; i < lilacStalks.length; i++) {
        const st = lilacStalks[i];
        st.group.rotation.z = st.baseRotZ + Math.sin(elapsed * st.speed + st.phase) * 0.05;
      }
    }
    if (arcadeGroup.visible) {
      for (let i = 0; i < arcadeCubes.length; i++) {
        const c = arcadeCubes[i];
        c.mesh.rotation.x += dt * 0.4 * c.speed;
        c.mesh.rotation.y += dt * 0.5 * c.speed;
        c.mesh.position.y += Math.sin(elapsed * c.speed + c.offset) * 0.004 * dt60;
      }
    }
    if (bedroomGroup.visible) {
      fairyMatWarm.emissiveIntensity = 0.78 + Math.sin(elapsed * 2.2) * 0.22;
      fairyMatPurple.emissiveIntensity = 0.78 + Math.cos(elapsed * 2.0) * 0.22;
    }
    if (activeBgTheme !== 'arcade') {
      for (let i = 0; i < driftingPetals.length; i++) {
        const p = driftingPetals[i];
        p.mesh.position.y -= p.speedY * dt;
        p.mesh.position.x += Math.sin(elapsed * p.swaySpeed + p.phase) * 0.008 * dt60;
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.y += p.rotSpeed * 0.7 * dt;
        if (p.mesh.position.y < -3.8) {
          p.mesh.position.y = 6.2;
          p.mesh.position.x = (Math.random() - 0.5) * 16;
        }
      }
    }
  }

  function onResize() {
    fitCamera();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  function dispose() {
    window.removeEventListener('resize', onResize);
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      } else if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    skyTextureCache.forEach((t) => t.dispose());
    renderer.dispose();
  }

  return {
    scene,
    camera,
    renderer,
    getActiveTheme: () => activeBgTheme,
    applyBackgroundTheme,
    updateBackdrop,
    dispose
  };
}

export function createBaoMascot(scene, baseX = -3.75, baseY = 3.70, baseZ = 0.45, scale = 0.82) {
  const group = new THREE.Group();
  group.position.set(baseX, baseY, baseZ);
  group.scale.setScalar(scale);

  const baoMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfef3c7, emissiveIntensity: 0.14, roughness: 0.40, metalness: 0.02 });
  const baoPleatMat = new THREE.MeshStandardMaterial({ color: 0xf6e4c8, emissive: 0xfde68a, emissiveIntensity: 0.08, roughness: 0.48, metalness: 0.02 });

  const baoBody = new THREE.Mesh(new THREE.SphereGeometry(0.76, 32, 24), baoMat);
  baoBody.scale.set(1.16, 0.88, 1.0);
  baoBody.castShadow = true;
  group.add(baoBody);

  const pleatGeo = new THREE.SphereGeometry(0.18, 14, 12);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const pleat = new THREE.Mesh(pleatGeo, baoPleatMat);
    pleat.scale.set(0.68, 1.35, 1.05);
    pleat.position.set(Math.cos(a) * 0.24, 0.62, Math.sin(a) * 0.22);
    pleat.rotation.y = -a;
    pleat.rotation.z = 0.42;
    group.add(pleat);
  }
  const topPinch = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 14), baoMat);
  topPinch.scale.set(1.0, 0.72, 1.0);
  topPinch.position.set(0, 0.74, 0);
  group.add(topPinch);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e110a, roughness: 0.15, metalness: 0.1 });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), eyeMat);
  eyeL.position.set(-0.26, 0.04, 0.70);
  const shineL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), shineMat);
  shineL.position.set(-0.295, 0.08, 0.79);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), eyeMat);
  eyeR.position.set(0.26, 0.04, 0.70);
  const shineR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), shineMat);
  shineR.position.set(0.225, 0.08, 0.79);
  group.add(eyeL, shineL, eyeR, shineR);

  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 });
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 12), cheekMat);
  cheekL.scale.set(1.25, 0.78, 0.55);
  cheekL.position.set(-0.46, -0.09, 0.62);
  const cheekR = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 12), cheekMat);
  cheekR.scale.set(1.25, 0.78, 0.55);
  cheekR.position.set(0.46, -0.09, 0.62);
  group.add(cheekL, cheekR);

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 10, 20, Math.PI), eyeMat);
  smile.position.set(0, -0.06, 0.74);
  smile.rotation.z = Math.PI;
  group.add(smile);

  const armGeo = new THREE.SphereGeometry(0.16, 14, 12);
  const armL = new THREE.Mesh(armGeo, baoMat);
  armL.scale.set(1.35, 0.78, 0.85);
  armL.position.set(-0.88, -0.10, 0.14);
  armL.rotation.z = 0.35;
  const armR = new THREE.Mesh(armGeo, baoMat);
  armR.scale.set(1.35, 0.78, 0.85);
  armR.position.set(0.88, -0.10, 0.14);
  armR.rotation.z = -0.35;
  group.add(armL, armR);

  const sweatDrop = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 12), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15 }));
  sweatDrop.position.set(0.68, 0.38, 0.38);
  sweatDrop.rotation.z = -0.32;
  sweatDrop.visible = false;
  group.add(sweatDrop);

  const crownGroup = new THREE.Group();
  crownGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.28, 6), new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.35 })));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.35 }));
    tip.position.set(Math.cos(a) * 0.25, 0.16, Math.sin(a) * 0.25);
    crownGroup.add(tip);
  }
  crownGroup.position.set(0, 0.96, 0);
  crownGroup.scale.set(0.01, 0.01, 0.01);
  group.add(crownGroup);
  scene.add(group);

  const VEC_CROWN_TARGET = new THREE.Vector3();

  function update(mascotState, elapsed) {
    sweatDrop.visible = mascotState === 'panic';
    if (mascotState === 'panic') {
      baoMat.color.setHex(0xffe4e6); baoMat.emissive.setHex(0xfb7185);
      baoMat.emissiveIntensity = 0.25 + Math.sin(elapsed * 14) * 0.12;
      group.position.x = baseX + Math.sin(elapsed * 28) * 0.05;
      group.position.y = baseY + Math.sin(elapsed * 7) * 0.10;
      group.rotation.z = Math.sin(elapsed * 18) * 0.10; group.rotation.y = 0;
      armL.rotation.z = 0.7 + Math.sin(elapsed * 20) * 0.25; armR.rotation.z = -0.7 - Math.sin(elapsed * 20) * 0.25;
      sweatDrop.position.y = 0.42 - ((elapsed * 0.85) % 0.36);
    } else if (mascotState === 'victory') {
      baoMat.color.setHex(0xfffbeb); baoMat.emissive.setHex(0xfde047); baoMat.emissiveIntensity = 0.25;
      group.position.x = baseX; group.position.y = baseY + Math.abs(Math.sin(elapsed * 7)) * 0.34;
      group.rotation.y = elapsed * 2.4; group.rotation.z = 0;
      armL.rotation.z = 0.85; armR.rotation.z = -0.85;
    } else if (mascotState === 'timeout') {
      baoMat.color.setHex(0xe2e8f0); baoMat.emissive.setHex(0x94a3b8); baoMat.emissiveIntensity = 0.06;
      group.position.x = baseX; group.position.y = baseY - 0.12;
      group.rotation.y = 0; group.rotation.z = Math.sin(elapsed * 3) * 0.18;
      armL.rotation.z = -0.15; armR.rotation.z = 0.15;
    } else if (mascotState === 'excited') {
      baoMat.color.setHex(0xfffaf0); baoMat.emissive.setHex(0xfbbf24); baoMat.emissiveIntensity = 0.28;
      group.position.x = baseX; group.position.y = baseY + Math.abs(Math.sin(elapsed * 11)) * 0.28;
      group.rotation.y = Math.sin(elapsed * 6) * 0.35; group.rotation.z = 0;
      armL.rotation.z = 0.55 + Math.sin(elapsed * 16) * 0.35; armR.rotation.z = -0.55 - Math.sin(elapsed * 16) * 0.35;
    } else {
      baoMat.color.setHex(0xfffaf0); baoMat.emissive.setHex(0xfef3c7); baoMat.emissiveIntensity = 0.14;
      group.position.x = baseX; group.position.y = baseY + Math.sin(elapsed * 2.8) * 0.10;
      group.rotation.y = Math.sin(elapsed * 1.3) * 0.22; group.rotation.z = Math.sin(elapsed * 1.8) * 0.04;
      armL.rotation.z = 0.35 + Math.sin(elapsed * 3.0) * 0.12; armR.rotation.z = -0.35 - Math.sin(elapsed * 3.0) * 0.12;
    }

    const blinkCycle = elapsed % 3.8;
    const eyeScaleY = (blinkCycle > 3.62 && blinkCycle < 3.74) ? 0.15 : 1.0;
    eyeL.scale.y = eyeScaleY; eyeR.scale.y = eyeScaleY;
    shineL.visible = eyeScaleY > 0.5; shineR.visible = eyeScaleY > 0.5;

    const targetCrown = mascotState === 'victory' ? 1 : 0.01;
    if (Math.abs(crownGroup.scale.x - targetCrown) > 0.002) {
      VEC_CROWN_TARGET.setScalar(targetCrown);
      crownGroup.scale.lerp(VEC_CROWN_TARGET, 0.18);
    }
  }

  return { group, update };
}

export function createResultsBoardAndConfetti(scene, getAvatarImage) {
  const resultsSurface = createCanvasSurface(1024, 740);
  const resultsPlaque = createRoundedPlaque(7.2, 5.2, 0.8, 0.22, 0x7c3aed, resultsSurface);
  resultsPlaque.group.position.set(0, 1.25, 1.25);
  resultsPlaque.group.visible = false;
  resultsPlaque.group.scale.set(0.01, 0.01, 0.01);
  scene.add(resultsPlaque.group);

  const confetti = [];
  const confettiGeo = new THREE.BoxGeometry(0.18, 0.18, 0.05);
  const confettiColors = [0xfacc15, 0xfb7185, 0x4ade80, 0xc084fc, 0x38bdf8];
  const confettiMats = confettiColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));

  function spawnConfetti() {
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(confettiGeo, confettiMats[i % confettiMats.length]);
      mesh.position.set((Math.random() - 0.5) * 6, 3.2, (Math.random() - 0.5) * 2);
      scene.add(mesh);
      confetti.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.14,
        vy: 0.08 + Math.random() * 0.12,
        vz: (Math.random() - 0.5) * 0.10,
        vr: (Math.random() - 0.5) * 0.25
      });
    }
  }

  function drawLightSunflower(ctx, cx, cy, r, rot, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.rotate((i / 12) * Math.PI * 2);
      ctx.beginPath(); ctx.ellipse(0, -r * 0.68, r * 0.21, r * 0.44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#f59e0b'; ctx.globalAlpha = alpha * 0.85;
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.rotate(((i + 0.5) / 12) * Math.PI * 2);
      ctx.beginPath(); ctx.ellipse(0, -r * 0.56, r * 0.16, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = alpha; ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#451a03'; ctx.globalAlpha = alpha * 0.8; ctx.beginPath(); ctx.arc(0, 0, r * 0.21, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPopupThemeTile(ctx, themeId, cx, cy, r, rot, alpha, idx) {
    if (themeId === 'sunflower' || themeId === 'twilight') {
      drawLightSunflower(ctx, cx, cy, r, rot, alpha);
      return;
    }
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.globalAlpha = alpha;
    if (themeId === 'pastel') {
      ctx.fillStyle = idx % 2 === 0 ? '#f472b6' : '#f9a8d4';
      for (let i = 0; i < 5; i++) {
        ctx.save(); ctx.rotate((i / 5) * Math.PI * 2);
        ctx.beginPath(); ctx.ellipse(0, -r * 0.56, r * 0.30, r * 0.44, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2); ctx.fill();
    } else if (themeId === 'lilac') {
      const florets = [
        { ox: 0, oy: -r * 0.34, s: 0.55, c: '#a855f7' },
        { ox: -r * 0.30, oy: r * 0.16, s: 0.50, c: '#c084fc' },
        { ox: r * 0.30, oy: r * 0.16, s: 0.50, c: '#d8b4fe' },
        { ox: 0, oy: r * 0.04, s: 0.42, c: '#e9d5ff' }
      ];
      florets.forEach((fl) => {
        ctx.fillStyle = fl.c;
        for (let i = 0; i < 4; i++) {
          ctx.save(); ctx.translate(fl.ox, fl.oy); ctx.rotate((i / 4) * Math.PI * 2);
          ctx.beginPath(); ctx.arc(0, -r * 0.20 * fl.s, r * 0.20 * fl.s, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      });
    } else if (themeId === 'bedroom') {
      if (idx % 3 === 0) {
        ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f3e8ff'; ctx.beginPath(); ctx.arc(r * 0.24, -r * 0.14, r * 0.46, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = idx % 2 === 0 ? '#a855f7' : '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65); ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r * 0.65, 0);
        ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r * 0.65); ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r * 0.65, 0);
        ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r * 0.65); ctx.fill();
      }
    } else if (themeId === 'arcade') {
      const colors = ['#38bdf8', '#fb7185', '#4ade80', '#fbbf24'];
      ctx.fillStyle = colors[idx % colors.length];
      ctx.beginPath(); ctx.roundRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84, r * 0.18); ctx.fill();
    }
    ctx.restore();
  }

  let lastResultsArgs = null;
  const AVATAR_FALLBACK_COLORS = ['#7c3aed', '#ec4899', '#0284c7', '#16a34a', '#d97706', '#9333ea'];

  function drawResultsTexture(topicStr, summaryItems, rawWinners, activeBgTheme) {
    lastResultsArgs = { topicStr, summaryItems, rawWinners, activeBgTheme };
    const { ctx, tex } = resultsSurface;
    ctx.clearRect(0, 0, 1024, 740);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, 740);
    bgGrad.addColorStop(0, '#faf5ff');
    bgGrad.addColorStop(0.55, '#f3e8ff');
    bgGrad.addColorStop(1, '#ede9fe');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 740, 30);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 740, 30);
    ctx.clip();
    const popupTiles = [
      { x: 92,  y: 138, r: 24, rot: 0.20, a: 0.30 },
      { x: 932, y: 136, r: 26, rot: 0.65, a: 0.30 },
      { x: 512, y: 146, r: 20, rot: 0.40, a: 0.22 },
      { x: 34,  y: 348, r: 28, rot: 0.85, a: 0.34 },
      { x: 990, y: 352, r: 28, rot: 0.15, a: 0.34 },
      { x: 512, y: 365, r: 22, rot: 0.55, a: 0.24 },
      { x: 245, y: 605, r: 24, rot: 0.75, a: 0.28 },
      { x: 778, y: 608, r: 24, rot: 0.35, a: 0.28 },
      { x: 64,  y: 676, r: 46, rot: 0.25, a: 0.72 },
      { x: 148, y: 706, r: 28, rot: 0.70, a: 0.56 },
      { x: 960, y: 676, r: 46, rot: 0.48, a: 0.72 },
      { x: 876, y: 706, r: 28, rot: 0.90, a: 0.56 }
    ];
    popupTiles.forEach((f, idx) => drawPopupThemeTile(ctx, activeBgTheme, f.x, f.y, f.r, f.rot, f.a, idx));
    ctx.restore();

    ctx.strokeStyle = '#0b0f19';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(5, 5, 1014, 730, 26);
    ctx.stroke();

    const hdrGrad = ctx.createLinearGradient(32, 24, 992, 92);
    hdrGrad.addColorStop(0, '#7c3aed');
    hdrGrad.addColorStop(0.5, '#9333ea');
    hdrGrad.addColorStop(1, '#a855f7');
    ctx.fillStyle = hdrGrad;
    ctx.beginPath();
    ctx.roundRect(32, 22, 960, 70, 20);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0b0f19';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText("🏆 THIS ROUND'S POINTS ✨", 512, 58);

    if (topicStr) {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.roundRect(212, 102, 600, 46, 23);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#0b0f19';
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.font = '700 26px Fredoka, sans-serif';
      ctx.fillText(topicStr, 512, 126, 560);
    }

    const list = (Array.isArray(summaryItems) ? summaryItems : []).slice(0, 8);
    list.forEach((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 44 + col * 474;
      const y = 160 + row * 48;
      const solved = !!s.solved;
      ctx.fillStyle = solved ? '#86efac' : '#fecdd3';
      ctx.beginPath();
      ctx.roundRect(x, y, 462, 40, 12);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#0b0f19';
      ctx.stroke();
      ctx.fillStyle = solved ? '#052e16' : '#881337';
      ctx.font = '700 22px Fredoka, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${solved ? '✓' : '✕'} ${String(s.word || '').toUpperCase()}`, x + 16, y + 21, 430);
    });

    const totals = new Map();
    (Array.isArray(rawWinners) ? rawWinners : []).forEach((w) => {
      const key = String(w.user || w.nickname || '').trim().toLowerCase();
      if (!key) return;
      const prev = totals.get(key) || { name: w.nickname || w.user, avatar: w.avatar || w.pic || w.profilePictureUrl || '', points: 0 };
      if (!prev.avatar && (w.avatar || w.pic || w.profilePictureUrl)) prev.avatar = w.avatar || w.pic || w.profilePictureUrl;
      prev.points += Number(w.points || 5);
      totals.set(key, prev);
    });
    const ranked = Array.from(totals.values()).sort((a, b) => b.points - a.points);

    if (ranked.length > 0) {
      const top3 = ranked.slice(0, 3);
      const cardW = 296, cardGap = 24;
      const totalPodiumW = top3.length * cardW + (top3.length - 1) * cardGap;
      const podiumStartX = 512 - totalPodiumW / 2;
      const podiumY = 368, cardH = 224;
      const tierStyles = [
        { bgTop: '#fef08a', bgBot: '#fde047', border: '#d97706', badge: '🥇 1ST', pillBg: '#7c3aed' },
        { bgTop: '#f8fafc', bgBot: '#e2e8f0', border: '#64748b', badge: '🥈 2ND', pillBg: '#6d28d9' },
        { bgTop: '#ffedd5', bgBot: '#fed7aa', border: '#c2410c', badge: '🥉 3RD', pillBg: '#6d28d9' }
      ];

      top3.forEach((w, i) => {
        const st = tierStyles[i];
        const cx = podiumStartX + i * (cardW + cardGap);
        const midX = cx + cardW / 2;

        ctx.fillStyle = 'rgba(11, 15, 25, 0.16)';
        ctx.beginPath(); ctx.roundRect(cx + 4, podiumY + 6, cardW, cardH, 20); ctx.fill();

        const cGrad = ctx.createLinearGradient(cx, podiumY, cx, podiumY + cardH);
        cGrad.addColorStop(0, st.bgTop); cGrad.addColorStop(1, st.bgBot);
        ctx.fillStyle = cGrad;
        ctx.beginPath(); ctx.roundRect(cx, podiumY, cardW, cardH, 20); ctx.fill();
        ctx.lineWidth = 4.5; ctx.strokeStyle = '#0b0f19'; ctx.stroke();

        ctx.fillStyle = '#0b0f19'; ctx.font = '700 22px Fredoka, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(st.badge, midX, podiumY + 26);

        const avR = 36, avY = podiumY + 86;
        const img = getAvatarImage(w.avatar, () => {
          if (lastResultsArgs) drawResultsTexture(lastResultsArgs.topicStr, lastResultsArgs.summaryItems, lastResultsArgs.rawWinners, lastResultsArgs.activeBgTheme);
        });
        ctx.save(); ctx.beginPath(); ctx.arc(midX, avY, avR, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
        if (img) ctx.drawImage(img, midX - avR, avY - avR, avR * 2, avR * 2);
        else {
          ctx.fillStyle = AVATAR_FALLBACK_COLORS[i % AVATAR_FALLBACK_COLORS.length];
          ctx.fillRect(midX - avR, avY - avR, avR * 2, avR * 2);
          ctx.fillStyle = '#ffffff'; ctx.font = '700 32px Fredoka, sans-serif';
          ctx.fillText(String(w.name || 'V').replace(/^@/, '').charAt(0).toUpperCase(), midX, avY + 2);
        }
        ctx.restore();
        ctx.beginPath(); ctx.arc(midX, avY, avR, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = st.border; ctx.stroke();

        ctx.fillStyle = '#0b0f19'; ctx.font = '700 22px Fredoka, sans-serif';
        ctx.fillText(`@${w.name}`, midX, podiumY + 146, cardW - 24);

        ctx.fillStyle = st.pillBg;
        ctx.beginPath(); ctx.roundRect(midX - 88, podiumY + 168, 176, 38, 19); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#0b0f19'; ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = '700 21px Fredoka, sans-serif';
        ctx.fillText(`+${w.points} PTS 💜`, midX, podiumY + 188);
      });

      if (ranked.length > 3) {
        const also = ranked.slice(3, 7).map((w) => `@${w.name} (+${w.points})`).join('  •  ');
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath(); ctx.roundRect(44, 606, 936, 42, 14); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#c4b5fd'; ctx.stroke();
        ctx.fillStyle = '#4c1d95'; ctx.font = '700 20px Fredoka, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`✨ ALSO SCORED:  ${also}`, 512, 628, 900);
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(112, 410, 800, 130, 22); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#0b0f19'; ctx.stroke();
      ctx.fillStyle = '#4c1d95'; ctx.font = '700 32px Fredoka, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⏰ No solvers this round — get ready!', 512, 476);
    }

    ctx.fillStyle = '#7c3aed';
    ctx.beginPath(); ctx.roundRect(232, 666, 560, 46, 23); ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#0b0f19'; ctx.stroke();
    ctx.fillStyle = '#fef08a'; ctx.font = '700 24px Fredoka, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('NEXT PUZZLE STARTING SOON... 🌻', 512, 690);
    tex.needsUpdate = true;
  }

  const VEC_ONE = new THREE.Vector3(1, 1, 1);
  const VEC_TINY = new THREE.Vector3(0.01, 0.01, 0.01);

  function update(showResultsBoard, dt60, elapsed) {
    if (showResultsBoard) {
      resultsPlaque.group.visible = true;
      if (Math.abs(resultsPlaque.group.scale.x - 1) > 0.002) resultsPlaque.group.scale.lerp(VEC_ONE, 0.16);
      else if (resultsPlaque.group.scale.x !== 1) resultsPlaque.group.scale.copy(VEC_ONE);
      resultsPlaque.group.rotation.y = Math.sin(elapsed * 1.1) * 0.04;
    } else if (resultsPlaque.group.visible) {
      resultsPlaque.group.scale.lerp(VEC_TINY, 0.22);
      if (resultsPlaque.group.scale.x < 0.03) resultsPlaque.group.visible = false;
    }

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.vy -= 0.004 * dt60;
      c.mesh.position.x += c.vx * dt60;
      c.mesh.position.y += c.vy * dt60;
      c.mesh.position.z += c.vz * dt60;
      c.mesh.rotation.x += c.vr * dt60;
      c.mesh.rotation.y += c.vr * dt60;
      if (c.mesh.position.y < -3.8) {
        scene.remove(c.mesh);
        confetti.splice(i, 1);
      }
    }
  }

  function redrawIfVisible(activeBgTheme) {
    if (resultsPlaque.group.visible && lastResultsArgs) {
      drawResultsTexture(lastResultsArgs.topicStr, lastResultsArgs.summaryItems, lastResultsArgs.rawWinners, activeBgTheme);
    }
  }

  return { resultsPlaque, drawResultsTexture, redrawIfVisible, spawnConfetti, update };
}
