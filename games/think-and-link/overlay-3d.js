// games/think-and-link/overlay-3d.js
import * as THREE from 'three';

(async function () {
  const urlParams = new URLSearchParams(window.location.search);
  const isAdmin = urlParams.get('admin') === 'true';
  const socket = isAdmin ? window.io('/admin') : window.io();
  const container = document.getElementById('tal3d-container');
  if (!container) return;

  // Wait for Fredoka font so CanvasTextures render crisply on first paint
  try {
    await document.fonts.ready;
  } catch (e) {}

  // ---------------------------------------------------------------------------
  // 1. Audio Synthesizer (respects Ally's Stream Hub global audioSettings)
  // ---------------------------------------------------------------------------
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

  function getAudioContext() {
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
      const ctx = getAudioContext();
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

  // ---------------------------------------------------------------------------
  // 2. Three.js Scene + 6 Live-Switchable Background Themes
  // ---------------------------------------------------------------------------
  const scene = new THREE.Scene();
  const VALID_BG_THEMES = new Set(['sunflower', 'twilight', 'pastel', 'arcade', 'bedroom', 'lilac']);
  const URL_BG_OVERRIDE = urlParams.get('bg');
  let activeBgTheme = VALID_BG_THEMES.has(URL_BG_OVERRIDE) ? URL_BG_OVERRIDE : 'sunflower';
  const skyTextureCache = new Map();

  function drawLightSunflower(ctx, cx, cy, r, rot, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    const petals = 12;
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i / petals) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.68, r * 0.21, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = '#f59e0b';
    ctx.globalAlpha = alpha * 0.85;
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate(((i + 0.5) / petals) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.56, r * 0.16, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#451a03';
    ctx.globalAlpha = alpha * 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.21, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTiledSunflowers(ctx, upperAlphaBoost = 1) {
    const tiledFlowers = [
      { x: 95,  y: 95,  r: 30, rot: 0.15, a: 0.42 * upperAlphaBoost },
      { x: 340, y: 115, r: 44, rot: 0.55, a: 0.36 * upperAlphaBoost },
      { x: 590, y: 88,  r: 24, rot: 0.90, a: 0.40 * upperAlphaBoost },
      { x: 870, y: 120, r: 36, rot: 0.30, a: 0.38 * upperAlphaBoost },
      { x: 205, y: 275, r: 22, rot: 0.75, a: 0.40 * upperAlphaBoost },
      { x: 465, y: 245, r: 38, rot: 0.20, a: 0.36 * upperAlphaBoost },
      { x: 745, y: 290, r: 46, rot: 0.65, a: 0.35 * upperAlphaBoost },
      { x: 945, y: 275, r: 26, rot: 1.10, a: 0.42 * upperAlphaBoost },
      { x: 85,  y: 445, r: 42, rot: 0.40, a: 0.40 * upperAlphaBoost },
      { x: 335, y: 470, r: 26, rot: 0.85, a: 0.44 * upperAlphaBoost },
      { x: 615, y: 440, r: 34, rot: 0.12, a: 0.40 * upperAlphaBoost },
      { x: 885, y: 475, r: 44, rot: 0.50, a: 0.38 * upperAlphaBoost },
      { x: 220, y: 650, r: 32, rot: 0.95, a: 0.45 * upperAlphaBoost },
      { x: 510, y: 635, r: 24, rot: 0.35, a: 0.42 * upperAlphaBoost },
      { x: 785, y: 660, r: 38, rot: 0.70, a: 0.44 * upperAlphaBoost },
      { x: 75,  y: 785, r: 54, rot: 0.22, a: 0.74 },
      { x: 185, y: 885, r: 42, rot: 0.68, a: 0.68 },
      { x: 90,  y: 935, r: 62, rot: 0.12, a: 0.78 },
      { x: 945, y: 785, r: 54, rot: 0.48, a: 0.74 },
      { x: 835, y: 885, r: 42, rot: 0.92, a: 0.68 },
      { x: 930, y: 935, r: 62, rot: 0.34, a: 0.78 },
      { x: 410, y: 845, r: 30, rot: 0.18, a: 0.38 },
      { x: 625, y: 855, r: 28, rot: 0.82, a: 0.38 }
    ];
    tiledFlowers.forEach((f) => drawLightSunflower(ctx, f.x, f.y, f.r, f.rot, f.a));
  }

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

      // Soft twilight stars
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      for (let i = 0; i < 42; i++) {
        const sx = (i * 239 + 53) % 980 + 22;
        const sy = (i * 137 + 31) % 520 + 20;
        const sr = (i % 3 === 0) ? 2.6 : 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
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
      // Cozy purple-lit bedroom backdrop (no text or wording anywhere)
      const wallGrad = ctx.createLinearGradient(0, 0, 0, 1024);
      wallGrad.addColorStop(0.0, '#140a2b');
      wallGrad.addColorStop(0.55, '#2b1354');
      wallGrad.addColorStop(0.88, '#3b1c6e');
      wallGrad.addColorStop(1.0, '#1e1038');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, 1024, 1024);

      // Ambient purple & pink LED ceiling strip glow
      const ledTop = ctx.createLinearGradient(0, 0, 0, 140);
      ledTop.addColorStop(0, 'rgba(216, 180, 254, 0.65)');
      ledTop.addColorStop(0.35, 'rgba(168, 85, 247, 0.35)');
      ledTop.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = ledTop;
      ctx.fillRect(0, 0, 1024, 140);

      // Cozy moonlit window on the right wall
      const winX = 685, winY = 175, winW = 240, winH = 310;
      const winGlow = ctx.createRadialGradient(winX + winW / 2, winY + winH / 2, 30, winX + winW / 2, winY + winH / 2, 260);
      winGlow.addColorStop(0, 'rgba(192, 132, 252, 0.42)');
      winGlow.addColorStop(1, 'rgba(192, 132, 252, 0)');
      ctx.fillStyle = winGlow;
      ctx.fillRect(winX - 120, winY - 120, winW + 240, winH + 240);

      // Night sky inside window
      const skyWin = ctx.createLinearGradient(winX, winY, winX, winY + winH);
      skyWin.addColorStop(0, '#0f0a29');
      skyWin.addColorStop(1, '#311b6b');
      ctx.fillStyle = skyWin;
      ctx.beginPath();
      ctx.roundRect(winX, winY, winW, winH, 16);
      ctx.fill();

      // Crescent moon & stars inside window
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

      // Window frame & panes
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

      // Cozy purple curtains flanking window
      ctx.fillStyle = 'rgba(88, 28, 135, 0.72)';
      ctx.beginPath();
      ctx.roundRect(winX - 24, winY - 12, 46, winH + 34, 12);
      ctx.roundRect(winX + winW - 22, winY - 12, 46, winH + 34, 12);
      ctx.fill();

      // Floating shelf & potted plant silhouette on left wall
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

      // Warm bedside lamp glow on bottom-left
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
      // Default: 'sunflower' (Sunlit Golden-Sky Meadow)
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

  scene.background = getSkyTexture(activeBgTheme);
  scene.fog = new THREE.FogExp2(0xfef3c7, 0.012);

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

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x86efac, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
  keyLight.position.set(5, 10, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 30;
  const sDim = 10;
  keyLight.shadow.camera.left = -sDim;
  keyLight.shadow.camera.right = sDim;
  keyLight.shadow.camera.top = sDim;
  keyLight.shadow.camera.bottom = -sDim;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xfbbf24, 0.65);
  rimLight.position.set(-6, 4, -5);
  scene.add(rimLight);

  // Sunlit green meadow ground & rolling background hills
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

  // ---------------------------------------------------------------------------
  // 3. Procedural 3D Sunflowers + Drifting Golden Petals
  // ---------------------------------------------------------------------------
  function createSunflowerSeedTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#451a03';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 85; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i) * 5.8;
      ctx.fillStyle = i % 2 === 0 ? '#78350f' : '#92400e';
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const seedTex = createSunflowerSeedTexture();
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
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2
  });
  sharedPetalGeo.center();

  const sharedSfCenterGeo = new THREE.CylinderGeometry(0.46, 0.44, 0.16, 20);

  function createSunflower3D(stemHeight = 3.2, headScale = 1.0) {
    const group = new THREE.Group();

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08 * headScale, 0.12 * headScale, stemHeight, 10),
      sfStemMat
    );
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

    const petalCount = 14;
    for (let i = 0; i < petalCount; i++) {
      const angle = (i / petalCount) * Math.PI * 2;
      const p = new THREE.Mesh(sharedPetalGeo, sfPetalMatOuter);
      p.position.set(Math.cos(angle) * 0.68, Math.sin(angle) * 0.68, -0.02);
      p.rotation.z = angle - Math.PI / 2;
      p.rotation.x = 0.14;
      head.add(p);
    }
    for (let i = 0; i < petalCount; i++) {
      const angle = ((i + 0.5) / petalCount) * Math.PI * 2;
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

  const sunflowerGroup = new THREE.Group();
  scene.add(sunflowerGroup);

  const sunflowers = [];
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

  sfPlacements.forEach((cfg, idx) => {
    const sf = createSunflower3D(cfg.h, cfg.s);
    sf.position.set(cfg.x, cfg.y, cfg.z);
    sf.rotation.y = cfg.rotY;
    sunflowerGroup.add(sf);
    sunflowers.push({
      group: sf,
      baseRotZ: (idx % 2 === 0 ? 1 : -1) * 0.04,
      speed: 0.9 + (idx % 4) * 0.22,
      phase: idx * 0.9
    });
  });

  // --- Theme Prop Group: Neon Arcade Cubes ---
  const arcadeGroup = new THREE.Group();
  arcadeGroup.visible = false;
  scene.add(arcadeGroup);
  const arcadeCubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const arcadeColors = [0x38bdf8, 0xfb7185, 0x4ade80, 0xfbbf24];
  const arcadeCubeMats = arcadeColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.1 }));
  const arcadeCubes = [];
  for (let i = 0; i < 10; i++) {
    const mesh = new THREE.Mesh(arcadeCubeGeo, arcadeCubeMats[i % arcadeCubeMats.length]);
    mesh.scale.setScalar(0.42 + (i % 3) * 0.18);
    mesh.position.set((Math.random() - 0.5) * 14, -0.8 + Math.random() * 5.2, -3.2 - Math.random() * 5.5);
    arcadeGroup.add(mesh);
    arcadeCubes.push({ mesh, speed: 0.5 + (i % 4) * 0.2, offset: i * 0.7 });
  }

  // --- Theme Prop Group: Lilac Field / Pastel Blossoms ---
  const lilacGroup = new THREE.Group();
  lilacGroup.visible = false;
  scene.add(lilacGroup);
  const lilacStalks = [];
  const lilacMatA = new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.45 });
  const lilacMatB = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, roughness: 0.45 });
  const lilacMatPink = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.45 });
  const sharedLilacPuffGeo = new THREE.SphereGeometry(0.18, 10, 10);

  function createLilacStalk(stemHeight, scale, usePastelPink = false) {
    const g = new THREE.Group();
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

    // Conical cluster of tiny blossoms
    for (let k = 0; k < 14; k++) {
      const t = k / 13;
      const rad = (1 - t * 0.75) * 0.32 * scale;
      const ang = k * 2.4;
      const mat = usePastelPink ? (k % 2 === 0 ? lilacMatPink : lilacMatB) : (k % 2 === 0 ? lilacMatA : lilacMatB);
      const puff = new THREE.Mesh(sharedLilacPuffGeo, mat);
      puff.scale.setScalar((0.75 + (1 - t) * 0.45) * scale);
      puff.position.set(Math.cos(ang) * rad, stemHeight - 0.15 + t * 1.1 * scale, Math.sin(ang) * rad);
      g.add(puff);
    }
    return g;
  }

  sfPlacements.forEach((cfg, idx) => {
    const stalk = createLilacStalk(cfg.h * 0.92, cfg.s * 0.95, false);
    stalk.position.set(cfg.x, cfg.y, cfg.z);
    lilacGroup.add(stalk);
    lilacStalks.push({
      group: stalk,
      baseRotZ: (idx % 2 === 0 ? 1 : -1) * 0.03,
      speed: 0.85 + (idx % 4) * 0.2,
      phase: idx * 0.85
    });
  });

  // --- Theme Prop Group: Cozy Purple-Lit Bedroom (No text/wording) ---
  const bedroomGroup = new THREE.Group();
  bedroomGroup.visible = false;
  scene.add(bedroomGroup);
  const fairyBulbs = [];
  const fairyMatWarm = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 0.95 });
  const fairyMatPurple = new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0xa855f7, emissiveIntensity: 0.95 });
  const fairyGeo = new THREE.SphereGeometry(0.11, 12, 12);
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const x = -5.8 + t * 11.6;
    const sag = Math.sin(t * Math.PI) * -0.85;
    const y = 4.65 + sag;
    const bulb = new THREE.Mesh(fairyGeo, i % 2 === 0 ? fairyMatWarm : fairyMatPurple);
    bulb.position.set(x, y, -2.1);
    bedroomGroup.add(bulb);
    fairyBulbs.push({ mesh: bulb, phase: i * 0.65 });
  }
  // Cozy bedside lamp shade + base on bottom-left
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-5.2, -2.55, -2.2);
  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.34, 0.85, 16),
    new THREE.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.4 })
  );
  lampBase.position.y = -0.85;
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.62, 0.68, 20),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.75, roughness: 0.3 })
  );
  lampGroup.add(lampBase, lampShade);
  bedroomGroup.add(lampGroup);

  const driftingMatA = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
  const driftingMatB = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
  const driftingPetals = [];
  for (let i = 0; i < 18; i++) {
    const mat = i % 2 === 0 ? driftingMatA : driftingMatB;
    const mesh = new THREE.Mesh(sharedPetalGeo, mat);
    mesh.scale.setScalar(0.26 + Math.random() * 0.24);
    mesh.position.set(
      (Math.random() - 0.5) * 16,
      -2.5 + Math.random() * 8.5,
      -2.5 - Math.random() * 5.0
    );
    scene.add(mesh);
    driftingPetals.push({
      mesh,
      speedY: 0.16 + Math.random() * 0.22,
      swaySpeed: 0.8 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      rotSpeed: 0.5 + Math.random() * 0.9
    });
  }

  let showResultsBoard = false;
  let lastResultsArgs = null;

  function applyBackgroundTheme(themeId) {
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
      scene.fog.color.setHex(0x4c1d95);
      meadow.material.color.setHex(0x1e3a2f);
      hillMat1.color.setHex(0x14532d);
      hillMat2.color.setHex(0x166534);
      hemiLight.color.setHex(0xfde68a);
      hemiLight.groundColor.setHex(0x4c1d95);
      hemiLight.intensity = 1.15;
      rimLight.color.setHex(0xfbbf24);
      driftingMatA.color.setHex(0xfacc15);
      driftingMatB.color.setHex(0xf59e0b);
    } else if (next === 'pastel') {
      scene.fog.color.setHex(0xfbcfe8);
      meadow.material.color.setHex(0xbbf7d0);
      hillMat1.color.setHex(0x86efac);
      hillMat2.color.setHex(0xf9a8d4);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0xfbcfe8);
      hemiLight.intensity = 1.35;
      rimLight.color.setHex(0xf472b6);
      lilacMatA.color.setHex(0xf9a8d4);
      lilacMatB.color.setHex(0xfbcfe8);
      driftingMatA.color.setHex(0xf9a8d4);
      driftingMatB.color.setHex(0xe9d5ff);
    } else if (next === 'arcade') {
      scene.fog.color.setHex(0xbae6fd);
      meadow.material.color.setHex(0xe0f2fe);
      hillMat1.color.setHex(0xbae6fd);
      hillMat2.color.setHex(0x7dd3fc);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0x38bdf8);
      hemiLight.intensity = 1.25;
      rimLight.color.setHex(0xfb7185);
    } else if (next === 'bedroom') {
      scene.fog.color.setHex(0x2e1065);
      meadow.material.color.setHex(0x1e1038);
      hillMat1.color.setHex(0x2e1065);
      hillMat2.color.setHex(0x3b0764);
      hemiLight.color.setHex(0xe9d5ff);
      hemiLight.groundColor.setHex(0x3b0764);
      hemiLight.intensity = 1.18;
      rimLight.color.setHex(0xc084fc);
      driftingMatA.color.setHex(0xe9d5ff);
      driftingMatB.color.setHex(0xfde68a);
    } else if (next === 'lilac') {
      scene.fog.color.setHex(0xe9d5ff);
      meadow.material.color.setHex(0xd8b4fe);
      hillMat1.color.setHex(0xc084fc);
      hillMat2.color.setHex(0xa855f7);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0xd8b4fe);
      hemiLight.intensity = 1.32;
      rimLight.color.setHex(0xc084fc);
      lilacMatA.color.setHex(0xa855f7);
      lilacMatB.color.setHex(0xe9d5ff);
      driftingMatA.color.setHex(0xc084fc);
      driftingMatB.color.setHex(0xe9d5ff);
    } else {
      // 'sunflower'
      scene.fog.color.setHex(0xfef3c7);
      meadow.material.color.setHex(0x86efac);
      hillMat1.color.setHex(0x4ade80);
      hillMat2.color.setHex(0x22c55e);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0x86efac);
      hemiLight.intensity = 1.35;
      rimLight.color.setHex(0xfbbf24);
      driftingMatA.color.setHex(0xfacc15);
      driftingMatB.color.setHex(0xf59e0b);
    }

    if (showResultsBoard && lastResultsArgs) {
      drawResultsTexture(lastResultsArgs.topicStr, lastResultsArgs.slots, lastResultsArgs.rawWinners);
    }
  }

  applyBackgroundTheme(activeBgTheme);

  // ---------------------------------------------------------------------------
  // 4. Cute 3D Bao Dumpling Mascot (5 Reactive States)
  // ---------------------------------------------------------------------------
  const mascotGroup = new THREE.Group();
  const MASCOT_BASE_X = -3.75;
  const MASCOT_BASE_Y = 3.70;
  mascotGroup.position.set(MASCOT_BASE_X, MASCOT_BASE_Y, 0.45);
  mascotGroup.scale.setScalar(0.82);

  const baoMat = new THREE.MeshStandardMaterial({
    color: 0xfffaf0,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.14,
    roughness: 0.40,
    metalness: 0.02
  });
  const baoPleatMat = new THREE.MeshStandardMaterial({
    color: 0xf6e4c8,
    emissive: 0xfde68a,
    emissiveIntensity: 0.08,
    roughness: 0.48,
    metalness: 0.02
  });

  const baoBody = new THREE.Mesh(new THREE.SphereGeometry(0.76, 32, 24), baoMat);
  baoBody.scale.set(1.16, 0.88, 1.0);
  baoBody.castShadow = true;
  mascotGroup.add(baoBody);

  const pleatGeo = new THREE.SphereGeometry(0.18, 14, 12);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const pleat = new THREE.Mesh(pleatGeo, baoPleatMat);
    pleat.scale.set(0.68, 1.35, 1.05);
    pleat.position.set(Math.cos(a) * 0.24, 0.62, Math.sin(a) * 0.22);
    pleat.rotation.y = -a;
    pleat.rotation.z = 0.42;
    mascotGroup.add(pleat);
  }
  const topPinch = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 14), baoMat);
  topPinch.scale.set(1.0, 0.72, 1.0);
  topPinch.position.set(0, 0.74, 0);
  mascotGroup.add(topPinch);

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
  mascotGroup.add(eyeL, shineL, eyeR, shineR);

  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 });
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 12), cheekMat);
  cheekL.scale.set(1.25, 0.78, 0.55);
  cheekL.position.set(-0.46, -0.09, 0.62);
  const cheekR = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 12), cheekMat);
  cheekR.scale.set(1.25, 0.78, 0.55);
  cheekR.position.set(0.46, -0.09, 0.62);
  mascotGroup.add(cheekL, cheekR);

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 10, 20, Math.PI), eyeMat);
  smile.position.set(0, -0.06, 0.74);
  smile.rotation.z = Math.PI;
  mascotGroup.add(smile);

  const armGeo = new THREE.SphereGeometry(0.16, 14, 12);
  const armL = new THREE.Mesh(armGeo, baoMat);
  armL.scale.set(1.35, 0.78, 0.85);
  armL.position.set(-0.88, -0.10, 0.14);
  armL.rotation.z = 0.35;

  const armR = new THREE.Mesh(armGeo, baoMat);
  armR.scale.set(1.35, 0.78, 0.85);
  armR.position.set(0.88, -0.10, 0.14);
  armR.rotation.z = -0.35;
  mascotGroup.add(armL, armR);

  const sweatDrop = new THREE.Mesh(
    new THREE.ConeGeometry(0.095, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15 })
  );
  sweatDrop.position.set(0.68, 0.38, 0.38);
  sweatDrop.rotation.z = -0.32;
  sweatDrop.visible = false;
  mascotGroup.add(sweatDrop);

  const crownGroup = new THREE.Group();
  const crownBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.24, 0.28, 6),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.35 })
  );
  crownGroup.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.35 })
    );
    tip.position.set(Math.cos(a) * 0.25, 0.16, Math.sin(a) * 0.25);
    crownGroup.add(tip);
  }
  crownGroup.position.set(0, 0.96, 0);
  crownGroup.scale.set(0.01, 0.01, 0.01);
  mascotGroup.add(crownGroup);
  scene.add(mascotGroup);

  // ---------------------------------------------------------------------------
  // 5. Slightly Rounded 3D Plaque Builder & Persistent CanvasSurfaces
  // ---------------------------------------------------------------------------
  function createRoundedRectShape(w, h, r) {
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

  function createRoundedFrontCapGeometry(w, h, r) {
    const shape = createRoundedRectShape(w, h, r);
    const geo = new THREE.ShapeGeometry(shape, 8);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) + w / 2) / w;
      const v = (pos.getY(i) + h / 2) / h;
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
    return geo;
  }

  function createRoundedBodyGeometry(w, h, depth, r) {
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

  function createCanvasSurface(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { canvas, ctx, tex };
  }

  function createBrightFrontMaterial(tex) {
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.22,
      roughness: 0.22
    });
  }

  function createRoundedPlaque(w, h, depth, radius, sideHex, surface) {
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

  function drawRoundedBoardTexture(surface, bgHex, borderHex, cornerPx, lines) {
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

  // Static 3D Boards (exact events-listener sizes & positions, slightly rounded)
  const topicSurface = createCanvasSurface(1024, 220);
  const topicPlaque = createRoundedPlaque(6.8, 1.45, 0.85, 0.18, 0xa855f7, topicSurface);
  topicPlaque.group.position.set(0, 2.50, -0.35);
  scene.add(topicPlaque.group);

  const roundSurface = createCanvasSurface(512, 128);
  const roundPlaque = createRoundedPlaque(2.8, 0.65, 0.7, 0.14, 0x16a34a, roundSurface);
  roundPlaque.group.position.set(-1.55, 3.75, -0.35);
  scene.add(roundPlaque.group);

  const timerSurface = createCanvasSurface(384, 128);
  const timerPlaque = createRoundedPlaque(1.9, 0.65, 0.7, 0.14, 0xd97706, timerSurface);
  timerPlaque.group.position.set(1.85, 3.75, -0.35);
  scene.add(timerPlaque.group);

  const resultsSurface = createCanvasSurface(1024, 740);
  const resultsPlaque = createRoundedPlaque(7.2, 5.2, 0.8, 0.22, 0x7c3aed, resultsSurface);
  resultsPlaque.group.position.set(0, 1.25, 1.25);
  resultsPlaque.group.visible = false;
  resultsPlaque.group.scale.set(0.01, 0.01, 0.01);
  scene.add(resultsPlaque.group);

  // ---------------------------------------------------------------------------
  // 6. 2x4 Slightly Rounded 3D Answer Word Boxes + Multi-Winner Profile Pictures
  // ---------------------------------------------------------------------------
  const SLOT_ACCENTS = [
    '#4ade80', '#38bdf8', '#fbbf24', '#fb7185',
    '#a78bfa', '#2dd4bf', '#fb923c', '#34d399'
  ];

  const sharedTileBodyGeo = createRoundedBodyGeometry(3.8, 0.95, 0.75, 0.14);
  const sharedTileFrontGeo = createRoundedFrontCapGeometry(3.78, 0.93, 0.14);
  const sharedTileSideMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.1 });

  const tileGroup = new THREE.Group();
  scene.add(tileGroup);
  let tiles = [];

  // Avatar cache for circular profile pictures
  const avatarCache = new Map();
  const AVATAR_FALLBACK_COLORS = ['#7c3aed', '#ec4899', '#0284c7', '#16a34a', '#d97706', '#9333ea'];

  function getAvatarImage(url, onReady) {
    if (!url) return null;
    const entry = avatarCache.get(url);
    if (entry) {
      return entry.loaded && !entry.failed ? entry.img : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const record = { img, loaded: false, failed: false };
    avatarCache.set(url, record);
    img.onload = () => {
      record.loaded = true;
      if (onReady) onReady();
    };
    img.onerror = () => {
      record.failed = true;
    };
    img.src = url;
    return null;
  }

  function getSlotWinners(slot) {
    if (Array.isArray(slot.winners) && slot.winners.length > 0) {
      return slot.winners.slice(0, 6);
    }
    if (slot.foundBy) {
      return [slot.foundBy];
    }
    return [];
  }

  function drawAnswerTexture(surface, slot, idx) {
    const { ctx, tex } = surface;
    const w = 512;
    const h = 140;
    const r = 20;
    const accent = SLOT_ACCENTS[idx % SLOT_ACCENTS.length];
    const isRevealed = !!slot.revealed;
    const winners = getSlotWinners(slot);
    const isMissed = !!(isRevealed && (slot.missedReveal || winners.length === 0));

    ctx.clearRect(0, 0, w, h);

    if (isMissed) {
      ctx.fillStyle = '#fecdd3';
    } else if (isRevealed) {
      ctx.fillStyle = accent;
    } else {
      ctx.fillStyle = '#f3e8ff';
    }
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, r);
    ctx.fill();

    ctx.strokeStyle = '#0b0f19';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, r - 3);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isRevealed) {
      const wordText = String(slot.word || slot.hint || '').toUpperCase();
      ctx.fillStyle = '#0b0f19';

      if (isMissed) {
        ctx.font = '700 50px Fredoka, sans-serif';
        ctx.fillText(wordText, 256, 52, 460);
        ctx.fillStyle = '#881337';
        ctx.font = '700 24px Fredoka, sans-serif';
        ctx.fillText('⏰ MISSED', 256, 106, 460);
      } else if (winners.length > 0) {
        // Show solved word on top and circular profile pictures (no names!) below
        ctx.font = '700 46px Fredoka, sans-serif';
        ctx.fillText(wordText, 256, 44, 460);

        const radius = 19;
        const gap = 10;
        const totalW = winners.length * (radius * 2) + (winners.length - 1) * gap;
        const startX = 256 - totalW / 2 + radius;
        const cy = 102;

        winners.forEach((win, wIdx) => {
          const name = win.nickname || win.user || win.username || 'Viewer';
          const picUrl = win.avatar || win.pic || win.profilePictureUrl || win.avatarUrl || '';
          const img = getAvatarImage(picUrl, () => {
            lastSlotSignatures[idx] = '';
            if (tiles[idx] && latestSlots[idx]) {
              drawAnswerTexture(tiles[idx].surface, latestSlots[idx], idx);
            }
          });

          const cx = startX + wIdx * (radius * 2 + gap);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();

          if (img) {
            ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
          } else {
            ctx.fillStyle = AVATAR_FALLBACK_COLORS[(idx + wIdx) % AVATAR_FALLBACK_COLORS.length];
            ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 18px Fredoka, sans-serif';
            ctx.fillText(name.replace(/^@/, '').charAt(0).toUpperCase() || 'V', cx, cy + 1);
          }
          ctx.restore();

          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.lineWidth = wIdx === 0 ? 3.5 : 2.5;
          ctx.strokeStyle = wIdx === 0 ? '#fbbf24' : '#0b0f19';
          ctx.stroke();

          if (wIdx === 0) {
            ctx.font = '700 14px sans-serif';
            ctx.fillText('👑', cx, cy - radius - 6);
          }
        });
      } else {
        ctx.font = '700 56px Fredoka, sans-serif';
        ctx.fillText(wordText, 256, 72, 460);
      }
    } else {
      // Unrevealed slot: spaced letter hints + admin host peek in sky blue
      const rawHint = String(slot.hint || '_').trim().toUpperCase();
      const hintTokens = rawHint.includes(' ') ? rawHint.split(/\s+/) : rawHint.split('');
      const secretChars = (isAdmin && slot.word) ? String(slot.word).trim().toUpperCase().split('') : null;

      const tokens = hintTokens.map((hCh, cIdx) => {
        if (hCh !== '_') {
          return { ch: hCh, isBlank: false, color: '#0b0f19' };
        }
        if (secretChars && secretChars[cIdx] && /[A-Z0-9]/.test(secretChars[cIdx])) {
          return { ch: secretChars[cIdx], isBlank: false, color: '#0284c7' };
        }
        return { ch: '_', isBlank: true, color: '#6d28d9' };
      });

      let fontSize = 46;
      if (tokens.length > 8) fontSize = 38;
      if (tokens.length > 10) fontSize = 32;
      ctx.font = `700 ${fontSize}px Fredoka, sans-serif`;

      const gap = Math.max(8, Math.round(fontSize * 0.24));
      const charW = fontSize * 0.56;
      const totalW = tokens.length * charW + Math.max(0, tokens.length - 1) * gap;
      const maxAvail = 395;
      const scale = totalW > maxAvail ? maxAvail / totalW : 1;

      ctx.save();
      ctx.translate(232, 74);
      ctx.scale(scale, 1);
      let cx = -totalW / 2 + charW / 2;
      tokens.forEach((t) => {
        if (t.isBlank) {
          ctx.fillStyle = t.color;
          ctx.beginPath();
          ctx.roundRect(cx - charW * 0.44, fontSize * 0.22, charW * 0.88, 6, 3);
          ctx.fill();
        } else {
          ctx.fillStyle = t.color;
          ctx.fillText(t.ch, cx, 0);
        }
        cx += charW + gap;
      });
      ctx.restore();

      // Index pill (#1..#8)
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(440, 16, 52, 34, 10);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0b0f19';
      ctx.stroke();

      ctx.fillStyle = '#0b0f19';
      ctx.font = '700 21px Fredoka, sans-serif';
      ctx.fillText(`#${idx + 1}`, 466, 34);
    }

    tex.needsUpdate = true;
  }

  function buildTiles(slots) {
    while (tileGroup.children.length) {
      const child = tileGroup.children[0];
      tileGroup.remove(child);
      child.traverse((obj) => {
        if (obj.material && obj.material !== sharedTileSideMat) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
    }
    tiles = [];

    const list = (Array.isArray(slots) ? slots : []).slice(0, 8);
    const cols = 2;
    const colSpacing = 4.05;
    const rowSpacing = 1.15;

    list.forEach((slot, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - 0.5) * colSpacing;
      const y = 1.0 - row * rowSpacing;

      const surface = createCanvasSurface(512, 140);
      drawAnswerTexture(surface, slot, i);

      const group = new THREE.Group();
      const body = new THREE.Mesh(sharedTileBodyGeo, sharedTileSideMat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const frontMat = createBrightFrontMaterial(surface.tex);
      const front = new THREE.Mesh(sharedTileFrontGeo, frontMat);
      front.position.z = 0.75 / 2 + 0.004;
      group.add(front);

      group.position.set(x, y, 0);
      group.scale.set(0.01, 0.01, 0.01);
      tileGroup.add(group);

      tiles.push({ group, surface, flipVel: 0, delay: i * 0.045, age: 0 });
    });
  }

  // ---------------------------------------------------------------------------
  // 7. 3D Confetti & Round Results Board
  // ---------------------------------------------------------------------------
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

  function drawPopupThemeTile(ctx, themeId, cx, cy, r, rot, alpha, idx) {
    if (themeId === 'sunflower' || themeId === 'twilight') {
      drawLightSunflower(ctx, cx, cy, r, rot, alpha);
      return;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    if (themeId === 'pastel') {
      // 5-petal pastel sakura blossom
      const petals = 5;
      ctx.fillStyle = idx % 2 === 0 ? '#f472b6' : '#f9a8d4';
      for (let i = 0; i < petals; i++) {
        ctx.save();
        ctx.rotate((i / petals) * Math.PI * 2);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.56, r * 0.30, r * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (themeId === 'lilac') {
      // 4-petal lilac floret cluster
      const florets = [
        { ox: 0, oy: -r * 0.34, s: 0.55, c: '#a855f7' },
        { ox: -r * 0.30, oy: r * 0.16, s: 0.50, c: '#c084fc' },
        { ox: r * 0.30, oy: r * 0.16, s: 0.50, c: '#d8b4fe' },
        { ox: 0, oy: r * 0.04, s: 0.42, c: '#e9d5ff' }
      ];
      florets.forEach((fl) => {
        ctx.fillStyle = fl.c;
        for (let i = 0; i < 4; i++) {
          ctx.save();
          ctx.translate(fl.ox, fl.oy);
          ctx.rotate((i / 4) * Math.PI * 2);
          ctx.beginPath();
          ctx.arc(0, -r * 0.20 * fl.s, r * 0.20 * fl.s, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      });
    } else if (themeId === 'bedroom') {
      // Cozy crescent moons & 4-point sparkles
      if (idx % 3 === 0) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.arc(r * 0.24, -r * 0.14, r * 0.46, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = idx % 2 === 0 ? '#a855f7' : '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r * 0.65, 0);
        ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r * 0.65);
        ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r * 0.65, 0);
        ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r * 0.65);
        ctx.fill();
      }
    } else if (themeId === 'arcade') {
      // Geometric neon arcade blocks / diamonds
      const colors = ['#38bdf8', '#fb7185', '#4ade80', '#fbbf24'];
      ctx.fillStyle = colors[idx % colors.length];
      ctx.beginPath();
      ctx.roundRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84, r * 0.18);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawResultsTexture(topicStr, slots, rawWinners) {
    lastResultsArgs = { topicStr, slots, rawWinners };
    const { ctx, tex } = resultsSurface;
    ctx.clearRect(0, 0, 1024, 740);

    // Rich lilac-to-lavender card gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 740);
    bgGrad.addColorStop(0, '#faf5ff');
    bgGrad.addColorStop(0.55, '#f3e8ff');
    bgGrad.addColorStop(1, '#ede9fe');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, 1024, 740, 30);
    ctx.fill();

    // Tiled theme-matched motif inside the round's points popup (bottom corners more visible)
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
      // Bottom-left & bottom-right corners (more visible)
      { x: 64,  y: 676, r: 46, rot: 0.25, a: 0.72 },
      { x: 148, y: 706, r: 28, rot: 0.70, a: 0.56 },
      { x: 960, y: 676, r: 46, rot: 0.48, a: 0.72 },
      { x: 876, y: 706, r: 28, rot: 0.90, a: 0.56 }
    ];
    popupTiles.forEach((f, idx) => drawPopupThemeTile(ctx, activeBgTheme, f.x, f.y, f.r, f.rot, f.a, idx));
    ctx.restore();

    // Outer dark border + inner soft highlight
    ctx.strokeStyle = '#0b0f19';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(5, 5, 1014, 730, 26);
    ctx.stroke();

    // Fancy Purple Gradient Header Banner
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

    // 8 Word Summary Pills (2 cols x 4 rows)
    const list = (Array.isArray(slots) ? slots : []).slice(0, 8);
    list.forEach((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 44 + col * 474;
      const y = 160 + row * 48;
      const solved = s.revealed && !s.missedReveal && getSlotWinners(s).length > 0;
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

    // Aggregate points & avatar per user across round winners
    const totals = new Map();
    const listWinners = Array.isArray(rawWinners) ? rawWinners : [];
    listWinners.forEach((w) => {
      const key = String(w.user || w.nickname || '').trim().toLowerCase();
      if (!key) return;
      const prev = totals.get(key) || {
        name: w.nickname || w.user,
        avatar: w.avatar || w.pic || w.profilePictureUrl || '',
        points: 0,
        words: 0
      };
      if (!prev.avatar && (w.avatar || w.pic || w.profilePictureUrl)) {
        prev.avatar = w.avatar || w.pic || w.profilePictureUrl;
      }
      prev.points += Number(w.points || 4);
      prev.words += 1;
      totals.set(key, prev);
    });
    const ranked = Array.from(totals.values()).sort((a, b) => b.points - a.points);

    if (ranked.length > 0) {
      // Top 3 Fancy Podium Cards
      const top3 = ranked.slice(0, 3);
      const cardW = 296;
      const cardGap = 24;
      const totalPodiumW = top3.length * cardW + (top3.length - 1) * cardGap;
      const podiumStartX = 512 - totalPodiumW / 2;
      const podiumY = 368;
      const cardH = 224;

      const tierStyles = [
        { bgTop: '#fef08a', bgBot: '#fde047', border: '#d97706', badge: '🥇 1ST', pillBg: '#7c3aed' },
        { bgTop: '#f8fafc', bgBot: '#e2e8f0', border: '#64748b', badge: '🥈 2ND', pillBg: '#6d28d9' },
        { bgTop: '#ffedd5', bgBot: '#fed7aa', border: '#c2410c', badge: '🥉 3RD', pillBg: '#6d28d9' }
      ];

      top3.forEach((w, i) => {
        const st = tierStyles[i];
        const cx = podiumStartX + i * (cardW + cardGap);
        const midX = cx + cardW / 2;

        // Card drop shadow
        ctx.fillStyle = 'rgba(11, 15, 25, 0.16)';
        ctx.beginPath();
        ctx.roundRect(cx + 4, podiumY + 6, cardW, cardH, 20);
        ctx.fill();

        // Card gradient body
        const cGrad = ctx.createLinearGradient(cx, podiumY, cx, podiumY + cardH);
        cGrad.addColorStop(0, st.bgTop);
        cGrad.addColorStop(1, st.bgBot);
        ctx.fillStyle = cGrad;
        ctx.beginPath();
        ctx.roundRect(cx, podiumY, cardW, cardH, 20);
        ctx.fill();
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = '#0b0f19';
        ctx.stroke();

        // Rank badge
        ctx.fillStyle = '#0b0f19';
        ctx.font = '700 22px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.badge, midX, podiumY + 26);

        // Circular Avatar
        const avR = 36;
        const avY = podiumY + 86;
        const img = getAvatarImage(w.avatar, () => {
          if (lastResultsArgs) {
            drawResultsTexture(lastResultsArgs.topicStr, lastResultsArgs.slots, lastResultsArgs.rawWinners);
          }
        });

        ctx.save();
        ctx.beginPath();
        ctx.arc(midX, avY, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        if (img) {
          ctx.drawImage(img, midX - avR, avY - avR, avR * 2, avR * 2);
        } else {
          ctx.fillStyle = AVATAR_FALLBACK_COLORS[i % AVATAR_FALLBACK_COLORS.length];
          ctx.fillRect(midX - avR, avY - avR, avR * 2, avR * 2);
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 32px Fredoka, sans-serif';
          ctx.fillText(String(w.name || 'V').replace(/^@/, '').charAt(0).toUpperCase(), midX, avY + 2);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(midX, avY, avR, 0, Math.PI * 2);
        ctx.lineWidth = 4;
        ctx.strokeStyle = st.border;
        ctx.stroke();

        // Username
        ctx.fillStyle = '#0b0f19';
        ctx.font = '700 22px Fredoka, sans-serif';
        ctx.fillText(`@${w.name}`, midX, podiumY + 146, cardW - 24);

        // Points Pill
        ctx.fillStyle = st.pillBg;
        ctx.beginPath();
        ctx.roundRect(midX - 88, podiumY + 168, 176, 38, 19);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0b0f19';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 21px Fredoka, sans-serif';
        ctx.fillText(`+${w.points} PTS 💜`, midX, podiumY + 188);
      });

      // Also Scored compact strip for 4th+ place
      if (ranked.length > 3) {
        const also = ranked.slice(3, 7).map((w) => `@${w.name} (+${w.points})`).join('  •  ');
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.roundRect(44, 606, 936, 42, 14);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#c4b5fd';
        ctx.stroke();
        ctx.fillStyle = '#4c1d95';
        ctx.font = '700 20px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`✨ ALSO SCORED:  ${also}`, 512, 628, 900);
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(112, 410, 800, 130, 22);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0b0f19';
      ctx.stroke();
      ctx.fillStyle = '#4c1d95';
      ctx.font = '700 32px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⏰ No solvers this round — get ready!', 512, 476);
    }

    // Fancy Footer Pill
    ctx.fillStyle = '#7c3aed';
    ctx.beginPath();
    ctx.roundRect(232, 666, 560, 46, 23);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#0b0f19';
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 24px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT PUZZLE STARTING SOON... 🌻', 512, 690);
    tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // 8. State Sync with Ally's Stream Hub
  // ---------------------------------------------------------------------------
  let lastPuzzleKey = '';
  let lastTopicSig = '';
  let lastRoundSig = '';
  let lastTimerSig = '';
  let lastSlotSignatures = {};
  let latestSlots = [];
  let latestState = null;
  let lastRenderedRound = -1;
  let lastTickSec = -1;
  const previouslyRevealedSlots = new Set();

  let mascotState = 'idle'; // 'idle' | 'excited' | 'panic' | 'victory' | 'timeout'
  let excitedUntil = 0;
  let isTimeoutState = false;
  let roundCelebrated = false;

  function updateHeaderBoards(state) {
    const slots = latestSlots;
    const total = state?.totalWords ?? slots.length ?? 6;
    const found = state?.foundCount ?? slots.filter((s) => s.revealed && !s.missedReveal && getSlotWinners(s).length > 0).length;
    const roundNum = state?.round || 1;
    const category = (state?.category || 'WORD LINK').toUpperCase();
    const topic = (state?.topic || 'PIZZA').toUpperCase();
    const emoji = state?.emoji || '🍕';
    const timeLeft = state?.time ?? state?.timerRemaining ?? 30;
    const isUrgent = !!(state?.isTimerActive && timeLeft <= 8 && timeLeft > 0);

    const roundText = `ROUND ${roundNum} • ${category}`;
    if (roundText !== lastRoundSig) {
      lastRoundSig = roundText;
      drawRoundedBoardTexture(roundSurface, '#4ade80', '#0b0f19', 22, [
        { text: roundText, color: '#0b0f19', font: '700 28px Fredoka, sans-serif', y: 66 }
      ]);
    }

    const timerText = showResultsBoard ? '🏆 RESULTS' : `⏱️ ${timeLeft}s`;
    const timerBg = isUrgent ? '#fb7185' : '#fbbf24';
    const timerSig = `${timerText}|${timerBg}`;
    if (timerSig !== lastTimerSig) {
      lastTimerSig = timerSig;
      drawRoundedBoardTexture(timerSurface, timerBg, '#0b0f19', 22, [
        { text: timerText, color: isUrgent ? '#ffffff' : '#0b0f19', font: '700 44px Fredoka, sans-serif', y: 66 }
      ]);
    }

    const clueSub = `THINK & LINK • ${found} / ${total} LINKED`;
    const topicText = `${emoji}  ${topic}  ${emoji}`;
    const topicSig = `${clueSub}|${topicText}`;
    if (topicSig !== lastTopicSig) {
      lastTopicSig = topicSig;
      drawRoundedBoardTexture(topicSurface, '#e9d5ff', '#0b0f19', 26, [
        { text: clueSub, color: '#6d28d9', font: '700 32px Fredoka, sans-serif', y: 50 },
        { text: topicText, color: '#0b0f19', font: '700 64px Fredoka, sans-serif', y: 142 }
      ]);
    }
  }

  function handleState(state) {
    if (!state) return;
    if (state.audioSettings) {
      updateAudioSettings(state.audioSettings);
    }
    if (!URL_BG_OVERRIDE && state.overlayBg && state.overlayBg !== activeBgTheme) {
      applyBackgroundTheme(state.overlayBg);
    }
    const gameId = state.gameId || state.activeGameId;
    if (gameId && gameId !== 'think-and-link') return;

    latestState = state;
    const slots = ((isAdmin && Array.isArray(state.secretSlots)) ? state.secretSlots : state.slots) || [];
    latestSlots = slots.slice(0, 8);

    const puzzleKey = `${state.puzzleId || state.topic || ''}|${state.round || 1}|${latestSlots.length}`;
    if (puzzleKey !== lastPuzzleKey) {
      lastPuzzleKey = puzzleKey;
      previouslyRevealedSlots.clear();
      lastSlotSignatures = {};
      roundCelebrated = false;
      isTimeoutState = false;
      lastTickSec = -1;
      buildTiles(latestSlots);
    }

    if (state.round && state.round !== lastRenderedRound) {
      lastRenderedRound = state.round;
      showResultsBoard = false;
    }

    let anyNewReveal = false;
    latestSlots.forEach((slot, idx) => {
      const winners = getSlotWinners(slot);
      const isMissed = !!(slot.revealed && (slot.missedReveal || winners.length === 0));
      const winnersSig = winners.map((w) => `${w.user || w.nickname || ''}:${w.avatar || w.pic || ''}`).join(',');
      const sig = `${slot.revealed ? 1 : 0}|${isMissed ? 1 : 0}|${slot.hint || ''}|${winnersSig}|${isAdmin ? 1 : 0}`;

      if (lastSlotSignatures[idx] !== sig) {
        lastSlotSignatures[idx] = sig;
        if (tiles[idx]) {
          drawAnswerTexture(tiles[idx].surface, slot, idx);
          if (slot.revealed && !isMissed && !previouslyRevealedSlots.has(idx)) {
            previouslyRevealedSlots.add(idx);
            tiles[idx].flipVel = 0.36;
            anyNewReveal = true;
          } else if (slot.revealed && isMissed && !previouslyRevealedSlots.has(idx)) {
            previouslyRevealedSlots.add(idx);
            tiles[idx].flipVel = 0.22;
          }
        }
      }
    });

    const timeLeft = state.time ?? state.timerRemaining ?? 30;
    const isUrgent = !!(state.isTimerActive && timeLeft <= 8 && timeLeft > 0);
    if (state.isTimerActive && timeLeft <= 5 && timeLeft > 0 && timeLeft !== lastTickSec) {
      lastTickSec = timeLeft;
      playSound('tick');
    }

    if (anyNewReveal) {
      excitedUntil = performance.now() + 1500;
    }

    if (state.allFound && !roundCelebrated) {
      roundCelebrated = true;
      spawnConfetti();
    }

    if (state.allFound) {
      mascotState = 'victory';
    } else if (isTimeoutState) {
      mascotState = 'timeout';
    } else if (isUrgent) {
      mascotState = 'panic';
    } else if (performance.now() < excitedUntil) {
      mascotState = 'excited';
    } else {
      mascotState = 'idle';
    }

    updateHeaderBoards(state);
  }

  // Socket Listeners
  socket.on('gameState', handleState);
  socket.on('state', handleState);
  socket.on('syncState', handleState);
  socket.on('audioSettings', updateAudioSettings);
  socket.on('overlayBgChanged', ({ bg3d }) => {
    if (!URL_BG_OVERRIDE && bg3d) {
      applyBackgroundTheme(bg3d);
    }
  });

  socket.on('roundStarted', (state) => {
    showResultsBoard = false;
    isTimeoutState = false;
    if (state) handleState(state);
  });

  socket.on('winnerFound', (data) => {
    if (data && data.gameId === 'think-and-link') {
      playSound('correct');
      excitedUntil = performance.now() + 1500;
      if (data.allFound || data.roundComplete) {
        setTimeout(() => playSound('all_found'), 380);
        if (!roundCelebrated) {
          roundCelebrated = true;
          spawnConfetti();
        }
      }
    }
  });

  socket.on('guessResult', (data) => {
    if (data && data.isCorrect) {
      playSound('correct');
      excitedUntil = performance.now() + 1500;
      if (data.allFound || data.roundComplete) {
        setTimeout(() => playSound('all_found'), 380);
        if (!roundCelebrated) {
          roundCelebrated = true;
          spawnConfetti();
        }
      }
    }
  });

  socket.on('timeExpired', () => {
    isTimeoutState = true;
    mascotState = 'timeout';
    playSound('buzzer');
  });

  socket.on('showLeaderboardPopup', (payload) => {
    const topicStr = latestState ? `${latestState.emoji || '🍕'} ${latestState.topic || ''}`.trim() : '';
    const winners = payload?.roundWinners || latestState?.roundWinners || [];
    drawResultsTexture(topicStr, latestSlots, winners);
    showResultsBoard = true;
    resultsPlaque.group.visible = true;
    if (latestState) updateHeaderBoards(latestState);
  });

  socket.emit('getPublicState');

  // ---------------------------------------------------------------------------
  // 9. Animation Loop & Clean Teardown
  // ---------------------------------------------------------------------------
  function onResize() {
    fitCamera();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  const VEC_ONE = new THREE.Vector3(1, 1, 1);
  const VEC_TINY = new THREE.Vector3(0.01, 0.01, 0.01);
  const VEC_CROWN_TARGET = new THREE.Vector3();
  let animFrameId = null;

  function animate() {
    animFrameId = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const dt60 = dt * 60;
    const elapsed = clock.getElapsedTime();

    camera.position.x = Math.sin(elapsed * 0.5) * 0.35;
    camera.lookAt(0, BOARD_CENTER_Y, 0);

    // Swaying 3D sunflowers
    if (sunflowerGroup.visible) {
      for (let i = 0; i < sunflowers.length; i++) {
        const sf = sunflowers[i];
        sf.group.rotation.z = sf.baseRotZ + Math.sin(elapsed * sf.speed + sf.phase) * 0.055;
      }
    }

    // Swaying 3D lilac / pastel stalks
    if (lilacGroup.visible) {
      for (let i = 0; i < lilacStalks.length; i++) {
        const st = lilacStalks[i];
        st.group.rotation.z = st.baseRotZ + Math.sin(elapsed * st.speed + st.phase) * 0.05;
      }
    }

    // Floating Neon Arcade cubes
    if (arcadeGroup.visible) {
      for (let i = 0; i < arcadeCubes.length; i++) {
        const c = arcadeCubes[i];
        c.mesh.rotation.x += dt * 0.4 * c.speed;
        c.mesh.rotation.y += dt * 0.5 * c.speed;
        c.mesh.position.y += Math.sin(elapsed * c.speed + c.offset) * 0.004 * dt60;
      }
    }

    // Cozy bedroom fairy-light gentle twinkle
    if (bedroomGroup.visible) {
      fairyMatWarm.emissiveIntensity = 0.78 + Math.sin(elapsed * 2.2) * 0.22;
      fairyMatPurple.emissiveIntensity = 0.78 + Math.cos(elapsed * 2.0) * 0.22;
    }

    // Drifting petals / dust motes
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

    // Bao Mascot 5 reactive states
    if (mascotState === 'excited' && performance.now() >= excitedUntil) {
      mascotState = 'idle';
    }

    sweatDrop.visible = mascotState === 'panic';
    if (mascotState === 'panic') {
      baoMat.color.setHex(0xffe4e6);
      baoMat.emissive.setHex(0xfb7185);
      baoMat.emissiveIntensity = 0.25 + Math.sin(elapsed * 14) * 0.12;
      mascotGroup.position.x = MASCOT_BASE_X + Math.sin(elapsed * 28) * 0.05;
      mascotGroup.position.y = MASCOT_BASE_Y + Math.sin(elapsed * 7) * 0.10;
      mascotGroup.rotation.z = Math.sin(elapsed * 18) * 0.10;
      mascotGroup.rotation.y = 0;
      armL.rotation.z = 0.7 + Math.sin(elapsed * 20) * 0.25;
      armR.rotation.z = -0.7 - Math.sin(elapsed * 20) * 0.25;
      sweatDrop.position.y = 0.42 - ((elapsed * 0.85) % 0.36);
    } else if (mascotState === 'victory') {
      baoMat.color.setHex(0xfffbeb);
      baoMat.emissive.setHex(0xfde047);
      baoMat.emissiveIntensity = 0.25;
      mascotGroup.position.x = MASCOT_BASE_X;
      mascotGroup.position.y = MASCOT_BASE_Y + Math.abs(Math.sin(elapsed * 7)) * 0.34;
      mascotGroup.rotation.y = elapsed * 2.4;
      mascotGroup.rotation.z = 0;
      armL.rotation.z = 0.85;
      armR.rotation.z = -0.85;
    } else if (mascotState === 'timeout') {
      baoMat.color.setHex(0xe2e8f0);
      baoMat.emissive.setHex(0x94a3b8);
      baoMat.emissiveIntensity = 0.06;
      mascotGroup.position.x = MASCOT_BASE_X;
      mascotGroup.position.y = MASCOT_BASE_Y - 0.12;
      mascotGroup.rotation.y = 0;
      mascotGroup.rotation.z = Math.sin(elapsed * 3) * 0.18;
      armL.rotation.z = -0.15;
      armR.rotation.z = 0.15;
    } else if (mascotState === 'excited') {
      baoMat.color.setHex(0xfffaf0);
      baoMat.emissive.setHex(0xfbbf24);
      baoMat.emissiveIntensity = 0.28;
      mascotGroup.position.x = MASCOT_BASE_X;
      mascotGroup.position.y = MASCOT_BASE_Y + Math.abs(Math.sin(elapsed * 11)) * 0.28;
      mascotGroup.rotation.y = Math.sin(elapsed * 6) * 0.35;
      mascotGroup.rotation.z = 0;
      armL.rotation.z = 0.55 + Math.sin(elapsed * 16) * 0.35;
      armR.rotation.z = -0.55 - Math.sin(elapsed * 16) * 0.35;
    } else {
      baoMat.color.setHex(0xfffaf0);
      baoMat.emissive.setHex(0xfef3c7);
      baoMat.emissiveIntensity = 0.14;
      mascotGroup.position.x = MASCOT_BASE_X;
      mascotGroup.position.y = MASCOT_BASE_Y + Math.sin(elapsed * 2.8) * 0.10;
      mascotGroup.rotation.y = Math.sin(elapsed * 1.3) * 0.22;
      mascotGroup.rotation.z = Math.sin(elapsed * 1.8) * 0.04;
      armL.rotation.z = 0.35 + Math.sin(elapsed * 3.0) * 0.12;
      armR.rotation.z = -0.35 - Math.sin(elapsed * 3.0) * 0.12;
    }

    // Periodic cute blink
    const blinkCycle = elapsed % 3.8;
    const eyeScaleY = (blinkCycle > 3.62 && blinkCycle < 3.74) ? 0.15 : 1.0;
    eyeL.scale.y = eyeScaleY;
    eyeR.scale.y = eyeScaleY;
    shineL.visible = eyeScaleY > 0.5;
    shineR.visible = eyeScaleY > 0.5;

    // Victory crown pop
    const targetCrown = mascotState === 'victory' ? 1 : 0.01;
    if (Math.abs(crownGroup.scale.x - targetCrown) > 0.002) {
      VEC_CROWN_TARGET.setScalar(targetCrown);
      crownGroup.scale.lerp(VEC_CROWN_TARGET, 0.18);
    }

    // Word tiles pop-in & flip
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      t.age += dt;
      if (t.age > t.delay && Math.abs(t.group.scale.x - 1) > 0.002) {
        t.group.scale.lerp(VEC_ONE, 0.16);
      } else if (t.age > t.delay && t.group.scale.x !== 1) {
        t.group.scale.copy(VEC_ONE);
      }
      if (t.flipVel > 0.005) {
        t.group.rotation.x += t.flipVel * dt60;
        t.flipVel *= Math.pow(0.88, dt60);
      } else if (Math.abs(t.group.rotation.x) > 0.001) {
        t.group.rotation.x = THREE.MathUtils.lerp(t.group.rotation.x, 0, 0.15);
      } else if (t.group.rotation.x !== 0) {
        t.group.rotation.x = 0;
      }
    }

    // 3D Round Results Board pop-in / out
    if (showResultsBoard) {
      resultsPlaque.group.visible = true;
      if (Math.abs(resultsPlaque.group.scale.x - 1) > 0.002) {
        resultsPlaque.group.scale.lerp(VEC_ONE, 0.16);
      } else if (resultsPlaque.group.scale.x !== 1) {
        resultsPlaque.group.scale.copy(VEC_ONE);
      }
      resultsPlaque.group.rotation.y = Math.sin(elapsed * 1.1) * 0.04;
    } else if (resultsPlaque.group.visible) {
      resultsPlaque.group.scale.lerp(VEC_TINY, 0.22);
      if (resultsPlaque.group.scale.x < 0.03) {
        resultsPlaque.group.visible = false;
      }
    }

    // 3D Confetti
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

    renderer.render(scene, camera);
  }

  // Initial placeholder slots (matches overlay.html before first live Think & Link state arrives)
  const INITIAL_SLOTS = [
    { hint: 'C _ _ _ _ _', revealed: false, winners: [] },
    { hint: 'P _ _ _ _ _ _ _ _', revealed: false, winners: [] },
    { hint: 'C _ _ _ _', revealed: false, winners: [] },
    { hint: 'T _ _ _ _ _ _', revealed: false, winners: [] },
    { hint: 'O _ _ _', revealed: false, winners: [] },
    { hint: 'S _ _ _ _', revealed: false, winners: [] },
    { hint: 'D _ _ _ _', revealed: false, winners: [] },
    { hint: 'S _ _ _ _', revealed: false, winners: [] }
  ];
  latestSlots = INITIAL_SLOTS;
  buildTiles(INITIAL_SLOTS);
  updateHeaderBoards({ round: 1, category: 'FOOD & DRINK', topic: 'PIZZA', emoji: '🍕', time: 30, foundCount: 0, totalWords: 8 });
  animate();

  window.addEventListener('beforeunload', () => {
    if (animFrameId !== null) cancelAnimationFrame(animFrameId);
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
    renderer.dispose();
    if (audioCtx) {
      try { audioCtx.close(); } catch (e) {}
    }
  });
})();
