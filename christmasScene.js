// particleTree.js v2 —— 粒子圣诞树（Three.js r152 或更新）
// 用法：
//   import { createParticleTree } from './particleTree.js';
//   const tree = createParticleTree(THREE, { height: 9, radius: 3.9, groundY: 0 });
//   scene.add(tree.group);
//   每一帧：tree.update(clock.getElapsedTime(), renderer, camera);
//   "星空散开"按钮：tree.toggleScatter();

export function createParticleTree(THREE, opts = {}) {
  const H = opts.height ?? 9;
  const R = opts.radius ?? 3.9;
  const Y0 = 0.9;
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const q = mobile ? 0.5 : 1;

  const COUNT_FOLIAGE = Math.floor(46000 * q);
  const COUNT_GLITTER = Math.floor(10000 * q);
  const COUNT_BULBS = Math.floor(1600 * q);
  const COUNT_GARLAND = Math.floor(3600 * q);
  const COUNT_BALLS = mobile ? 70 : 130;
  const GIFTS = mobile ? 16 : 28;
  // 散开时飞出来的东西
  const B_GIFT = mobile ? 35 : 70;
  const B_BALL = mobile ? 45 : 90;
  const B_STAR = mobile ? 22 : 45;
  const B_SNOW = mobile ? 90 : 180;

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
  const C = (hex) => new THREE.Color(hex);
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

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

  function snowflakeTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.translate(64, 64);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -54); g.stroke();
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(0, -24); g.lineTo(-14, -38); g.moveTo(0, -24); g.lineTo(14, -38); g.stroke();
      g.beginPath(); g.moveTo(0, -38); g.lineTo(-9, -48); g.moveTo(0, -38); g.lineTo(9, -48); g.stroke();
      g.restore();
    }
    return new THREE.CanvasTexture(c);
  }

  // ---------- 层叠树形（更宽、更有层次） ----------
  const LAYERS = 9;
  const layers = [];
  let wsum = 0;
  for (let i = 0; i < LAYERS; i++) {
    const f = i / LAYERS;
    const L = {
      i,
      yb: Y0 + (H - Y0) * 0.88 * f,
      lh: (H - Y0) * (0.88 / LAYERS) * 1.95,
      rb: R * (1 - 0.88 * f),
    };
    L.w = L.rb * L.rb + 0.2;
    wsum += L.w;
    layers.push(L);
  }
  function pickLayer() {
    let r = rng() * wsum;
    for (const L of layers) { r -= L.w; if (r <= 0) return L; }
    return layers[0];
  }

  function sampleFoliage(allowInner = true, maxS = 1) {
    const L = pickLayer();
    const s = (1 - Math.sqrt(rng())) * maxS;
    const th = rng() * Math.PI * 2;
    const scallop =
      1 + 0.2 * Math.sin(th * (11 + L.i * 1.3) + L.i * 2.1) + 0.1 * Math.sin(th * 25 + L.i);
    let r = L.rb * (1 - s) * scallop;
    let y = L.yb + L.lh * Math.pow(s, 0.9) - 0.16 * L.rb * Math.pow(1 - s, 3);
    const thick = (rng() - 0.5) * 0.35 * (0.4 + (1 - s));
    r += thick * 0.9;
    y += thick * 0.5;
    if (rng() < 0.12) r += rng() * 0.4 * (1 - s);
    let inner = false;
    if (allowInner && rng() < 0.2) {
      inner = true;
      r *= Math.sqrt(rng());
      y -= rng() * L.lh * 0.5;
    }
    r = Math.max(r, 0.02);
    return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, s, inner, th };
  }
  const envR = (y) => Math.max(0.15, R * (1 - 0.977 * (y - Y0) / (H - Y0)));

  // ---------- 粒子着色器 ----------
  const palette = ['#ffffff', '#ffd36a', '#ff7ab8', '#6fb8ff', '#ff5252', '#9ff0ff'].map(C);
  const U = {
    uTime: { value: 0 },
    uScatter: { value: 0 },
    uScale: { value: 800 },
    uPal: { value: palette },
  };

  const VERT = `
    attribute vec3 aScatter; attribute vec3 aColor; attribute float aSize; attribute float aPhase;
    uniform float uTime, uScatter, uScale, uMode;
    uniform vec3 uPal[6];
    varying vec3 vColor; varying float vGain; varying float vE;
    void main(){
      float e = uScatter; e = e*e*(3.0-2.0*e);
      vec3 drift = vec3(sin(uTime*.3+aPhase*6.28)*.4, cos(uTime*.25+aPhase*9.0)*.4, sin(uTime*.2+aPhase*4.0)*.4);
      vec3 p = mix(position, aScatter + drift, e);
      p.x += sin(uTime*.7 + position.y*.9 + aPhase*2.0)*.015*(1.0-e);
      vec4 mv = modelViewMatrix*vec4(p,1.0);
      float g = 1.0;
      if(uMode>1.5){ g = pow(max(0.0, sin(uTime*(1.5+aPhase*3.0)+aPhase*40.0)), 8.0); }
      else if(uMode>0.5){ g = .55+.45*sin(uTime*(1.2+aPhase*2.0)+aPhase*30.0); }
      else { g = .9+.1*sin(uTime*1.5+aPhase*40.0); }
      vGain = g; vE = e;
      // 散开时：绿色粒子变成白/金/粉/蓝/红的彩色闪光
      vec3 sc = uPal[int(min(5.0, floor(fract(aPhase*7.31)*6.0)))];
      vColor = mix(aColor, sc, e);
      float k = (uMode>1.5) ? (.4+.9*g) : 1.0;
      float sz = aSize*uScale/(-mv.z)*k;
      float hide = 0.0;
      if(uMode<.5){
        float keep = step(fract(aPhase*13.7), 0.45);   // 只留 45% 的粒子
        hide = (1.0-keep)*e;
        sz *= mix(1.0, 0.6, e)*(1.0-hide);
      }
      gl_PointSize = (hide>0.97) ? 0.0 : max(sz, 1.5);
      gl_Position = projectionMatrix*mv;
    }`;

  const FRAG = `
    uniform float uMode; varying vec3 vColor; varying float vGain; varying float vE;
    void main(){
      vec2 qv = gl_PointCoord-.5; float d = length(qv);
      if(d>.5) discard;
      float glow = pow(1.0-d*2.0, 2.0);
      float core = smoothstep(.16,0.0,d);
      if(uMode<.5){
        float shade = .72+.28*smoothstep(.5,.15,d);
        vec3 solid = vColor*vGain*shade;
        vec3 gl = vColor*vGain*1.5 + vec3(core*.7);
        gl_FragColor = vec4(mix(solid, gl, vE), mix(1.0, glow, vE));
      } else {
        gl_FragColor = vec4(vColor*vGain + vec3(core*vGain*.8), clamp(glow,0.0,1.0));
      }
      #include <colorspace_fragment>
    }`;

  const mats = [];
  function makeMat(mode) {
    const additive = mode > 0.5;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U, uMode: { value: mode } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: !additive,
      depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    mats.push(m);
    return m;
  }

  function buildPoints(n, gen, mode) {
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sca = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = gen(i);
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      col[i * 3] = o.c.r; col[i * 3 + 1] = o.c.g; col[i * 3 + 2] = o.c.b;
      size[i] = o.size;
      ph[i] = rng();
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, rr = 5 + rng() * 15;
      const sq = Math.sqrt(1 - u * u);
      sca[i * 3] = Math.cos(a) * sq * rr * 1.2;
      sca[i * 3 + 1] = u * rr * 0.7 + H * 0.55;
      sca[i * 3 + 2] = Math.sin(a) * sq * rr * 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aScatter', new THREE.BufferAttribute(sca, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, makeMat(mode));
    pts.frustumCulled = false;
    return pts;
  }

  // ---------- 1. 枝叶 ----------
  const cDeep = C('#0a3d24'), cMid = C('#14733c'), cLight = C('#4fc26a'), cFrost = C('#e8fff0');
  const foliage = buildPoints(COUNT_FOLIAGE, () => {
    const p = sampleFoliage(true);
    let t = (1 - p.s) * 0.9 + rng() * 0.35;
    if (p.inner) t *= 0.3;
    const c = new THREE.Color().copy(cDeep).lerp(cMid, Math.min(t, 1));
    if (rng() < 0.12) c.lerp(cLight, 0.5 + rng() * 0.5);
    if (rng() < 0.04) c.copy(cFrost);
    return { x: p.x, y: p.y, z: p.z, c, size: 0.075 + rng() * 0.06 };
  }, 0);
  group.add(foliage);

  // ---------- 2. 闪粉（大量小白灯 + 金/粉/冰蓝） ----------
  const glitterCols = ['#ffffff', '#ffffff', '#ffffff', '#fff1b8', '#ffc2e6', '#bfe8ff'].map(C);
  group.add(buildPoints(COUNT_GLITTER, () => {
    const p = sampleFoliage(false, 0.75);
    return {
      x: p.x * 1.05, y: p.y, z: p.z * 1.05,
      c: glitterCols[(rng() * glitterCols.length) | 0],
      size: 0.08 + rng() * 0.1,
    };
  }, 2));

  // ---------- 3. 彩灯 ----------
  const bulbCols = ['#ffd24d', '#ff4a4a', '#ff8ad0', '#5aa9ff', '#ffffff', '#ffb03a'].map(C);
  group.add(buildPoints(COUNT_BULBS, () => {
    const p = sampleFoliage(false, 0.55);
    return {
      x: p.x * 1.04, y: p.y, z: p.z * 1.04,
      c: bulbCols[(rng() * bulbCols.length) | 0],
      size: 0.2 + rng() * 0.16,
    };
  }, 1));

  // ---------- 4. 缠绕灯带（银白 + 金） ----------
  function garland(turns, phase, colorHex, n, size) {
    const base = C(colorHex);
    return buildPoints(n, (i) => {
      const u = i / n;
      const y0 = Y0 + 0.5 + u * (H - Y0 - 1.3);
      const th = phase + u * turns * Math.PI * 2;
      const y = y0 + Math.sin(th * 4) * 0.22;
      const r = envR(y) * 0.9 + 0.12 + (rng() - 0.5) * 0.1;
      return {
        x: Math.cos(th) * r + (rng() - 0.5) * 0.05,
        y: y + (rng() - 0.5) * 0.05,
        z: Math.sin(th) * r + (rng() - 0.5) * 0.05,
        c: base.clone().multiplyScalar(0.8 + rng() * 0.4),
        size: size * (0.7 + rng() * 0.6),
      };
    }, 1);
  }
  group.add(garland(7, 0.0, '#eef6ff', COUNT_GARLAND, 0.17));
  group.add(garland(6, Math.PI, '#ffd36a', COUNT_GARLAND, 0.15));

  // ---------- 5. 立体装饰球（更大、更亮、高光） ----------
  const ballGeo = new THREE.SphereGeometry(1, 22, 16);
  const ballMat = new THREE.MeshPhongMaterial({ shininess: 100, specular: new THREE.Color('#ffffff'), transparent: true });
  const balls = new THREE.InstancedMesh(ballGeo, ballMat, COUNT_BALLS);
  const ballPalette = ['#f2b632', '#f2b632', '#d62828', '#d62828', '#dfe7ee', '#2b6fd6', '#e04a8a'].map(C);
  const m4 = new THREE.Matrix4(), qd = new THREE.Quaternion(), sc3 = new THREE.Vector3();
  for (let i = 0; i < COUNT_BALLS; i++) {
    const p = sampleFoliage(false, 0.3);
    const r = 0.13 + rng() * 0.13;
    m4.compose(new THREE.Vector3(p.x * 1.05, p.y - r * 0.6, p.z * 1.05), qd, sc3.set(r, r, r));
    balls.setMatrixAt(i, m4);
    balls.setColorAt(i, ballPalette[(rng() * ballPalette.length) | 0]);
  }
  group.add(balls);

  // ---------- 6. 树干 ----------
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.34, 1.6, 12),
    new THREE.MeshStandardMaterial({ color: '#3b2314', roughness: 0.9 })
  );
  trunk.position.y = 0.8;
  group.add(trunk);

  // ---------- 7. 星星 ----------
  function starShape(outer, inner) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      const rad = i % 2 === 0 ? outer : inner;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      i === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
    }
    s.closePath();
    return s;
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.62, 0.27), {
    depth: 0.16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2,
  });
  starGeo.center();
  const star = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: '#ffd45a' }));
  star.position.y = H + 0.45;
  group.add(star);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture([[0, 'rgba(255,230,150,1)'], [0.3, 'rgba(255,200,90,0.5)'], [1, 'rgba(255,200,90,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  halo.position.copy(star.position);
  halo.scale.setScalar(4.2);
  group.add(halo);

  // ---------- 8. 脚下暖光 ----------
  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 3.4, R * 3.4),
    new THREE.MeshBasicMaterial({
      map: glowTexture([[0, 'rgba(255,190,110,0.55)'], [0.5, 'rgba(255,150,80,0.18)'], [1, 'rgba(255,150,80,0)']]),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = 0.03;
  group.add(floorGlow);

  // ---------- 9. 树脚礼物（红/白/金为主，围成一圈堆在树下） ----------
  const giftCols = ['#c0262d', '#c0262d', '#c0262d', '#f2f2f2', '#f2f2f2', '#e0a82e', '#e0a82e', '#1f8a4c', '#2c5fb8'];
  const ribCols = ['#ffd45a', '#f2f2f2', '#ffd45a', '#c0262d', '#c0262d', '#c0262d', '#f2f2f2', '#ffd45a', '#f2f2f2'];
  const gifts = new THREE.Group();
  for (let i = 0; i < GIFTS; i++) {
    const w = 0.5 + rng() * 0.5, h = 0.4 + rng() * 0.5, d = 0.5 + rng() * 0.5;
    const ci = (rng() * giftCols.length) | 0;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: giftCols[ci], roughness: 0.5 }));
    const rm = new THREE.MeshStandardMaterial({ color: ribCols[ci], roughness: 0.4, metalness: 0.3 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, d * 0.16), rm);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h + 0.02, d + 0.02), rm);
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), rm);
    const b2 = b1.clone();
    b1.position.set(-0.07, h / 2 + 0.05, 0); b1.scale.set(1.3, 0.7, 0.7);
    b2.position.set(0.07, h / 2 + 0.05, 0); b2.scale.set(1.3, 0.7, 0.7);
    g.add(body, r1, r2, b1, b2);
    const a = i * 2.399 + rng() * 0.4;
    const dist = 1.7 + rng() * 3.0;
    g.position.set(Math.cos(a) * dist, h / 2, Math.sin(a) * dist);
    g.rotation.y = rng() * Math.PI;
    gifts.add(g);
  }
  group.add(gifts);

  // ---------- 10. 散开时飞出的礼物 / 彩球 / 星星 / 雪花 ----------
  const burst = new THREE.Group();
  burst.visible = false;
  group.add(burst);
  const dummy = new THREE.Object3D();
  const sets = [];

  function scatterPos() {
    const u = rng() * 2 - 1, a = rng() * Math.PI * 2, rr = 3.5 + Math.pow(rng(), 0.8) * 11;
    const sq = Math.sqrt(1 - u * u);
    return [Math.cos(a) * sq * rr * 1.25, Math.max(0.8, u * rr * 0.75 + H * 0.55), Math.sin(a) * sq * rr * 1.25];
  }
  function makeSet(meshes, n, treeFn, sMin, sMax) {
    const S = { meshes, n, tp: new Float32Array(n * 3), sp: new Float32Array(n * 3),
      sc: new Float32Array(n), rs: new Float32Array(n * 3), ph: new Float32Array(n) };
    for (let i = 0; i < n; i++) {
      const t = treeFn();
      S.tp.set(t, i * 3);
      S.sp.set(scatterPos(), i * 3);
      S.sc[i] = sMin + rng() * (sMax - sMin);
      S.rs[i * 3] = (rng() - 0.5) * 1.2; S.rs[i * 3 + 1] = (rng() - 0.5) * 1.6; S.rs[i * 3 + 2] = (rng() - 0.5) * 1.2;
      S.ph[i] = rng() * 6.28;
    }
    meshes.forEach((m) => { burst.add(m); m.frustumCulled = false; });
    sets.push(S);
    return S;
  }
  const fromTree = (maxS) => () => { const p = sampleFoliage(false, maxS); return [p.x, p.y, p.z]; };
  const fromGround = () => { const a = rng() * 6.28, d = 1.5 + rng() * 3.5; return [Math.cos(a) * d, 0.4, Math.sin(a) * d]; };
  const vivid = ['#ff4d4d', '#ffffff', '#ffd45a', '#4d9bff', '#ff7ac0', '#46d38a', '#b17aff'].map(C);

  // 礼物盒（盒身 + 十字丝带，共用同一个位置）
  const phongBox = () => new THREE.MeshPhongMaterial({ shininess: 60, specular: new THREE.Color('#888888') });
  const gBox = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), phongBox(), B_GIFT);
  const gRibA = new THREE.InstancedMesh(new THREE.BoxGeometry(1.03, 1.03, 0.2), new THREE.MeshPhongMaterial({ shininess: 90 }), B_GIFT);
  const gRibB = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.03, 1.03), gRibA.material, B_GIFT);
  const ribbonPalette = ['#ffd45a', '#ffffff', '#ff4d4d'].map(C);
  for (let i = 0; i < B_GIFT; i++) {
    const c = vivid[(rng() * vivid.length) | 0];
    gBox.setColorAt(i, c);
    const rc = ribbonPalette[(rng() * ribbonPalette.length) | 0];
    gRibA.setColorAt(i, rc); gRibB.setColorAt(i, rc);
  }
  makeSet([gBox, gRibA, gRibB], B_GIFT, fromGround, 0.45, 0.95);

  // 彩球
  const bBall = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14),
    new THREE.MeshPhongMaterial({ shininess: 120, specular: new THREE.Color('#ffffff') }), B_BALL);
  const ballVivid = ['#ff4d4d', '#ffd45a', '#4d9bff', '#ff7ac0', '#ffffff', '#c8d3dc', '#46d38a'].map(C);
  for (let i = 0; i < B_BALL; i++) bBall.setColorAt(i, ballVivid[(rng() * ballVivid.length) | 0]);
  makeSet([bBall], B_BALL, fromTree(0.4), 0.2, 0.5);

  // 星星
  const bStar = new THREE.InstancedMesh(starGeo, new THREE.MeshPhongMaterial({ shininess: 80, emissive: new THREE.Color('#554400') }), B_STAR);
  const starCols = ['#ffd45a', '#fff2b0', '#ffb3d9', '#bfe8ff'].map(C);
  for (let i = 0; i < B_STAR; i++) bStar.setColorAt(i, starCols[(rng() * starCols.length) | 0]);
  makeSet([bStar], B_STAR, fromTree(0.5), 0.35, 0.75);

  // 雪花（贴图点精灵）
  const snowPos = new Float32Array(B_SNOW * 3);
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowCol = new Float32Array(B_SNOW * 3);
  const snowPal = ['#ffffff', '#ffffff', '#cfeaff', '#ffe6f2'].map(C);
  for (let i = 0; i < B_SNOW; i++) { const c = snowPal[(rng() * snowPal.length) | 0]; snowCol.set([c.r, c.g, c.b], i * 3); }
  snowGeo.setAttribute('color', new THREE.BufferAttribute(snowCol, 3));
  const snowMat = new THREE.PointsMaterial({
    map: snowflakeTexture(), size: 0.75, sizeAttenuation: true, vertexColors: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const snowPts = new THREE.Points(snowGeo, snowMat);
  snowPts.frustumCulled = false;
  const snowSet = makeSet([], B_SNOW, fromTree(0.9), 1, 1);
  burst.add(snowPts);

  function updateBurst(time, e) {
    const ee = e * e * (3 - 2 * e);
    const grow = smooth(e / 0.35);
    for (const S of sets) {
      if (S === snowSet) {
        for (let i = 0; i < S.n; i++) {
          const ph = S.ph[i];
          for (let k = 0; k < 3; k++) {
            const j = i * 3 + k;
            snowPos[j] = S.tp[j] + (S.sp[j] - S.tp[j]) * ee + Math.sin(time * 0.5 + ph + k * 2) * 0.35 * ee;
          }
          snowPos[i * 3 + 1] += Math.sin(time * 0.9 + ph * 3) * 0.12 * ee;
        }
        snowGeo.attributes.position.needsUpdate = true;
        snowMat.opacity = grow;
        continue;
      }
      for (let i = 0; i < S.n; i++) {
        const ph = S.ph[i], j = i * 3;
        dummy.position.set(
          S.tp[j] + (S.sp[j] - S.tp[j]) * ee + Math.sin(time * 0.5 + ph) * 0.35 * ee,
          S.tp[j + 1] + (S.sp[j + 1] - S.tp[j + 1]) * ee + Math.cos(time * 0.6 + ph * 2) * 0.3 * ee,
          S.tp[j + 2] + (S.sp[j + 2] - S.tp[j + 2]) * ee + Math.sin(time * 0.4 + ph * 3) * 0.35 * ee
        );
        dummy.rotation.set(time * S.rs[j] + ph, time * S.rs[j + 1], time * S.rs[j + 2]);
        dummy.scale.setScalar(S.sc[i] * grow);
        dummy.updateMatrix();
        for (const m of S.meshes) m.setMatrixAt(i, dummy.matrix);
      }
      for (const m of S.meshes) m.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- 11. 灯光 ----------
  const warm = new THREE.PointLight('#ffcf8a', 8, 18, 1.6);
  warm.position.set(0, H * 0.4, R * 0.9);
  group.add(warm);
  group.add(new THREE.AmbientLight('#9fb0d8', 0.9));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(6, 12, 9);
  group.add(sun);

  // ---------- 更新 / 控制 ----------
  const vv = new THREE.Vector2();
  let target = 0, lastT = 0;

  function update(time, renderer, camera) {
    const dt = Math.min(0.1, Math.max(0, time - lastT));
    lastT = time;
    U.uTime.value = time;
    if (renderer && camera) {
      renderer.getDrawingBufferSize(vv);
      U.uScale.value = vv.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    }
    U.uScatter.value += (target - U.uScatter.value) * Math.min(1, dt * 2.2);
    if (Math.abs(target - U.uScatter.value) < 0.002) U.uScatter.value = target;
    const s = U.uScatter.value;
    const k = 1 - Math.min(1, s * 1.6);
    ballMat.opacity = k;
    balls.visible = k > 0.02;
    gifts.visible = trunk.visible = star.visible = k > 0.02;
    mats[0].depthWrite = s < 0.05; // 枝叶散开后不再写深度，避免遮挡
    halo.material.opacity = (0.75 + 0.25 * Math.sin(time * 1.6)) * (0.4 + 0.6 * k);
    star.rotation.y = time * 0.8;
    star.scale.setScalar(1 + 0.04 * Math.sin(time * 2));
    burst.visible = s > 0.004;
    if (burst.visible) updateBurst(time, s);
  }

  return {
    group, update,
    scatterTo: (v) => { target = v; },
    toggleScatter: () => { target = target > 0.5 ? 0 : 1; },
    uniforms: U,
  };
}

// =====================================================================
//  以下是：极光 / 雪山 / 圣诞老人骑驯鹿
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
// 极光：天空后方的一圈弧形幕布，用着色器画出飘动的丝带光幕
//   const aurora = createAurora(THREE); scene.add(aurora.mesh);
//   每帧：aurora.update(time)
// ---------------------------------------------------------------------
export function createAurora(THREE, opts = {}) {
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
// 雪山：3 层（远/中/近）3D 起伏山脊 + 雪线 + 山脚薄雾 + 雪地闪光
//   const mountains = createMountains(THREE); scene.add(mountains.group);
//   每帧：mountains.update(time)
// ---------------------------------------------------------------------
export function createMountains(THREE, opts = {}) {
  const group = new THREE.Group();
  const W = 280, N = 260, K = 9;
  const layerDefs = [
    { z: -46, amp: 17, base: 3, rock: '#34478a', snow: '#c3d4f5', snowLine: 0.55, seed: 11, freq: 0.035 },
    { z: -35, amp: 14, base: 2, rock: '#1f3068', snow: '#d4e2fb', snowLine: 0.55, seed: 23, freq: 0.045 },
    { z: -26, amp: 10, base: 1, rock: '#121d4a', snow: '#e6f0ff', snowLine: 0.5, seed: 37, freq: 0.06 },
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
      let v = 0, a = 1, f = def.freq * 6, tot = 0;
      for (let o = 0; o < 4; o++) {
        const n = 1 - Math.abs(2 * n1(x * f + o * 17.3) - 1);
        v += a * Math.pow(n, 1.6); tot += a; a *= 0.5; f *= 2.1;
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
        if (sn > 0.5) c.lerp(tint, 0.12);              // 雪面染一点极光的青绿
        c.lerp(haze, Math.pow(k / K, 1.4) * 0.7);      // 山脚渐隐到夜色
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

  // 山脚薄雾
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

  // 雪地闪光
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
// 圣诞老人骑驯鹿：4 只驯鹿（带细腿和分叉鹿角，领头鲁道夫红鼻子）+ 红雪橇 + 圣诞老人
//   const santa = createSanta(THREE, { scale: 1.3, y: 13, z: -10, halfWidth: 30 });
//   scene.add(santa.group);
//   每帧：santa.update(time)      "圣诞老人"按钮：santa.fly()
//   默认每 22 秒自动飞一次，飞行 14 秒
// ---------------------------------------------------------------------
export function createSanta(THREE, opts = {}) {
  const S = opts.scale ?? 1.3;
  const duration = opts.duration ?? 14;
  const interval = opts.interval ?? 22;
  const baseY = opts.y ?? 13, baseZ = opts.z ?? -10, halfW = opts.halfWidth ?? 30;

  const group = new THREE.Group();
  const root = new THREE.Group(); root.visible = false;
  const team = new THREE.Group(); team.scale.setScalar(S);
  root.add(team); group.add(root);

  const mat = (hex, extra = {}) => new THREE.MeshPhongMaterial({
    color: hex, emissive: new THREE.Color(hex).multiplyScalar(0.3), shininess: 35, ...extra,
  });
  const goldMat = new THREE.MeshBasicMaterial({ color: '#ffd45a' });
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };
  const sph = (r) => new THREE.SphereGeometry(r, 16, 12);
  const tube = (pts, r, m, seg = 24) =>
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 6, false), m);

  // ---------- 驯鹿 ----------
  const deerList = [];
  function makeReindeer(rudolph, offset) {
    const g = new THREE.Group();
    const brown = mat('#8b5a2b'), dark = mat('#4a2f17'), cream = mat('#ecdcb8'), antlerM = mat('#cdb88e');
    const body = mesh(new THREE.CapsuleGeometry(0.3, 0.95, 6, 14), brown, 0, 0.95, 0);
    body.rotation.z = Math.PI / 2; body.scale.set(1, 1, 0.88);
    g.add(body);
    const chest = mesh(sph(1), cream, 0.58, 0.82, 0); chest.scale.set(0.3, 0.3, 0.25); g.add(chest);
    const neck = mesh(new THREE.CapsuleGeometry(0.14, 0.5, 6, 10), brown, 0.78, 1.35, 0);
    neck.rotation.z = -0.75; g.add(neck);
    g.add(mesh(sph(0.1), cream, 0.88, 1.28, 0)); // 脖子前的白毛

    // 头
    const head = new THREE.Group(); head.position.set(1.1, 1.68, 0); g.add(head);
    const skull = mesh(sph(0.19), brown); skull.scale.set(1.15, 1, 0.9); head.add(skull);
    const snout = mesh(new THREE.CapsuleGeometry(0.09, 0.14, 6, 10), brown, 0.24, -0.07, 0);
    snout.rotation.z = -Math.PI / 2 - 0.25; head.add(snout);
    let noseGlow = null;
    if (rudolph) {
      head.add(mesh(sph(0.075), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }), 0.4, -0.12, 0));
      noseGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: _glowTex(THREE, [[0, 'rgba(255,90,90,1)'], [0.35, 'rgba(255,40,40,0.55)'], [1, 'rgba(255,0,0,0)']]),
        blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      }));
      noseGlow.position.set(0.4, -0.12, 0); noseGlow.scale.setScalar(0.85); head.add(noseGlow);
    } else {
      head.add(mesh(sph(0.055), mat('#2a1a10'), 0.4, -0.12, 0));
    }
    [-1, 1].forEach((s) => {
      head.add(mesh(sph(0.03), new THREE.MeshBasicMaterial({ color: '#111111' }), 0.1, 0.06, s * 0.15));
      const ear = mesh(new THREE.ConeGeometry(0.07, 0.24, 8), brown, -0.06, 0.16, s * 0.2);
      ear.rotation.x = s * 0.95; head.add(ear);
      // 分叉鹿角
      const main = [[-0.05, 0.15, s * 0.08], [-0.12, 0.42, s * 0.14], [-0.28, 0.68, s * 0.2], [-0.38, 0.98, s * 0.22]];
      head.add(tube(main, 0.03, antlerM, 20));
      const curve = new THREE.CatmullRomCurve3(main.map((p) => new THREE.Vector3(...p)));
      [0.3, 0.55, 0.8].forEach((t, bi) => {
        const p = curve.getPoint(t);
        const len = 0.28 - bi * 0.04;
        head.add(tube([[p.x, p.y, p.z], [p.x + len * 0.45, p.y + len * 0.5, p.z + s * 0.03], [p.x + len, p.y + len * 0.95, p.z + s * 0.05]], 0.02, antlerM, 8));
      });
    });

    // 腿（两段，奔跑摆动）
    const legs = [];
    [[0.55, 0.15], [0.55, -0.15], [-0.55, 0.15], [-0.55, -0.15]].forEach(([x, z], li) => {
      const top = new THREE.Group(); top.position.set(x, 0.85, z); g.add(top);
      top.add(mesh(new THREE.CapsuleGeometry(0.07, 0.38, 5, 8), brown, 0, -0.27, 0));
      const knee = new THREE.Group(); knee.position.set(0, -0.5, 0); top.add(knee);
      knee.add(mesh(new THREE.CapsuleGeometry(0.05, 0.36, 5, 8), brown, 0, -0.25, 0));
      knee.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), dark, 0, -0.5, 0));
      legs.push({ top, knee, front: x > 0, side: li % 2 });
    });
    g.add(mesh(sph(0.1), cream, -0.82, 1.05, 0)); // 尾巴

    deerList.push({ g, legs, noseGlow, offset });
    return g;
  }

  const slots = [
    { x: 6.4, z: -0.65, rud: true }, { x: 6.4, z: 0.65 },
    { x: 3.5, z: -0.65 }, { x: 3.5, z: 0.65 },
  ];
  slots.forEach((s, i) => {
    const d = makeReindeer(!!s.rud, i * 0.9);
    d.position.set(s.x, 0.1, s.z);
    team.add(d);
  });

  // ---------- 雪橇 ----------
  const sh = new THREE.Shape();
  sh.moveTo(-1.0, 0.15);
  sh.lineTo(-1.08, 0.95);
  sh.quadraticCurveTo(-0.6, 0.8, -0.1, 0.68);
  sh.lineTo(0.75, 0.68);
  sh.quadraticCurveTo(1.15, 0.7, 1.2, 1.15);
  sh.quadraticCurveTo(0.95, 0.95, 0.85, 0.55);
  sh.quadraticCurveTo(0.7, 0.12, 0.2, 0.1);
  sh.closePath();
  const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  sg.translate(0, 0, -0.4);
  team.add(new THREE.Mesh(sg, mat('#c0262d', { shininess: 70 })));
  [-1, 1].forEach((s) => {
    team.add(tube([[-1.1, 0.97, s * 0.46], [-0.1, 0.73, s * 0.46], [0.75, 0.73, s * 0.46], [1.22, 1.18, s * 0.46]], 0.035, goldMat, 24));
    team.add(tube([[-1.1, -0.28, s * 0.36], [0, -0.3, s * 0.36], [1.0, -0.3, s * 0.36], [1.5, -0.12, s * 0.36], [1.55, 0.28, s * 0.36]], 0.055, goldMat, 30));
    [-0.6, 0.35].forEach((px) => team.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), goldMat, px, -0.08, s * 0.36)));
  });
  // 礼物袋 + 露出来的礼物
  const sack = mesh(sph(0.5), mat('#8a5a2b'), -0.72, 1.05, 0); sack.scale.set(1, 1.1, 0.95); team.add(sack);
  team.add(mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 16), goldMat, -0.72, 1.6, 0)).rotation.x = Math.PI / 2;
  [['#ff4d4d', -0.55, 1.78, 0.12], ['#4d9bff', -0.8, 1.72, -0.1], ['#46d38a', -0.68, 1.9, 0.0]].forEach(([c, x, y, z], i) => {
    const b = mesh(new THREE.BoxGeometry(0.28, 0.24, 0.26), mat(c), x, y, z);
    b.rotation.set(0.2 * i, 0.5 * i, 0.15); team.add(b);
  });

  // ---------- 圣诞老人 ----------
  const santa = new THREE.Group(); santa.position.set(0.1, 0.75, 0); santa.scale.setScalar(1.22); team.add(santa);
  const red = mat('#d8232a'), white = mat('#ffffff'), skin = mat('#f2c0a0');
  const torso = mesh(new THREE.CapsuleGeometry(0.26, 0.3, 6, 12), red, 0, 0.45, 0); torso.scale.set(1, 1, 0.95); santa.add(torso);
  const furCollar = mesh(new THREE.TorusGeometry(0.2, 0.055, 8, 18), white, 0.02, 0.78, 0); furCollar.rotation.x = Math.PI / 2; santa.add(furCollar);
  santa.add(mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 16), mat('#1a1a1a'), 0, 0.3, 0));
  santa.add(mesh(new THREE.BoxGeometry(0.06, 0.1, 0.1), goldMat, 0.27, 0.3, 0));
  santa.add(mesh(sph(0.17), skin, 0.05, 0.98, 0));
  const beard = mesh(sph(0.15), white, 0.1, 0.87, 0); beard.scale.set(0.9, 1.25, 1.05); santa.add(beard);
  [-1, 1].forEach((s) => {
    santa.add(mesh(sph(0.055), white, 0.18, 0.96, s * 0.05));
    santa.add(mesh(sph(0.02), new THREE.MeshBasicMaterial({ color: '#111' }), 0.18, 1.03, s * 0.065));
    santa.add(mesh(sph(0.03), mat('#ff9aa0'), 0.17, 0.99, s * 0.11));
  });
  santa.add(mesh(sph(0.035), mat('#ff9a8a'), 0.215, 0.995, 0));
  const hat = mesh(new THREE.ConeGeometry(0.19, 0.42, 16), red, -0.02, 1.2, 0); hat.rotation.z = 0.5; santa.add(hat);
  santa.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 16), white, 0.03, 1.07, 0));
  santa.add(mesh(sph(0.07), white, -0.14, 1.4, 0));
  // 右手拉缰绳，左手挥手（带白袖口）
  const rArm = new THREE.Group(); rArm.position.set(0.05, 0.75, 0.27); rArm.rotation.z = -1.7; santa.add(rArm);
  rArm.add(mesh(new THREE.CapsuleGeometry(0.06, 0.3, 5, 8), red, 0, 0.2, 0));
  rArm.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10), white, 0, 0.35, 0));
  rArm.add(mesh(sph(0.07), red, 0, 0.43, 0));
  const wArm = new THREE.Group(); wArm.position.set(0.05, 0.78, -0.27); santa.add(wArm);
  wArm.add(mesh(new THREE.CapsuleGeometry(0.06, 0.3, 5, 8), red, 0, 0.2, 0));
  wArm.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10), white, 0, 0.35, 0));
  wArm.add(mesh(sph(0.07), red, 0, 0.43, 0));
  const sleighWarmLight = new THREE.PointLight('#ffd47a', 4.0, 18);
  sleighWarmLight.position.set(2.2, 2.5, 2.5);
  team.add(sleighWarmLight);

  // 缰绳
  [-0.65, 0.65].forEach((z) => {
    team.add(tube([[0.55, 1.46, 0.27], [3.5, 1.3, z * 0.7], [7.3, 1.55, z]], 0.014, goldMat, 24));
    team.add(tube([[1.2, 0.85, z * 0.5], [3.9, 1.0, z], [6.8, 1.0, z]], 0.02, goldMat, 24));
  });

  // ---------- 金色拖尾 ----------
  const N = 280;
  const tPos = new Float32Array(N * 3), tCol = new Float32Array(N * 3), tVel = new Float32Array(N * 3), tLife = new Float32Array(N);
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const tMat = new THREE.PointsMaterial({
    map: _glowTex(THREE, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,220,140,0.6)'], [1, 'rgba(255,200,100,0)']]),
    size: 0.9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const trail = new THREE.Points(tGeo, tMat); trail.frustumCulled = false;
  group.add(trail);
  let cursor = 0;
  const tmpV = new THREE.Vector3();
  function emit() {
    team.localToWorld(tmpV.set(-1.4, 0.9, 0));
    const i = cursor; cursor = (cursor + 1) % N;
    tPos[i * 3] = tmpV.x + (Math.random() - 0.5) * 0.3;
    tPos[i * 3 + 1] = tmpV.y + (Math.random() - 0.5) * 0.3;
    tPos[i * 3 + 2] = tmpV.z + (Math.random() - 0.5) * 0.3;
    tVel[i * 3] = -0.3 - Math.random() * 0.6; tVel[i * 3 + 1] = (Math.random() - 0.5) * 0.6; tVel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
    tLife[i] = 1;
  }
  function stepTrail(dt) {
    for (let i = 0; i < N; i++) {
      if (tLife[i] > 0) {
        tLife[i] = Math.max(0, tLife[i] - dt * 0.5);
        tPos[i * 3] += tVel[i * 3] * dt; tPos[i * 3 + 1] += tVel[i * 3 + 1] * dt - 0.2 * dt; tPos[i * 3 + 2] += tVel[i * 3 + 2] * dt;
        const l = Math.pow(tLife[i], 1.5);
        tCol[i * 3] = l; tCol[i * 3 + 1] = 0.82 * l; tCol[i * 3 + 2] = 0.4 * l;
      } else { tCol[i * 3] = tCol[i * 3 + 1] = tCol[i * 3 + 2] = 0; }
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.color.needsUpdate = true;
  }

  // ---------- 飞行控制 ----------
  const pathAt = (u) => [-halfW + 2 * halfW * u, baseY + Math.sin(u * Math.PI * 2 * 1.2 + 0.5) * 2.2, baseZ];
  let flying = false, startT = 0, nextAt = opts.firstAt ?? 3, pending = false, lastT = 0, emitAcc = 0;

  function update(time) {
    const dt = Math.min(0.1, Math.max(0, time - lastT)); lastT = time;
    if (pending || (!flying && time >= nextAt)) { pending = false; flying = true; startT = time; root.visible = true; }
    if (flying) {
      const u = (time - startT) / duration;
      if (u >= 1) { flying = false; root.visible = false; nextAt = time + interval; }
      else {
        const p = pathAt(u), p2 = pathAt(Math.min(1, u + 0.01));
        root.position.set(p[0], p[1], p[2]);
        root.rotation.z = Math.atan2(p2[1] - p[1], p2[0] - p[0]) * 0.8;
        root.rotation.x = Math.sin(u * 9) * 0.05;
        // 奔跑动画
        deerList.forEach((d) => {
          const ph = time * 7 + d.offset;
          d.g.position.y = 0.1 + Math.sin(ph * 2) * 0.07;
          d.g.rotation.z = Math.sin(ph) * 0.05;
          d.legs.forEach((l) => {
            const pp = ph + (l.front ? 0 : 1.6) + l.side * 0.5;
            l.top.rotation.z = Math.sin(pp) * (l.front ? 0.8 : 0.7) + (l.front ? 0.25 : -0.3);
            l.knee.rotation.z = -Math.max(0, -Math.sin(pp + 1.2)) * 1.0;
          });
          if (d.noseGlow) d.noseGlow.scale.setScalar(0.8 + 0.15 * Math.sin(time * 5));
        });
        wArm.rotation.z = -0.5 + Math.sin(time * 6) * 0.35;
        team.position.y = Math.sin(time * 2.2) * 0.12;
        emitAcc += dt * 110;
        while (emitAcc >= 1) { emit(); emitAcc -= 1; }
      }
    }
    stepTrail(dt);
  }

  return {
    group, update,
    fly: () => { pending = true; },
  };
}
