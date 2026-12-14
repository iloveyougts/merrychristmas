// particleTree.js  —  粒子圣诞树（Three.js r152 或更新）
// 用法：
//   import { createParticleTree } from './particleTree.js';
//   const tree = createParticleTree(THREE, { height: 9, radius: 3.4, groundY: 0 });
//   scene.add(tree.group);
//   // 每一帧：
//   tree.update(clock.getElapsedTime(), renderer, camera);
//   // "星空散开"按钮：
//   tree.toggleScatter();   // 或 tree.scatterTo(1) 散开 / tree.scatterTo(0) 聚拢

export function createParticleTree(THREE, opts = {}) {
  const H = opts.height ?? 9;
  const R = opts.radius ?? 3.4;
  const Y0 = 0.9; // 枝叶起点（下面是树干）
  const mobile = opts.mobile ?? (typeof innerWidth !== 'undefined' && innerWidth < 800);
  const q = mobile ? 0.5 : 1;

  const COUNT_FOLIAGE = Math.floor(44000 * q);
  const COUNT_GLITTER = Math.floor(7000 * q);
  const COUNT_BULBS = Math.floor(1500 * q);
  const COUNT_GARLAND = Math.floor(2600 * q);
  const COUNT_BALLS = mobile ? 50 : 90;
  const GIFTS = mobile ? 12 : 20;

  const group = new THREE.Group();
  group.position.y = opts.groundY ?? 0;

  // ---------- 工具 ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(20261225);
  const C = (hex) => new THREE.Color(hex); // 自动转线性空间，配合 colorspace_fragment 颜色才准

  function glowTexture(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([p, col]) => gr.addColorStop(p, col));
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  // ---------- 层叠树形 ----------
  const LAYERS = 8;
  const layers = [];
  let wsum = 0;
  for (let i = 0; i < LAYERS; i++) {
    const f = i / LAYERS;
    const L = {
      i,
      yb: Y0 + (H - Y0) * 0.88 * f,
      lh: (H - Y0) * (0.88 / LAYERS) * 2.1,
      rb: R * (1 - 0.86 * f),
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

  // 在枝叶表面（或内部）取一个点；s: 0=枝尖 1=中心
  function sampleFoliage(allowInner = true, maxS = 1) {
    const L = pickLayer();
    let s = (1 - Math.sqrt(rng())) * maxS;
    const th = rng() * Math.PI * 2;
    const scallop =
      1 + 0.16 * Math.sin(th * (10 + L.i * 1.3) + L.i * 2.1) + 0.08 * Math.sin(th * 23 + L.i);
    let r = L.rb * (1 - s) * scallop;
    let y = L.yb + L.lh * Math.pow(s, 0.9) - 0.12 * L.rb * Math.pow(1 - s, 3);
    const thick = (rng() - 0.5) * 0.35 * (0.4 + (1 - s));
    r += thick * 0.9;
    y += thick * 0.5;
    if (rng() < 0.1) r += rng() * 0.35 * (1 - s); // 枝尖毛刺
    let inner = false;
    if (allowInner && rng() < 0.22) {
      inner = true;
      r *= Math.sqrt(rng());
      y -= rng() * L.lh * 0.5;
    }
    r = Math.max(r, 0.02);
    return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, s, inner, th };
  }

  const envR = (y) => Math.max(0.15, R * (1 - 0.977 * (y - Y0) / (H - Y0)));

  // ---------- 粒子材质（共用 uniforms） ----------
  const U = {
    uTime: { value: 0 },
    uScatter: { value: 0 },
    uScale: { value: 800 },
  };

  const VERT = `
    attribute vec3 aScatter; attribute vec3 aColor; attribute float aSize; attribute float aPhase;
    uniform float uTime, uScatter, uScale, uMode;
    varying vec3 vColor; varying float vGain;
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
      vGain = g; vColor = aColor;
      float k = (uMode>1.5) ? (.4+.9*g) : 1.0;
      gl_PointSize = max(aSize*uScale/(-mv.z)*k, 1.5);
      gl_Position = projectionMatrix*mv;
    }`;

  const FRAG = `
    uniform float uMode; varying vec3 vColor; varying float vGain;
    void main(){
      vec2 qv = gl_PointCoord-.5; float d = length(qv);
      if(d>.5) discard;
      if(uMode<.5){
        float shade = .72+.28*smoothstep(.5,.15,d);
        gl_FragColor = vec4(vColor*vGain*shade, 1.0);
      } else {
        float glow = pow(1.0-d*2.0, 2.0);
        float core = smoothstep(.16,0.0,d);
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
      transparent: additive,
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
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const o = gen(i, tmp); // {x,y,z,color,size}
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      col[i * 3] = o.c.r; col[i * 3 + 1] = o.c.g; col[i * 3 + 2] = o.c.b;
      size[i] = o.size;
      ph[i] = rng();
      // 散开后的星空位置：球壳 + 整体上抬
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, rr = 7 + rng() * 14;
      const sq = Math.sqrt(1 - u * u);
      sca[i * 3] = Math.cos(a) * sq * rr;
      sca[i * 3 + 1] = u * rr * 0.7 + H * 0.55;
      sca[i * 3 + 2] = Math.sin(a) * sq * rr;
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

  // ---------- 1. 枝叶（绿色、浓密、实心） ----------
  const cDeep = C('#0b4a22'), cMid = C('#17803a'), cLight = C('#52c94a'), cFrost = C('#e8fff0');
  const foliage = buildPoints(COUNT_FOLIAGE, (i, tmp) => {
    const p = sampleFoliage(true);
    const tip = 1 - p.s;
    let t = tip * 0.9 + rng() * 0.35;
    if (p.inner) t *= 0.3;
    const c = new THREE.Color().copy(cDeep).lerp(cMid, Math.min(t, 1));
    if (rng() < 0.12) c.lerp(cLight, 0.5 + rng() * 0.5);
    if (rng() < 0.03) c.copy(cFrost);
    return { x: p.x, y: p.y, z: p.z, c, size: 0.075 + rng() * 0.06 };
  }, 0);
  group.add(foliage);

  // ---------- 2. 闪粉（白/金/粉/冰蓝，尖锐闪烁） ----------
  const glitterCols = ['#ffffff', '#fff1b8', '#ffc2e6', '#bfe8ff'].map(C);
  const glitter = buildPoints(COUNT_GLITTER, () => {
    const p = sampleFoliage(false, 0.7);
    const f = 1.05;
    return {
      x: p.x * f, y: p.y, z: p.z * f,
      c: glitterCols[(rng() * glitterCols.length) | 0],
      size: 0.1 + rng() * 0.1,
    };
  }, 2);
  group.add(glitter);

  // ---------- 3. 彩灯泡（暖黄/红/粉/蓝/白，柔和呼吸） ----------
  const bulbCols = ['#ffd24d', '#ff4a4a', '#ff8ad0', '#5aa9ff', '#ffffff', '#ffb03a'].map(C);
  const bulbs = buildPoints(COUNT_BULBS, () => {
    const p = sampleFoliage(false, 0.55);
    const f = 1.04;
    return {
      x: p.x * f, y: p.y, z: p.z * f,
      c: bulbCols[(rng() * bulbCols.length) | 0],
      size: 0.2 + rng() * 0.16,
    };
  }, 1);
  group.add(bulbs);

  // ---------- 4. 缠绕灯带（银 + 金，两条螺旋） ----------
  function garland(turns, phase, colorHex, n, size) {
    const base = C(colorHex);
    return buildPoints(n, (i) => {
      const u = i / n;
      const y0 = Y0 + 0.5 + u * (H - Y0 - 1.3);
      const th = phase + u * turns * Math.PI * 2;
      const swag = Math.sin(th * 4) * 0.22; // 下垂的弧度
      const y = y0 + swag;
      const r = envR(y) * 0.88 + 0.12 + (rng() - 0.5) * 0.08;
      const c = base.clone().multiplyScalar(0.8 + rng() * 0.4);
      return {
        x: Math.cos(th) * r + (rng() - 0.5) * 0.04,
        y: y + (rng() - 0.5) * 0.04,
        z: Math.sin(th) * r + (rng() - 0.5) * 0.04,
        c, size: size * (0.7 + rng() * 0.6),
      };
    }, 1);
  }
  group.add(garland(7, 0.0, '#e6f2ff', COUNT_GARLAND, 0.14));
  group.add(garland(6, Math.PI, '#ffd36a', COUNT_GARLAND, 0.14));

  // ---------- 5. 立体装饰球 ----------
  const ballGeo = new THREE.SphereGeometry(1, 20, 14);
  const ballMat = new THREE.MeshStandardMaterial({
    metalness: 0.55, roughness: 0.22, transparent: true,
    emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.18,
  });
  const balls = new THREE.InstancedMesh(ballGeo, ballMat, COUNT_BALLS);
  const ballPalette = ['#d62828', '#f2b632', '#c8d3dc', '#2b6fd6', '#e04a8a'].map(C);
  const m4 = new THREE.Matrix4(), qd = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (let i = 0; i < COUNT_BALLS; i++) {
    const p = sampleFoliage(false, 0.2);
    const r = 0.1 + rng() * 0.09;
    m4.compose(new THREE.Vector3(p.x * 1.06, p.y - r * 0.6, p.z * 1.06), qd, sc.set(r, r, r));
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

  // ---------- 7. 树顶金星 + 光晕 ----------
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const rad = i % 2 === 0 ? 0.62 : 0.27;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y);
  }
  shape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2,
  });
  starGeo.center();
  const star = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: '#ffd45a' }));
  star.position.y = H + 0.45;
  group.add(star);

  const haloTex = glowTexture([[0, 'rgba(255,230,150,1)'], [0.3, 'rgba(255,200,90,0.5)'], [1, 'rgba(255,200,90,0)']]);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  halo.position.copy(star.position);
  halo.scale.setScalar(4.2);
  group.add(halo);

  // ---------- 8. 脚下暖光斑 ----------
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

  // ---------- 9. 礼物盒 ----------
  const giftCols = ['#c0262d', '#1f8a4c', '#e0a82e', '#2c5fb8', '#f2f2f2', '#7a3fb0'];
  const ribCols = ['#ffd45a', '#f2f2f2', '#c0262d', '#ffd45a', '#c0262d', '#ffd45a'];
  const gifts = new THREE.Group();
  for (let i = 0; i < GIFTS; i++) {
    const w = 0.5 + rng() * 0.45, h = 0.4 + rng() * 0.45, d = 0.5 + rng() * 0.45;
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
    const dist = 2.0 + rng() * 3.3;
    g.position.set(Math.cos(a) * dist, h / 2, Math.sin(a) * dist);
    g.rotation.y = rng() * Math.PI;
    gifts.add(g);
  }
  group.add(gifts);

  // ---------- 10. 树内暖光（让装饰球和礼物有高光） ----------
  const warm = new THREE.PointLight('#ffcf8a', 8, 16, 1.6);
  warm.position.set(0, H * 0.4, R * 0.9);
  group.add(warm);
  group.add(new THREE.AmbientLight('#8aa0d0', 0.5));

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
    const k = 1 - Math.min(1, U.uScatter.value * 1.6);
    ballMat.opacity = k;
    balls.visible = k > 0.02;
    gifts.visible = trunk.visible = star.visible = k > 0.02;
    halo.material.opacity = (0.75 + 0.25 * Math.sin(time * 1.6)) * (0.4 + 0.6 * k);
    star.rotation.y = time * 0.8;
    star.scale.setScalar(1 + 0.04 * Math.sin(time * 2));
  }

  return {
    group,
    update,
    scatterTo: (v) => { target = v; },
    toggleScatter: () => { target = target > 0.5 ? 0 : 1; },
    uniforms: U,
  };
}
