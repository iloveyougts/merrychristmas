// particleTree.js v5 —— 茂密翠绿分层圣诞树 + 树底海量礼盒堆 + 彩色挂件 + 螺旋发光彩带
window.createParticleTree = function createParticleTree(THREE, opts = {}) {
  const H = opts.height ?? 11.8;
  const R = opts.radius ?? 4.5;
  const Y0 = 0.75;
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const q = mobile ? 0.52 : 1;

  const COUNT_FOLIAGE = Math.floor(38000 * q);
  const COUNT_SPARKLE = Math.floor(2600 * q);
  const COUNT_BULBS = Math.floor(900 * q);
  const COUNT_RIBBON = Math.floor(420 * q);
  const COUNT_BALLS = Math.floor(180 * q);
  const COUNT_MINI_STARS = Math.floor(44 * q);
  const COUNT_GIFTS = mobile ? 44 : 78;

  const group = new THREE.Group();
  group.position.y = opts.groundY ?? 0;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(20261225);

  function glowTexture(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([p, col]) => gr.addColorStop(p, col));
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // ---------- 10 层饱满翠绿松枝造型 ----------
  const LAYERS = 10;
  const layers = [];
  let wsum = 0;
  for (let i = 0; i < LAYERS; i++) {
    const f = i / LAYERS;
    const L = {
      i,
      yb: Y0 + (H - Y0) * 0.9 * f,
      lh: (H - Y0) * (0.9 / LAYERS) * 2.05,
      rb: R * (1 - 0.88 * f),
    };
    L.w = L.rb * L.rb + 0.25;
    wsum += L.w;
    layers.push(L);
  }
  function pickLayer() {
    let r = rng() * wsum;
    for (const L of layers) { r -= L.w; if (r <= 0) return L; }
    return layers[0];
  }
  function sampleFoliage(allowInner = true) {
    const L = pickLayer();
    const s = 1 - Math.sqrt(rng());
    const th = rng() * Math.PI * 2;
    const scallop = 1 + 0.21 * Math.sin(th * (10 + L.i * 1.2) + L.i * 2.1) + 0.09 * Math.sin(th * 23 + L.i);
    let r = L.rb * (1 - s) * scallop;
    let y = L.yb + L.lh * Math.pow(s, 0.88) - 0.16 * L.rb * Math.pow(1 - s, 3);
    const thick = (rng() - 0.5) * 0.34 * (0.4 + (1 - s));
    r += thick * 0.85;
    y += thick * 0.48;
    if (allowInner && rng() < 0.22) {
      r *= Math.sqrt(rng());
      y -= rng() * L.lh * 0.45;
    }
    r = Math.max(r, 0.03);
    return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, s, r, th };
  }
  const envR = (y) => Math.max(0.18, R * (1 - 0.96 * (y - Y0) / (H - Y0)));

  // ---------- 1. 翠绿松针树叶（NormalBlending 保证饱满翠绿不发白） ----------
  const fPos = new Float32Array(COUNT_FOLIAGE * 3);
  const fScat = new Float32Array(COUNT_FOLIAGE * 3);
  const fCol = new Float32Array(COUNT_FOLIAGE * 3);
  const fSize = new Float32Array(COUNT_FOLIAGE);
  const fPhase = new Float32Array(COUNT_FOLIAGE);

  const cDeep = new THREE.Color('#094a24');
  const cMid = new THREE.Color('#137a3d');
  const cBright = new THREE.Color('#22a858');
  const cFrost = new THREE.Color('#dff4ff');
  const tmpC = new THREE.Color();

  for (let i = 0; i < COUNT_FOLIAGE; i++) {
    const p = sampleFoliage(true);
    fPos[i * 3] = p.x;
    fPos[i * 3 + 1] = p.y;
    fPos[i * 3 + 2] = p.z;

    const sr = 7 + rng() * 14;
    const sth = rng() * Math.PI * 2;
    const sph = Math.acos(2 * rng() - 1);
    fScat[i * 3] = sr * Math.sin(sph) * Math.cos(sth);
    fScat[i * 3 + 1] = 6.0 + sr * Math.cos(sph) * 0.6;
    fScat[i * 3 + 2] = sr * Math.sin(sph) * Math.sin(sth);

    // 外层枝梢点缀轻霜，内层深翠绿
    const edgeFactor = 1 - p.s;
    if (edgeFactor > 0.72 && rng() < 0.24) {
      tmpC.copy(cBright).lerp(cFrost, 0.55 + rng() * 0.45);
    } else if (edgeFactor > 0.45) {
      tmpC.copy(cMid).lerp(cBright, rng() * 0.85);
    } else {
      tmpC.copy(cDeep).lerp(cMid, rng() * 0.75);
    }
    fCol[i * 3] = tmpC.r;
    fCol[i * 3 + 1] = tmpC.g;
    fCol[i * 3 + 2] = tmpC.b;

    fSize[i] = 0.09 + rng() * 0.09;
    fPhase[i] = rng() * Math.PI * 2;
  }

  const U = { uTime: { value: 0 }, uScatter: { value: 0 }, uScale: { value: 650 } };

  const foliageGeo = new THREE.BufferGeometry();
  foliageGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  foliageGeo.setAttribute('aScatter', new THREE.BufferAttribute(fScat, 3));
  foliageGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
  foliageGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));
  foliageGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));

  const foliageMat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    vertexShader: `
      attribute vec3 aScatter;
      attribute vec3 color;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uScatter;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        float s = smoothstep(0.0, 1.0, uScatter);
        vec3 pos = mix(position, aScatter, s);
        pos.y += sin(uTime * 0.9 + aPhase) * (0.02 + 0.14 * s);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vColor = color * (0.9 + 0.1 * sin(uTime * 1.5 + aPhase));
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 2.0, 7.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = smoothstep(1.0, 0.25, d);
        gl_FragColor = vec4(vColor, a * 0.95);
      }
    `,
  });
  const foliagePts = new THREE.Points(foliageGeo, foliageMat);
  foliagePts.frustumCulled = false;
  group.add(foliagePts);

  // ---------- 2. 树身璀璨星光与彩色灯珠（Additive 闪烁亮点） ----------
  const TOTAL_GLOW = COUNT_SPARKLE + COUNT_BULBS;
  const gPos = new Float32Array(TOTAL_GLOW * 3);
  const gScat = new Float32Array(TOTAL_GLOW * 3);
  const gCol = new Float32Array(TOTAL_GLOW * 3);
  const gSize = new Float32Array(TOTAL_GLOW);
  const gPhase = new Float32Array(TOTAL_GLOW);

  const bulbPalette = ['#ffe49e', '#ffffff', '#ff4d6d', '#38bdf8', '#fbbf24', '#f472b6'].map((h) => new THREE.Color(h));

  for (let i = 0; i < TOTAL_GLOW; i++) {
    const isBulb = i >= COUNT_SPARKLE;
    const p = sampleFoliage(false);
    const push = isBulb ? 1.04 : 0.98;
    gPos[i * 3] = p.x * push;
    gPos[i * 3 + 1] = p.y;
    gPos[i * 3 + 2] = p.z * push;

    const sr = 8 + rng() * 14;
    const sth = rng() * Math.PI * 2;
    const sph = Math.acos(2 * rng() - 1);
    gScat[i * 3] = sr * Math.sin(sph) * Math.cos(sth);
    gScat[i * 3 + 1] = 6.0 + sr * Math.cos(sph) * 0.6;
    gScat[i * 3 + 2] = sr * Math.sin(sph) * Math.sin(sth);

    const c = isBulb ? bulbPalette[(rng() * bulbPalette.length) | 0] : (rng() < 0.7 ? bulbPalette[0] : bulbPalette[1]);
    gCol[i * 3] = c.r;
    gCol[i * 3 + 1] = c.g;
    gCol[i * 3 + 2] = c.b;

    gSize[i] = isBulb ? (0.14 + rng() * 0.12) : (0.06 + rng() * 0.08);
    gPhase[i] = rng() * Math.PI * 2;
  }

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  glowGeo.setAttribute('aScatter', new THREE.BufferAttribute(gScat, 3));
  glowGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
  glowGeo.setAttribute('aSize', new THREE.BufferAttribute(gSize, 1));
  glowGeo.setAttribute('aPhase', new THREE.BufferAttribute(gPhase, 1));

  const glowMat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aScatter;
      attribute vec3 color;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uScatter;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float s = smoothstep(0.0, 1.0, uScatter);
        vec3 pos = mix(position, aScatter, s);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float tw = 0.45 + 0.55 * sin(uTime * 2.8 + aPhase * 3.0);
        vColor = color * (0.95 + 0.4 * tw);
        vAlpha = 0.55 + 0.45 * tw;
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 2.0, 11.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 2.4);
        gl_FragColor = vec4(vColor, glow * vAlpha);
      }
    `,
  });
  const glowPts = new THREE.Points(glowGeo, glowMat);
  glowPts.frustumCulled = false;
  group.add(glowPts);

  // ---------- 3. 7 圈螺旋发光白金丝带灯串（围绕树身） ----------
  const ribGeo = new THREE.SphereGeometry(1, 8, 8);
  const ribMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const ribbonMesh = new THREE.InstancedMesh(ribGeo, ribMat, COUNT_RIBBON);
  const ribTree = [];
  const ribScat = [];
  const ribPhase = new Float32Array(COUNT_RIBBON);
  const ribCols = [];
  const ribWarm = new THREE.Color('#fff4d2');
  const ribGold = new THREE.Color('#ffd98a');
  const turns = 7.2;

  for (let i = 0; i < COUNT_RIBBON; i++) {
    const t = i / COUNT_RIBBON;
    const y = Y0 + 0.2 + t * (H - Y0) * 0.94;
    const rad = envR(y) * 1.07 + 0.08 * Math.sin(t * turns * Math.PI * 2 * 2);
    const th = t * turns * Math.PI * 2;
    ribTree.push(new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad));
    ribScat.push(new THREE.Vector3((rng() - 0.5) * 24, 6.0 + (rng() - 0.5) * 16, (rng() - 0.5) * 20));
    ribPhase[i] = rng() * Math.PI * 2;
    const col = rng() < 0.65 ? ribWarm.clone() : ribGold.clone();
    ribCols.push(col);
    ribbonMesh.setColorAt(i, col);
  }
  if (ribbonMesh.instanceColor) ribbonMesh.instanceColor.needsUpdate = true;
  group.add(ribbonMesh);

  // ---------- 4. 树上彩色金属挂件球（红/金/蓝/粉/银） ----------
  const ballGeo = new THREE.SphereGeometry(1, 14, 14);
  const ballMat = new THREE.MeshStandardMaterial({
    metalness: 0.88,
    roughness: 0.14,
    envMapIntensity: 2.0,
  });
  const ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, COUNT_BALLS);
  const ballItems = [];
  const ballColors = ['#e11d48', '#fbbf24', '#38bdf8', '#f472b6', '#e2e8f0', '#34d399'].map((h) => new THREE.Color(h));

  for (let i = 0; i < COUNT_BALLS; i++) {
    const y = Y0 + 0.4 + Math.pow(rng(), 0.78) * (H - Y0 - 0.8);
    const rad = envR(y) * (0.94 + rng() * 0.14);
    const th = rng() * Math.PI * 2;
    const treePos = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
    const scatPos = new THREE.Vector3((rng() - 0.5) * 24, 6.0 + (rng() - 0.5) * 16, (rng() - 0.5) * 20);
    const curPos = treePos.clone();
    const baseScale = 0.14 + rng() * 0.14;
    ballItems.push({ treePos, scatPos, curPos, baseScale });
    ballMesh.setColorAt(i, ballColors[(rng() * ballColors.length) | 0]);
  }
  if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
  group.add(ballMesh);

  // ---------- 5. 树上立体小星星挂件 ----------
  function starShape(outer, inner) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? outer : inner;
      const x = Math.cos(a) * r;
      const y = -Math.sin(a) * r;
      i === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
    }
    s.closePath();
    return s;
  }
  const miniStarGeo = new THREE.ExtrudeGeometry(starShape(0.26, 0.11), { depth: 0.06, bevelEnabled: false });
  miniStarGeo.center();
  const miniStarMat = new THREE.MeshStandardMaterial({
    color: '#ffe07d',
    emissive: new THREE.Color('#ffbe3b'),
    emissiveIntensity: 0.85,
    metalness: 0.85,
    roughness: 0.18,
  });
  const miniStarMesh = new THREE.InstancedMesh(miniStarGeo, miniStarMat, COUNT_MINI_STARS);
  const miniStarItems = [];
  for (let i = 0; i < COUNT_MINI_STARS; i++) {
    const y = Y0 + 0.8 + rng() * (H - Y0 - 1.2);
    const rad = envR(y) * 1.04;
    const th = rng() * Math.PI * 2;
    const treePos = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
    const scatPos = new THREE.Vector3((rng() - 0.5) * 24, 6.0 + (rng() - 0.5) * 16, (rng() - 0.5) * 20);
    const curPos = treePos.clone();
    miniStarItems.push({ treePos, scatPos, curPos, rotY: th, scale: 0.75 + rng() * 0.55 });
  }
  group.add(miniStarMesh);

  // ---------- 6. 树底海量带丝带礼盒堆（红/青绿/蓝/金/白，2-3 圈堆叠） ----------
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25, envMapIntensity: 1.2 });
  const ribStrapMat = new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.65, envMapIntensity: 1.5 });
  const giftBodyMesh = new THREE.InstancedMesh(boxGeo, boxMat, COUNT_GIFTS);
  const giftRibAMesh = new THREE.InstancedMesh(boxGeo, ribStrapMat, COUNT_GIFTS);
  const giftRibBMesh = new THREE.InstancedMesh(boxGeo, ribStrapMat, COUNT_GIFTS);

  const giftPalette = ['#d62839', '#159872', '#1d7a46', '#2563eb', '#eab308', '#f1f5f9', '#e11d48'].map((h) => new THREE.Color(h));
  const strapPalette = ['#fde047', '#ffffff', '#ef4444', '#fbbf24'].map((h) => new THREE.Color(h));
  const giftItems = [];

  for (let i = 0; i < COUNT_GIFTS; i++) {
    const ring = i % 3;
    const a = (i / COUNT_GIFTS) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const dist = ring === 0 ? (1.8 + rng() * 1.4) : ring === 1 ? (3.1 + rng() * 1.3) : (4.2 + rng() * 1.2);
    const sx = 0.42 + rng() * 0.48;
    const sy = 0.36 + rng() * 0.48;
    const sz = 0.42 + rng() * 0.48;
    const stackY = (ring === 0 && rng() < 0.25) ? sy * 0.5 + 0.35 : sy * 0.5;
    const treePos = new THREE.Vector3(Math.cos(a) * dist, stackY, Math.sin(a) * dist);
    const scatPos = new THREE.Vector3((rng() - 0.5) * 26, 4.0 + (rng() - 0.5) * 14, (rng() - 0.5) * 22);
    const curPos = treePos.clone();
    const rotY = rng() * Math.PI * 2;
    giftItems.push({ treePos, scatPos, curPos, sx, sy, sz, rotY });

    const gCol = giftPalette[(rng() * giftPalette.length) | 0];
    giftBodyMesh.setColorAt(i, gCol);
    const sCol = strapPalette[(rng() * strapPalette.length) | 0];
    giftRibAMesh.setColorAt(i, sCol);
    giftRibBMesh.setColorAt(i, sCol);
  }
  giftBodyMesh.instanceColor.needsUpdate = true;
  giftRibAMesh.instanceColor.needsUpdate = true;
  giftRibBMesh.instanceColor.needsUpdate = true;
  group.add(giftBodyMesh, giftRibAMesh, giftRibBMesh);

  // ---------- 7. 树干 + 树顶璀璨五角星 ----------
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.68, 1.8, 12),
    new THREE.MeshStandardMaterial({ color: '#4a2f1d', roughness: 0.85, metalness: 0.05 })
  );
  trunk.position.y = 0.9;
  group.add(trunk);

  const starGeo = new THREE.ExtrudeGeometry(starShape(0.78, 0.34), {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  starGeo.center();
  const star = new THREE.Mesh(
    starGeo,
    new THREE.MeshStandardMaterial({
      color: '#fff3b0',
      emissive: new THREE.Color('#ffd25a'),
      emissiveIntensity: 1.75,
      metalness: 0.85,
      roughness: 0.15,
      toneMapped: false,
    })
  );
  star.position.y = H + 0.52;
  group.add(star);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([[0, 'rgba(255,248,210,0.95)'], [0.35, 'rgba(255,220,120,0.45)'], [1, 'rgba(255,200,70,0)']]),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.position.copy(star.position);
  halo.scale.set(3.2, 3.2, 1);
  group.add(halo);

  // ---------- 7.5 散开时飞出的可爱 Hello Kitty 与萌系玩具 ----------
  function makeToyTex(drawFn) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    // 柔和外圈光晕
    const bg = g.createRadialGradient(128, 128, 35, 128, 128, 124);
    bg.addColorStop(0, 'rgba(255,240,248,0.35)');
    bg.addColorStop(1, 'rgba(255,240,248,0)');
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 256);
    drawFn(g);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawHelloKitty(g, bowColor) {
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = '#3b2b2b';
    g.lineWidth = 6;
    // 左耳 & 右耳
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(62, 102); g.quadraticCurveTo(54, 48, 86, 62); g.lineTo(106, 82);
    g.closePath(); g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(194, 102); g.quadraticCurveTo(202, 48, 170, 62); g.lineTo(150, 82);
    g.closePath(); g.fill(); g.stroke();
    // 圆润猫脸
    g.beginPath();
    g.ellipse(128, 134, 72, 56, 0, 0, Math.PI * 2);
    g.fill(); g.stroke();
    // 蝴蝶结（右上方/左耳旁）
    g.fillStyle = bowColor;
    g.beginPath(); g.ellipse(166, 74, 22, 16, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(194, 96, 18, 14, 0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(178, 84, 10, 0, Math.PI * 2); g.fill(); g.stroke();
    // 腮红
    g.fillStyle = 'rgba(255, 145, 175, 0.55)';
    g.beginPath(); g.ellipse(84, 148, 13, 8, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(172, 148, 13, 8, 0, 0, Math.PI * 2); g.fill();
    // 眼睛
    g.fillStyle = '#2b2020';
    g.beginPath(); g.ellipse(96, 132, 7, 9.5, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(160, 132, 7, 9.5, 0, 0, Math.PI * 2); g.fill();
    // 高光小点
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(94, 129, 2.3, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(158, 129, 2.3, 0, Math.PI * 2); g.fill();
    // 黄色小鼻子
    g.fillStyle = '#fbbf24';
    g.lineWidth = 4;
    g.beginPath(); g.ellipse(128, 144, 9, 6.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // 胡须
    g.lineWidth = 4.5;
    [[-1, 132, -16], [-1, 144, -18], [-1, 156, -15]].forEach(([dir, y, dy]) => {
      g.beginPath(); g.moveTo(64, y); g.lineTo(36, y + dy * 0.25); g.stroke();
      g.beginPath(); g.moveTo(192, y); g.lineTo(220, y + dy * 0.25); g.stroke();
    });
    g.restore();
  }

  function drawBunny(g) {
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = '#4a2c38'; g.lineWidth = 5.5;
    // 粉色兔耳
    g.fillStyle = '#ff9ebb';
    g.beginPath(); g.ellipse(92, 68, 22, 46, -0.18, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(164, 68, 22, 46, 0.18, 0, Math.PI * 2); g.fill(); g.stroke();
    // 粉色兜帽 + 白脸
    g.beginPath(); g.ellipse(128, 142, 66, 54, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#fff9fb';
    g.beginPath(); g.ellipse(128, 148, 48, 39, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // 小黄花
    g.fillStyle = '#fde047';
    g.beginPath(); g.arc(166, 102, 11, 0, Math.PI * 2); g.fill(); g.stroke();
    // 眼睛腮红嘴巴
    g.fillStyle = '#3b242c';
    g.beginPath(); g.ellipse(106, 146, 6, 8, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(150, 146, 6, 8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,130,170,0.55)';
    g.beginPath(); g.ellipse(92, 160, 10, 6, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(164, 160, 10, 6, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 4;
    g.beginPath(); g.arc(123, 158, 5, 0, Math.PI); g.arc(133, 158, 5, 0, Math.PI); g.stroke();
    g.restore();
  }

  function drawBear(g) {
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = '#3f2618'; g.lineWidth = 5.5;
    g.fillStyle = '#c68b59';
    g.beginPath(); g.arc(76, 86, 24, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(180, 86, 24, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(128, 136, 66, 58, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // 奶油嘴部
    g.fillStyle = '#fef3c7';
    g.beginPath(); g.ellipse(128, 152, 26, 20, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3f2618';
    g.beginPath(); g.ellipse(102, 126, 6.5, 8, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(154, 126, 6.5, 8, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(128, 146, 8, 5.5, 0, 0, Math.PI * 2); g.fill();
    // 红色小领结
    g.fillStyle = '#ef4444';
    g.beginPath(); g.moveTo(128, 192); g.lineTo(104, 180); g.lineTo(104, 204); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(128, 192); g.lineTo(152, 180); g.lineTo(152, 204); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  function drawPuppy(g) {
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = '#334155'; g.lineWidth = 5;
    g.fillStyle = '#ffffff';
    // 大垂耳
    g.beginPath(); g.ellipse(54, 144, 34, 18, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(202, 144, 34, 18, 0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(128, 136, 60, 48, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // 天蓝眼睛 + 粉腮红
    g.fillStyle = '#38bdf8';
    g.beginPath(); g.ellipse(102, 134, 7, 9, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(154, 134, 7, 9, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,145,180,0.55)';
    g.beginPath(); g.ellipse(86, 148, 11, 6.5, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(170, 148, 11, 6.5, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 4;
    g.beginPath(); g.arc(123, 146, 5, 0, Math.PI); g.arc(133, 146, 5, 0, Math.PI); g.stroke();
    g.restore();
  }

  const toyTextures = [
    makeToyTex((g) => drawHelloKitty(g, '#ef4444')), // 红蝴蝶结 Hello Kitty
    makeToyTex((g) => drawHelloKitty(g, '#ec4899')), // 粉蝴蝶结 Hello Kitty
    makeToyTex(drawBunny),
    makeToyTex(drawBear),
    makeToyTex(drawPuppy),
  ];

  const COUNT_TOYS = mobile ? 36 : 68;
  const toyGroup = new THREE.Group();
  toyGroup.visible = false;
  group.add(toyGroup);
  const toyItems = [];

  for (let i = 0; i < COUNT_TOYS; i++) {
    // 约一半都是 Hello Kitty
    const texIdx = i % 2 === 0 ? (i % 4 === 0 ? 0 : 1) : (2 + (i % 3));
    const spMat = new THREE.SpriteMaterial({
      map: toyTextures[texIdx],
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const sp = new THREE.Sprite(spMat);
    const y = Y0 + 1.0 + rng() * (H - Y0 - 2.0);
    const sr = 5.5 + rng() * 12.5;
    const sth = rng() * Math.PI * 2;
    const startPos = new THREE.Vector3(0, y, 0);
    const scatPos = new THREE.Vector3(
      Math.cos(sth) * sr,
      2.0 + rng() * 10.5,
      Math.sin(sth) * sr
    );
    const baseScale = 0.85 + rng() * 0.65;
    sp.position.copy(startPos);
    toyGroup.add(sp);
    toyItems.push({
      sp,
      startPos,
      scatPos,
      baseScale,
      phase: rng() * Math.PI * 2,
      tiltAmp: 0.14 + rng() * 0.14,
    });
  }

  // ---------- 8. 灯光 ----------
  const topLight = new THREE.PointLight('#ffd98a', 4.5, 28, 2);
  topLight.position.set(0, H + 0.9, 0);
  group.add(topLight);

  const warmLight = new THREE.PointLight('#ffd296', 10, 32, 1.8);
  warmLight.position.set(6, 5, 10);
  group.add(warmLight);

  group.add(new THREE.AmbientLight('#a9bddf', 0.65));
  const sun = new THREE.DirectionalLight('#fff5e0', 1.25);
  sun.position.set(6, 14, 10);
  group.add(sun);

  // ---------- 9. 动画与聚散控制 ----------
  const vv = new THREE.Vector2();
  const dummy = new THREE.Object3D();
  const tmpPos = new THREE.Vector3();
  const pulseCol = new THREE.Color();
  let target = 0;
  let scatterVal = 0;
  let lastT = 0;

  function update(time, renderer, camera) {
    const dt = Math.min(0.08, Math.max(0, time - lastT));
    lastT = time;

    U.uTime.value = time;
    if (renderer && camera) {
      renderer.getDrawingBufferSize(vv);
      U.uScale.value = vv.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    }

    scatterVal += (target - scatterVal) * Math.min(1, dt * 2.4);
    if (Math.abs(target - scatterVal) < 0.002) scatterVal = target;
    U.uScatter.value = scatterVal;
    const ease = scatterVal * scatterVal * (3 - 2 * scatterVal);
    const lerpRate = Math.min(1, dt * 3.0);
    foliageMat.depthWrite = scatterVal < 0.05;

    // 彩色金属球更新
    for (let i = 0; i < COUNT_BALLS; i++) {
      const it = ballItems[i];
      tmpPos.lerpVectors(it.treePos, it.scatPos, ease);
      it.curPos.lerp(tmpPos, lerpRate);
      dummy.position.copy(it.curPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(it.baseScale);
      dummy.updateMatrix();
      ballMesh.setMatrixAt(i, dummy.matrix);
    }
    ballMesh.instanceMatrix.needsUpdate = true;

    // 迷你星星挂件更新
    for (let i = 0; i < COUNT_MINI_STARS; i++) {
      const it = miniStarItems[i];
      tmpPos.lerpVectors(it.treePos, it.scatPos, ease);
      it.curPos.lerp(tmpPos, lerpRate);
      dummy.position.copy(it.curPos);
      dummy.rotation.set(0, it.rotY + time * 0.9, 0);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      miniStarMesh.setMatrixAt(i, dummy.matrix);
    }
    miniStarMesh.instanceMatrix.needsUpdate = true;

    // 树底带丝带礼盒堆更新
    for (let i = 0; i < COUNT_GIFTS; i++) {
      const it = giftItems[i];
      tmpPos.lerpVectors(it.treePos, it.scatPos, ease);
      it.curPos.lerp(tmpPos, lerpRate);
      dummy.position.copy(it.curPos);
      dummy.rotation.set(0, it.rotY + time * 0.25 * ease, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      giftBodyMesh.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(it.sx * 1.03, it.sy * 1.03, it.sz * 0.16);
      dummy.updateMatrix();
      giftRibAMesh.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(it.sx * 0.16, it.sy * 1.03, it.sz * 1.03);
      dummy.updateMatrix();
      giftRibBMesh.setMatrixAt(i, dummy.matrix);
    }
    giftBodyMesh.instanceMatrix.needsUpdate = true;
    giftRibAMesh.instanceMatrix.needsUpdate = true;
    giftRibBMesh.instanceMatrix.needsUpdate = true;

    // 螺旋白金彩带灯串更新
    for (let i = 0; i < COUNT_RIBBON; i++) {
      tmpPos.lerpVectors(ribTree[i], ribScat[i], ease);
      const pulse = 0.72 + 0.28 * Math.sin(time * 2.2 + ribPhase[i]);
      pulseCol.copy(ribCols[i]).multiplyScalar(pulse * 1.15);
      ribbonMesh.setColorAt(i, pulseCol);
      dummy.position.copy(tmpPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.082);
      dummy.updateMatrix();
      ribbonMesh.setMatrixAt(i, dummy.matrix);
    }
    ribbonMesh.instanceMatrix.needsUpdate = true;
    if (ribbonMesh.instanceColor) ribbonMesh.instanceColor.needsUpdate = true;

    // 树顶星旋转与光晕
    const k = 1 - Math.min(1, scatterVal * 1.6);
    trunk.visible = star.visible = k > 0.02;
    halo.material.opacity = (0.75 + 0.25 * Math.sin(time * 1.8)) * (0.35 + 0.65 * k);
    star.rotation.y = time * 0.8;
    star.scale.setScalar(1 + Math.sin(time * 2.2) * 0.06);

    // 散开时飞出的可爱 Hello Kitty 与萌系玩偶
    toyGroup.visible = scatterVal > 0.02;
    if (toyGroup.visible) {
      const pop = Math.min(1, scatterVal * 1.25);
      for (let i = 0; i < COUNT_TOYS; i++) {
        const it = toyItems[i];
        tmpPos.lerpVectors(it.startPos, it.scatPos, ease);
        tmpPos.y += Math.sin(time * 1.6 + it.phase) * 0.32 * pop;
        tmpPos.x += Math.cos(time * 1.1 + it.phase) * 0.18 * pop;
        it.sp.position.lerp(tmpPos, lerpRate);
        const sc = it.baseScale * (0.25 + 0.75 * pop) * (1 + 0.06 * Math.sin(time * 2.5 + it.phase));
        it.sp.scale.set(sc, sc, 1);
        it.sp.material.opacity = pop * 0.96;
        it.sp.material.rotation = Math.sin(time * 1.8 + it.phase) * it.tiltAmp;
      }
    }
  }

  return {
    group,
    update,
    scatterTo: (v) => { target = v; },
    toggleScatter: () => { target = target > 0.5 ? 0 : 1; },
    uniforms: U,
  };
}
// =====================================================================
//  ä»¥ä¸‹æ˜¯ï¼šæžå…‰ / é›ªå±± / åœ£è¯žè€äººéª‘é©¯é¹¿
// =====================================================================
function _glowTex(THREE, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([p, col]) => gr.addColorStop(p, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function _rng(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------
// æžå…‰ï¼šå¤©ç©ºåŽæ–¹çš„ä¸€åœˆå¼§å½¢å¹•å¸ƒï¼Œç”¨ç€è‰²å™¨ç”»å‡ºé£˜åŠ¨çš„ä¸å¸¦å…‰å¹•
//   const aurora = createAurora(THREE); scene.add(aurora.mesh);
//   æ¯å¸§ï¼šaurora.update(time)
// ---------------------------------------------------------------------
window.createAurora = function createAurora(THREE, opts = {}) {
  const radius = opts.radius ?? 70, height = opts.height ?? 64, cy = opts.centerY ?? 28;
  const arc = opts.arc ?? 2.8;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 64, 1, true, Math.PI - arc / 2, arc);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uG: { value: new THREE.Color('#3dffa0') },
      uC: { value: new THREE.Color('#2ad4ff') },
      uP: { value: new THREE.Color('#9b6bff') },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uG, uC, uP; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
      vec3 band(float baseY,float spd,float seed,float h){
        float x = vUv.x*7.0;
        float curve = baseY + 0.05*sin(x*1.3+uTime*spd+seed) + 0.09*(fbm(vec2(x*0.7+seed, uTime*spd*0.35))-0.5);
        float d = vUv.y - curve;
        float edge = smoothstep(-0.006,0.012,d);
        float fall = exp(-max(d,0.0)*h);
        float rays = 0.5+0.5*noise(vec2(vUv.x*140.0+seed*13.0, uTime*0.25));
        rays *= 0.65+0.35*noise(vec2(vUv.x*40.0+seed, uTime*0.12+d*4.0));
        vec3 col = mix(uG,uC,smoothstep(0.0,0.10,d));
        col = mix(col,uP,smoothstep(0.08,0.28,d));
        return col*edge*fall*rays;
      }
      void main(){
        vec3 c = band(0.40,0.32,0.0,9.0) + band(0.50,0.22,3.7,11.0)*0.8 + band(0.33,0.40,7.1,8.0)*0.6;
        c *= 0.85+0.15*sin(uTime*0.4);
        float m = smoothstep(0.0,0.12,vUv.x)*smoothstep(1.0,0.88,vUv.x)*smoothstep(1.0,0.75,vUv.y);
        gl_FragColor = vec4(c*m*0.9, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = cy;
  mesh.renderOrder = -1;
  return { mesh, update: (t) => { mat.uniforms.uTime.value = t; } };
}

// ---------------------------------------------------------------------
// é›ªå±±ï¼š3 å±‚ï¼ˆè¿œ/ä¸­/è¿‘ï¼‰3D èµ·ä¼å±±è„Š + é›ªçº¿ + å±±è„šè–„é›¾ + é›ªåœ°é—ªå…‰
//   const mountains = createMountains(THREE); scene.add(mountains.group);
//   æ¯å¸§ï¼šmountains.update(time)
// ---------------------------------------------------------------------
window.createMountains = function createMountains(THREE, opts = {}) {
  const group = new THREE.Group();
  const W = 280, N = 260, K = 9;
  const layerDefs = [
    { z: -46, amp: 13, base: 2.5, rock: '#182452', snow: '#8aa8d8', snowLine: 0.62, seed: 11, freq: 0.014 },
    { z: -35, amp: 10.5, base: 1.5, rock: '#111b40', snow: '#aac4ec', snowLine: 0.60, seed: 23, freq: 0.018 },
    { z: -26, amp: 7.5, base: 0.5, rock: '#0b1330', snow: '#cde0fa', snowLine: 0.56, seed: 37, freq: 0.024 },
  ];
  const haze = new THREE.Color('#0b1535');
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  layerDefs.forEach((def) => {
    const r = _rng(def.seed);
    const tbl = Array.from({ length: 256 }, () => r());
    const n1 = (x) => {
      const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
      return tbl[i & 255] * (1 - s) + tbl[(i + 1) & 255] * s;
    };
    const ridged = (x) => {
      let v = 0, a = 1, f = def.freq * 2.5, tot = 0;
      for (let o = 0; o < 3; o++) {
        const n = 1 - Math.abs(2 * n1(x * f + o * 17.3) - 1);
        v += a * Math.pow(n, 1.25); tot += a; a *= 0.45; f *= 1.9;
      }
      return v / tot;
    };
    const height = (x) => {
      const mod = 0.55 + 0.45 * n1(x * def.freq * 0.5 + 40);
      return def.base + def.amp * mod * ridged(x);
    };
    const pos = [], col = [], idx = [];
    const rock = new THREE.Color(def.rock), snow = new THREE.Color(def.snow);
    const tint = new THREE.Color('#9ff0d8');
    const c = new THREE.Color();
    for (let k = 0; k <= K; k++) {
      for (let i = 0; i <= N; i++) {
        const x = -W / 2 + (W * i) / N;
        const h = height(x);
        const y = -1 + (h + 1) * (1 - k / K);
        pos.push(x, y, 0);
        const jag = (n1(x * 0.9 + def.seed) - 0.5) * 3.0;
        const sn = smooth(def.snowLine * def.amp - 1.0, def.snowLine * def.amp + 0.8, y + jag);
        c.copy(rock).lerp(snow, sn);
        if (sn > 0.5) c.lerp(tint, 0.12);              // é›ªé¢æŸ“ä¸€ç‚¹æžå…‰çš„é’ç»¿
        c.lerp(haze, Math.pow(k / K, 1.4) * 0.7);      // å±±è„šæ¸éšåˆ°å¤œè‰²
        col.push(c.r, c.g, c.b);
      }
    }
    for (let k = 0; k < K; k++) {
      for (let i = 0; i < N; i++) {
        const a = k * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    m.position.z = def.z;
    group.add(m);
  });

  // å±±è„šè–„é›¾
  const cv = document.createElement('canvas');
  cv.width = 4; cv.height = 128;
  const cx = cv.getContext('2d');
  const lg = cx.createLinearGradient(0, 0, 0, 128);
  lg.addColorStop(0, 'rgba(120,170,235,0)');
  lg.addColorStop(0.7, 'rgba(120,170,235,0.28)');
  lg.addColorStop(1, 'rgba(120,170,235,0)');
  cx.fillStyle = lg; cx.fillRect(0, 0, 4, 128);
  const hazeMesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 9),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  hazeMesh.position.set(0, 3.2, -22);
  group.add(hazeMesh);

  // é›ªåœ°é—ªå…‰
  const sn = 1800, sp = new Float32Array(sn * 3), rr = _rng(99);
  for (let i = 0; i < sn; i++) {
    const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * 34;
    sp[i * 3] = Math.cos(a) * d; sp[i * 3 + 1] = 0.06; sp[i * 3 + 2] = Math.sin(a) * d;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const sparkleMat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(200,230,255,0.5)'], [1, 'rgba(200,230,255,0)']]),
    size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  group.add(new THREE.Points(sg, sparkleMat));

  return {
    group,
    update(t) {
      sparkleMat.opacity = 0.65 + 0.35 * Math.sin(t * 1.7);
      hazeMesh.position.x = Math.sin(t * 0.05) * 6;
    },
  };
}

// ---------------------------------------------------------------------
// åœ£è¯žè€äººéª‘é©¯é¹¿ï¼š4 åªé©¯é¹¿ï¼ˆå¸¦ç»†è…¿å’Œåˆ†å‰é¹¿è§’ï¼Œé¢†å¤´é²é“å¤«çº¢é¼»å­ï¼‰+ çº¢é›ªæ©‡ + åœ£è¯žè€äºº
//   const santa = createSanta(THREE, { scale: 1.3, y: 13, z: -10, halfWidth: 30 });
//   scene.add(santa.group);
//   æ¯å¸§ï¼šsanta.update(time)      "åœ£è¯žè€äºº"æŒ‰é’®ï¼šsanta.fly()
//   é»˜è®¤æ¯ 22 ç§’è‡ªåŠ¨é£žä¸€æ¬¡ï¼Œé£žè¡Œ 14 ç§’
// ---------------------------------------------------------------------
window.createSanta = function createSanta(THREE, opts = {}) {
  const duration = opts.duration ?? 13.5;
  const interval = opts.interval ?? 22;
  const baseY = opts.y ?? 10.6, baseZ = opts.z ?? -10, halfW = opts.halfWidth ?? 28;

  const group = new THREE.Group();
  const root = new THREE.Group();
  root.visible = false;
  group.add(root);

  const sleighMat = new THREE.MeshBasicMaterial({
    color: '#c8d6ef',
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  const sleighPlane = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 7.0), sleighMat);
  root.add(sleighPlane);

  // Soft warm night aura behind Santa sleigh
  const santaHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: _glowTex(THREE, [[0, 'rgba(255,220,145,0.18)'], [0.55, 'rgba(160,210,255,0.08)'], [1, 'rgba(0,0,0,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false
  }));
  santaHalo.scale.set(12, 7.5, 1);
  santaHalo.position.z = -0.3;
  root.add(santaHalo);

  // Load 3D CGI Santa & Reindeer image and remove outer + enclosed white background pockets
  const img = new Image();
  img.src = window.SANTA_SLEIGH_DATA_URL || 'photos/santa_sleigh.jpg';
  img.onload = () => {
    const maxW = 1024;
    const scale = Math.min(1, maxW / img.width);
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0, tail = 0;

    function isWhite(idx) {
      const p = idx * 4;
      return d[p] > 224 && d[p + 1] > 224 && d[p + 2] > 224;
    }
    function isPureWhite(idx) {
      const p = idx * 4;
      return d[p] > 242 && d[p + 1] > 242 && d[p + 2] > 242 && Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]) < 12;
    }

    // 1. Seed flood-fill from all 4 borders
    for (let x = 0; x < w; x++) {
      const top = x;
      const bot = (h - 1) * w + x;
      if (isWhite(top) && !visited[top]) { visited[top] = 1; queue[tail++] = top; }
      if (isWhite(bot) && !visited[bot]) { visited[bot] = 1; queue[tail++] = bot; }
    }
    for (let y = 0; y < h; y++) {
      const left = y * w;
      const right = y * w + (w - 1);
      if (isWhite(left) && !visited[left]) { visited[left] = 1; queue[tail++] = left; }
      if (isWhite(right) && !visited[right]) { visited[right] = 1; queue[tail++] = right; }
    }

    while (head < tail) {
      const curr = queue[head++];
      d[curr * 4 + 3] = 0;
      const cx = curr % w;
      const cy = (curr - cx) / w;
      if (cx > 0) { const n = curr - 1; if (!visited[n] && isWhite(n)) { visited[n] = 1; queue[tail++] = n; } }
      if (cx < w - 1) { const n = curr + 1; if (!visited[n] && isWhite(n)) { visited[n] = 1; queue[tail++] = n; } }
      if (cy > 0) { const n = curr - w; if (!visited[n] && isWhite(n)) { visited[n] = 1; queue[tail++] = n; } }
      if (cy < h - 1) { const n = curr + w; if (!visited[n] && isWhite(n)) { visited[n] = 1; queue[tail++] = n; } }
    }

    // 2. Remove enclosed pure-white pockets (e.g. gaps between reins, sleigh & reindeer legs)
    const checked = new Uint8Array(w * h);
    const comp = [];
    for (let i = 0; i < w * h; i++) {
      if (visited[i] || checked[i] || !isPureWhite(i)) continue;
      comp.length = 0;
      let cHead = 0;
      checked[i] = 1;
      comp.push(i);
      while (cHead < comp.length) {
        const curr = comp[cHead++];
        const cx = curr % w;
        const cy = (curr - cx) / w;
        if (cx > 0) { const n = curr - 1; if (!visited[n] && !checked[n] && isPureWhite(n)) { checked[n] = 1; comp.push(n); } }
        if (cx < w - 1) { const n = curr + 1; if (!visited[n] && !checked[n] && isPureWhite(n)) { checked[n] = 1; comp.push(n); } }
        if (cy > 0) { const n = curr - w; if (!visited[n] && !checked[n] && isPureWhite(n)) { checked[n] = 1; comp.push(n); } }
        if (cy < h - 1) { const n = curr + w; if (!visited[n] && !checked[n] && isPureWhite(n)) { checked[n] = 1; comp.push(n); } }
      }
      if (comp.length >= 120) {
        for (let k = 0; k < comp.length; k++) {
          const idx = comp[k];
          visited[idx] = 1;
          d[idx * 4 + 3] = 0;
        }
      }
    }

    // 3. Soften 1px anti-aliased fringe next to removed background
    for (let i = 0; i < w * h; i++) {
      if (visited[i]) continue;
      const cx = i % w, cy = (i - cx) / w;
      const nearBg = (cx > 0 && visited[i - 1]) || (cx < w - 1 && visited[i + 1]) || (cy > 0 && visited[i - w]) || (cy < h - 1 && visited[i + w]);
      if (nearBg) {
        const p = i * 4;
        const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
        if (lum > 180) d[p + 3] = Math.max(0, Math.round((255 - lum) * 2.8));
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    sleighMat.map = tex;
    sleighMat.needsUpdate = true;

    const planeW = 11.2;
    const planeH = planeW * (h / w);
    sleighPlane.geometry.dispose();
    sleighPlane.geometry = new THREE.PlaneGeometry(planeW, planeH);
  };

  // Golden sparkle trail behind sleigh
  const N = 220;
  const tPos = new Float32Array(N * 3), tCol = new Float32Array(N * 3), tVel = new Float32Array(N * 3), tLife = new Float32Array(N);
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const tMat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,220,140,0.6)'], [1, 'rgba(255,200,100,0)']]),
    size: 0.75, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const trail = new THREE.Points(tGeo, tMat);
  trail.frustumCulled = false;
  group.add(trail);

  let cursor = 0;
  function emit() {
    const i = cursor; cursor = (cursor + 1) % N;
    tPos[i * 3] = root.position.x - 4.8 + (Math.random() - 0.5) * 0.7;
    tPos[i * 3 + 1] = root.position.y - 0.4 + (Math.random() - 0.5) * 0.7;
    tPos[i * 3 + 2] = root.position.z + (Math.random() - 0.5) * 0.4;
    tVel[i * 3] = -0.5 - Math.random() * 0.6;
    tVel[i * 3 + 1] = (Math.random() - 0.5) * 0.5;
    tVel[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    tLife[i] = 1;
  }
  function stepTrail(dt) {
    for (let i = 0; i < N; i++) {
      if (tLife[i] > 0) {
        tLife[i] = Math.max(0, tLife[i] - dt * 0.55);
        tPos[i * 3] += tVel[i * 3] * dt;
        tPos[i * 3 + 1] += tVel[i * 3 + 1] * dt - 0.2 * dt;
        tPos[i * 3 + 2] += tVel[i * 3 + 2] * dt;
        const l = Math.pow(tLife[i], 1.5);
        tCol[i * 3] = l; tCol[i * 3 + 1] = 0.84 * l; tCol[i * 3 + 2] = 0.42 * l;
      } else {
        tCol[i * 3] = tCol[i * 3 + 1] = tCol[i * 3 + 2] = 0;
      }
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.color.needsUpdate = true;
  }

  const pathAt = (u) => [-halfW + 2 * halfW * u, baseY + Math.sin(u * Math.PI) * 1.4, baseZ];
  let flying = false, startT = 0, nextAt = opts.firstAt ?? 2, pending = false, lastT = 0, emitAcc = 0;

  function update(time) {
    const dt = Math.min(0.1, Math.max(0, time - lastT));
    lastT = time;
    if (pending || (!flying && time >= nextAt)) {
      pending = false; flying = true; startT = time; root.visible = true;
    }
    if (flying) {
      const u = (time - startT) / duration;
      if (u >= 1) {
        flying = false; root.visible = false; nextAt = time + interval;
      } else {
        const p = pathAt(u), p2 = pathAt(Math.min(1, u + 0.01));
        root.position.set(p[0], p[1] + Math.sin(time * 3.2) * 0.22, p[2]);
        root.rotation.z = Math.atan2(p2[1] - p[1], p2[0] - p[0]) * 0.65 + Math.sin(time * 2.5) * 0.03;
        emitAcc += dt * 85;
        while (emitAcc >= 1) { emit(); emitAcc -= 1; }
      }
    }
    stepTrail(dt);
  }

  return {
    group,
    update,
    fly: () => { pending = true; },
  };
};

// ---------------------------------------------------------------------
// 积雪地面：圣诞树下方的起伏雪地 + 树底暖光反射 + 雪面微光粒子
//   const snowGround = createSnowGround(THREE);
//   scene.add(snowGround.group);
//   每帧：snowGround.update(time)
// ---------------------------------------------------------------------
window.createSnowGround = function createSnowGround(THREE, opts = {}) {
  const group = new THREE.Group();
  const radius = opts.radius ?? 56;
  const segs = opts.segments ?? 72;
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  function snowHeight(x, z) {
    const r = Math.hypot(x, z);
    const flatMask = smooth(2.4, 6.2, r);
    const edgeDrop = smooth(28, radius, r);
    const drift =
      0.16 * Math.sin(x * 0.16 + 0.5) * Math.cos(z * 0.15 - 0.3) +
      0.09 * Math.sin((x - z) * 0.27) +
      0.06 * Math.cos(r * 0.42);
    const centerMound = (1 - smooth(0, 4.6, r)) * 0.08;
    return -0.04 + centerMound + drift * flatMask * (1 - edgeDrop * 0.7) - edgeDrop * 0.35;
  }

  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const warmCenter = new THREE.Color('#c8baa8');
  const snowLight = new THREE.Color('#6f82a3');
  const snowMid = new THREE.Color('#394c73');
  const snowShadow = new THREE.Color('#13203d');
  const bgCol = new THREE.Color('#050919');
  const c = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = snowHeight(x, z);
    posAttr.setY(i, y);

    const r = Math.hypot(x, z);
    const warmW = 1 - smooth(3.8, 6.2, r);
    const midW = smooth(4.8, 14.0, r);
    const outerW = smooth(13.0, 32.0, r);
    const fadeW = smooth(25.0, radius * 0.94, r);

    c.copy(snowLight).lerp(warmCenter, warmW * 0.88);
    c.lerp(snowMid, midW * 0.72);
    c.lerp(snowShadow, outerW * 0.85);
    // Slight aurora/moonlight modulation on drifts
    c.offsetHSL(0, 0, Math.max(-0.03, Math.min(0.04, y * 0.1)));
    c.lerp(bgCol, fadeW);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);

  // 树底柔和暖光环（低透明度，避免过曝）
  const poolTex = _glowTex(THREE, [
    [0, 'rgba(255,206,122,0.35)'],
    [0.55, 'rgba(255,206,122,0.18)'],
    [1, 'rgba(255,206,122,0)'],
  ]);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const poolMesh = new THREE.Mesh(new THREE.CircleGeometry(6.4, 64), poolMat);
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.y = 0.06;
  group.add(poolMesh);

  // 雪地表面细碎晶莹反光点
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const sparkleCount = mobile ? 450 : 900;
  const sPos = new Float32Array(sparkleCount * 3);
  const rr = _rng(2026);
  for (let i = 0; i < sparkleCount; i++) {
    const a = rr() * Math.PI * 2;
    const d = 1.2 + Math.sqrt(rr()) * 24;
    const sx = Math.cos(a) * d;
    const sz = Math.sin(a) * d;
    sPos[i * 3] = sx;
    sPos[i * 3 + 1] = snowHeight(sx, sz) + 0.05;
    sPos[i * 3 + 2] = sz;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(205,235,255,0.55)'],
      [1, 'rgba(205,235,255,0)'],
    ]),
    size: 0.19,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  group.add(new THREE.Points(sGeo, sMat));

  return {
    group,
    update(t) {
      sMat.opacity = 0.55 + 0.35 * Math.sin(t * 1.9);
    },
  };
};

// ---------------------------------------------------------------------
// 漫天飞雪：持续飘落的 3D 雪花粒子，带微风摇曳
//   const snowfall = createSnowfall(THREE);
//   scene.add(snowfall.points);
//   每帧：snowfall.update(time)
// ---------------------------------------------------------------------
window.createSnowfall = function createSnowfall(THREE, opts = {}) {
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const count = opts.count ?? (mobile ? 800 : 1600);
  const spanX = opts.spanX ?? 54;
  const spanZ = opts.spanZ ?? 46;
  const maxY = opts.maxY ?? 26;
  const rr = _rng(7788);

  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const sway = new Float32Array(count);

  const palette = ['#ffffff', '#e8f4ff', '#d5ecff', '#f3f8ff'].map((h) => new THREE.Color(h));

  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rr() - 0.5) * spanX;
    pos[i * 3 + 1] = rr() * maxY;
    pos[i * 3 + 2] = (rr() - 0.5) * spanZ - 2;

    const c = palette[(rr() * palette.length) | 0];
    const bright = 0.65 + rr() * 0.35;
    col[i * 3] = c.r * bright;
    col[i * 3 + 1] = c.g * bright;
    col[i * 3 + 2] = c.b * bright;

    speed[i] = 0.85 + rr() * 1.55;
    phase[i] = rr() * Math.PI * 2;
    sway[i] = 0.3 + rr() * 0.7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const mat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(230,244,255,0.85)'],
      [0.7, 'rgba(185,220,255,0.22)'],
      [1, 'rgba(185,220,255,0)'],
    ]),
    size: mobile ? 0.24 : 0.22,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let lastT = 0;
  function update(time) {
    const dt = Math.min(0.1, Math.max(0, time - lastT));
    lastT = time;
    if (dt === 0) return;

    const p = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      p[idx + 1] -= speed[i] * dt;
      p[idx] += Math.sin(time * 0.8 + phase[i]) * sway[i] * dt * 0.65;
      p[idx + 2] += Math.cos(time * 0.65 + phase[i] * 1.3) * sway[i] * dt * 0.4;

      if (p[idx + 1] < 0) {
        p[idx + 1] = maxY;
        p[idx] = (rr() - 0.5) * spanX;
        p[idx + 2] = (rr() - 0.5) * spanZ - 2;
      }
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { points, update };
};

// ---------------------------------------------------------------------
// 夜空繁星 + 划过天际的流星
//   const sky = createShootingStars(THREE);
//   scene.add(sky.group);
//   每帧：sky.update(time)
// ---------------------------------------------------------------------
window.createShootingStars = function createShootingStars(THREE, opts = {}) {
  const group = new THREE.Group();
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const rr = _rng(31415);

  // 1. 远景闪烁繁星
  const starCount = mobile ? 550 : 1100;
  const sPos = new Float32Array(starCount * 3);
  const sCol = new Float32Array(starCount * 3);
  const starPal = ['#ffffff', '#dbeafe', '#fef3c7', '#e0e7ff'].map((h) => new THREE.Color(h));

  for (let i = 0; i < starCount; i++) {
    const r = 52 + rr() * 44;
    const th = rr() * Math.PI * 2;
    const ph = Math.acos(0.08 + rr() * 0.92);
    sPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    sPos[i * 3 + 1] = r * Math.cos(ph) + 2;
    sPos[i * 3 + 2] = -Math.abs(r * Math.sin(ph) * Math.sin(th)) * 0.85 - 12;

    const c = starPal[(rr() * starPal.length) | 0];
    const b = 0.45 + rr() * 0.55;
    sCol[i * 3] = c.r * b;
    sCol[i * 3 + 1] = c.g * b;
    sCol[i * 3 + 2] = c.b * b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const starMat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(215,235,255,0.6)'],
      [1, 'rgba(215,235,255,0)'],
    ]),
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  group.add(new THREE.Points(starGeo, starMat));

  // 2. 流星池（4 颗错峰划过极光与雪山上空）
  const meteorCount = opts.meteorCount ?? 4;
  const TRAIL_PTS = 18;
  const headTex = _glowTex(THREE, [
    [0, 'rgba(255,255,255,1)'],
    [0.25, 'rgba(210,245,255,0.9)'],
    [0.6, 'rgba(130,210,255,0.28)'],
    [1, 'rgba(0,0,0,0)'],
  ]);

  const meteors = [];
  for (let m = 0; m < meteorCount; m++) {
    const tPos = new Float32Array(TRAIL_PTS * 3);
    const tCol = new Float32Array(TRAIL_PTS * 3);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));

    const tMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const line = new THREE.Line(tGeo, tMat);
    line.frustumCulled = false;
    line.visible = false;

    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: headTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    head.scale.set(1.5, 1.5, 1);
    head.visible = false;

    group.add(line, head);

    meteors.push({
      line,
      head,
      tGeo,
      tPos,
      tCol,
      active: false,
      nextAt: 0.8 + m * 2.4 + rr() * 1.2,
      startT: 0,
      duration: 1.0,
      start: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      tint: new THREE.Color(),
    });
  }

  const meteorColors = ['#e0f7ff', '#fff4d2', '#c4f1ff', '#ffd9ec'];
  function spawnMeteor(mt, time) {
    const dir = rr() < 0.65 ? 1 : -1;
    const sx = (rr() * 34 - 17) - dir * 10;
    const sy = 17 + rr() * 11;
    const sz = -24 - rr() * 18;
    mt.start.set(sx, sy, sz);
    mt.vel.set(dir * (18 + rr() * 12), -(7.5 + rr() * 5.5), (rr() - 0.5) * 3);
    mt.duration = 0.85 + rr() * 0.55;
    mt.startT = time;
    mt.active = true;
    mt.tint.set(meteorColors[(rr() * meteorColors.length) | 0]);
    mt.line.visible = true;
    mt.head.visible = true;
  }

  function update(time) {
    starMat.opacity = 0.72 + 0.22 * Math.sin(time * 1.2);

    for (const mt of meteors) {
      if (!mt.active) {
        if (time >= mt.nextAt) spawnMeteor(mt, time);
        else continue;
      }

      const u = (time - mt.startT) / mt.duration;
      if (u >= 1) {
        mt.active = false;
        mt.line.visible = false;
        mt.head.visible = false;
        mt.nextAt = time + 2.8 + rr() * 4.5;
        continue;
      }

      // Smooth fade in/out envelope
      const fade = Math.sin(u * Math.PI);
      const curX = mt.start.x + mt.vel.x * u;
      const curY = mt.start.y + mt.vel.y * u;
      const curZ = mt.start.z + mt.vel.z * u;

      mt.head.position.set(curX, curY, curZ);
      mt.head.material.opacity = fade * 0.95;
      const hScale = 1.15 + fade * 0.7;
      mt.head.scale.set(hScale, hScale, 1);

      const tailLen = 0.26 + 0.14 * fade;
      for (let i = 0; i < TRAIL_PTS; i++) {
        const k = i / (TRAIL_PTS - 1);
        const back = k * tailLen;
        mt.tPos[i * 3] = curX - mt.vel.x * back;
        mt.tPos[i * 3 + 1] = curY - mt.vel.y * back;
        mt.tPos[i * 3 + 2] = curZ - mt.vel.z * back;

        const w = Math.pow(1 - k, 1.8) * fade;
        mt.tCol[i * 3] = mt.tint.r * w;
        mt.tCol[i * 3 + 1] = mt.tint.g * w;
        mt.tCol[i * 3 + 2] = mt.tint.b * w;
      }
      mt.tGeo.attributes.position.needsUpdate = true;
      mt.tGeo.attributes.color.needsUpdate = true;
    }
  }

  return { group, update };
};