(function () {
  const PHOTO_CAPTIONS = [
    "我们的美好回忆 · Merry Christmas",
    "镜子里的涂鸦与笑脸 · Our Mirror Moment",
    "可可爱爱的搞怪瞬间 · Funny Vibe",
    "小芷萱与软萌兔兔 · Sweet & Cute",
    "蓝色海底世界前的背影 · Aquarium Dream",
    "白色连衣裙与冰淇淋 · Sweet Time",
    "和你在一起的每一天 · Us Together"
  ];

  const container = document.getElementById("canvas-container");
  const photoStrip = document.getElementById("photo-strip");
  const focusBar = document.getElementById("photo-focus-bar");
  const focusCounter = document.getElementById("focus-counter");
  const focusCaption = document.getElementById("focus-caption");
  const btnMode = document.getElementById("btn-mode");
  const modeIcon = document.getElementById("mode-icon");
  const modeLabel = document.getElementById("mode-label");
  const btnAutoRotate = document.getElementById("btn-auto-rotate");

  // Scene, Camera, Renderer (fov 50, pos (0, 6.5, 19), target (0, 5.2, 0))
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#050919");
  scene.fog = new THREE.FogExp2(0x050919, 0.012);

  const camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    240
  );
  const lookTarget = new THREE.Vector3(0, 6.2, 0);
  camera.position.set(0, 7.4, 23);
  camera.lookAt(lookTarget);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance"
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  // Procedural Environment Map for metallic golden bells & gift boxes
  (function setupEnvMap() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color("#0b132b");
    const addPanel = (color, pos, scale, rotY = 0, rotX = 0) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(scale[0], scale[1]),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.y = rotY;
      m.rotation.x = rotX;
      envScene.add(m);
    };
    addPanel("#ffd9a0", [0, 5, 9], [10, 6]);
    addPanel("#8fb4ff", [-8, 3, -6], [6, 4], Math.PI / 3, 0);
    addPanel("#fff4e0", [0, 9, 0], [8, 8], 0, Math.PI / 2);
    addPanel("#38507a", [0, -6, 0], [10, 10], 0, -Math.PI / 2);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  })();

  // ==========================================
  // 1. Add christmasScene Modules (Sky + Meteors + Aurora + 3D Snow Mountains + Snow Ground + Snowfall + Tree)
  // ==========================================
  const sky = window.createShootingStars(THREE);
  const aurora = window.createAurora(THREE);
  const mountains = window.createMountains(THREE);
  const snowGround = window.createSnowGround(THREE);
  const snowfall = window.createSnowfall(THREE);
  const tree = window.createParticleTree(THREE, { height: 12.2, radius: 4.4, groundY: 0 });

  scene.add(sky.group);
  scene.add(aurora.mesh);
  scene.add(mountains.group);
  scene.add(snowGround.group);
  scene.add(snowfall.points);
  scene.add(tree.group);

  // ==========================================
  // 2. Interactive 3D Photo Memory Frames
  // ==========================================
  function createSoftDotTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.28, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.65, "rgba(180,235,255,0.22)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  const softDotTex = createSoftDotTexture();

  const photoOrbitGroup = new THREE.Group();
  scene.add(photoOrbitGroup);

  const photoFrames = [];
  const photoMeshesForRaycast = [];
  const rawPhotos = window.MEMORY_PHOTOS || [];

  rawPhotos.forEach((item, idx) => {
    const group = new THREE.Group();
    const img = new Image();
    img.src = item.dataUrl || item.file;

    const frameH = 1.75;
    const frameW = 1.32;

    const photoMat = new THREE.MeshBasicMaterial({
      color: 0xe6e6e6,
      toneMapped: false,
      side: THREE.DoubleSide
    });
    const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), photoMat);
    photoMesh.userData.photoIndex = idx;

    const borderMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0x60a5fa,
      emissiveIntensity: 0.14,
      roughness: 0.3,
      metalness: 0.8
    });
    const borderMesh = new THREE.Mesh(new THREE.PlaneGeometry(frameW + 0.14, frameH + 0.18), borderMat);
    borderMesh.position.z = -0.02;

    const backGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: softDotTex,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    backGlow.scale.set(2.8, 2.8, 1);
    backGlow.position.z = -0.05;

    group.add(backGlow, borderMesh, photoMesh);

    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      photoMat.map = tex;
      photoMat.needsUpdate = true;

      const aspect = img.width / img.height;
      const newW = Math.min(2.0, Math.max(0.95, frameH * aspect));
      photoMesh.geometry.dispose();
      photoMesh.geometry = new THREE.PlaneGeometry(newW, frameH);
      borderMesh.geometry.dispose();
      borderMesh.geometry = new THREE.PlaneGeometry(newW + 0.14, frameH + 0.18);
    };

    const angle = (idx / rawPhotos.length) * Math.PI * 2;
    const tHeight = 2.4 + (idx / Math.max(1, rawPhotos.length - 1)) * 6.2;
    const tRadius = 7.0 - ((tHeight - 2.4) / 6.2) * 0.8;
    const treeOrbitPos = new THREE.Vector3(
      Math.cos(angle) * tRadius,
      tHeight,
      Math.sin(angle) * tRadius
    );

    const gAngle = angle + 0.45;
    const gRadius = 6.8 + (idx % 2) * 2.4;
    const galaxyPos = new THREE.Vector3(
      Math.cos(gAngle) * gRadius,
      4.5 + ((idx % 3) - 1) * 1.9,
      Math.sin(gAngle) * gRadius
    );

    group.position.copy(treeOrbitPos);
    photoOrbitGroup.add(group);

    photoMeshesForRaycast.push(photoMesh);
    photoFrames.push({
      group,
      photoMesh,
      borderMesh,
      backGlow,
      treePos: treeOrbitPos,
      galaxyPos,
      caption: PHOTO_CAPTIONS[idx] || `Memory #${idx + 1}`
    });

    const thumb = document.createElement("img");
    thumb.src = item.dataUrl || item.file;
    thumb.className = "strip-thumb";
    thumb.alt = PHOTO_CAPTIONS[idx] || `Photo ${idx + 1}`;
    thumb.title = PHOTO_CAPTIONS[idx] || `Photo ${idx + 1}`;
    thumb.addEventListener("click", (e) => {
      e.stopPropagation();
      if (focusedIndex === idx) closePhoto();
      else focusPhoto(idx);
    });
    photoStrip.appendChild(thumb);
  });

  // ==========================================
  // 3. Tree & Photo Orbit (Background stays fixed!), UI & Photo Focus State
  // ==========================================
  let isScattered = false;
  let scatterProgress = 0;
  let autoRotate = true;
  let focusedIndex = -1;
  let focusAnimStart = -10;
  const focusStartPos = new THREE.Vector3();
  const FOCUS_DURATION = 1.2;
  const spinQuat = new THREE.Quaternion();
  const spinAxisY = new THREE.Vector3(0, 1, 0);

  let targetRotY = 0;
  let targetCamZ = 23;
  let handRotVel = 0;
  let handPauseUntil = 0;
  let hoveredPhotoIndex = -1;

  function updateModeBtn() {
    if (isScattered) {
      modeIcon.textContent = "🎄";
      modeLabel.textContent = "聚回圣诞树";
    } else {
      modeIcon.textContent = "✨";
      modeLabel.textContent = "星空散开";
    }
  }

  function setScattered(val) {
    const next = Boolean(val);
    if (next !== isScattered) {
      isScattered = next;
      tree.toggleScatter();
      updateModeBtn();
    }
  }

  function toggleMode() {
    isScattered = !isScattered;
    tree.toggleScatter();
    updateModeBtn();
  }

  function updateStripUI() {
    const thumbs = photoStrip.querySelectorAll(".strip-thumb");
    thumbs.forEach((el, i) => el.classList.toggle("active", i === focusedIndex));
    if (focusedIndex >= 0 && photoFrames[focusedIndex]) {
      focusCounter.textContent = `${focusedIndex + 1} / ${photoFrames.length}`;
      focusCaption.textContent = photoFrames[focusedIndex].caption;
      focusBar.classList.remove("hidden");
    } else {
      focusBar.classList.add("hidden");
    }
  }

  function focusPhoto(idx) {
    if (idx < 0 || idx >= photoFrames.length) return;
    focusedIndex = idx;
    focusStartPos.copy(photoFrames[idx].group.position);
    focusAnimStart = clock.getElapsedTime();
    if (!isScattered) setScattered(true);
    updateStripUI();
  }

  function closePhoto() {
    focusedIndex = -1;
    updateStripUI();
  }

  function nextPhoto() {
    if (!photoFrames.length) return;
    focusPhoto(focusedIndex < 0 ? 0 : (focusedIndex + 1) % photoFrames.length);
  }

  function prevPhoto() {
    if (!photoFrames.length) return;
    focusPhoto(
      focusedIndex < 0
        ? photoFrames.length - 1
        : (focusedIndex - 1 + photoFrames.length) % photoFrames.length
    );
  }

  function focusNearestPhoto() {
    if (!photoFrames.length || focusedIndex >= 0) return;
    if (hoveredPhotoIndex >= 0 && hoveredPhotoIndex < photoFrames.length) {
      focusPhoto(hoveredPhotoIndex);
      return;
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    const tmp = new THREE.Vector3();
    photoFrames.forEach((pf, idx) => {
      pf.group.getWorldPosition(tmp);
      const d = tmp.distanceTo(camera.position);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    focusPhoto(bestIdx);
  }

  function pickPhotoAtScreen(normX, normY) {
    if (!photoFrames.length) {
      hoveredPhotoIndex = -1;
      return -1;
    }
    const ndcX = normX * 2 - 1;
    const ndcY = -(normY * 2 - 1);
    pointerNDC.set(ndcX, ndcY);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(photoMeshesForRaycast, false);
    if (hits.length > 0) {
      hoveredPhotoIndex = hits[0].object.userData.photoIndex;
      return hoveredPhotoIndex;
    }
    // 容错：计算投影屏幕距离，方便手指轻松瞄准
    let bestIdx = -1;
    let bestScreenDist = 0.22;
    const proj = new THREE.Vector3();
    photoFrames.forEach((pf, idx) => {
      pf.group.getWorldPosition(proj);
      proj.project(camera);
      if (proj.z > -1 && proj.z < 1) {
        const d = Math.hypot(proj.x - ndcX, proj.y - ndcY);
        if (d < bestScreenDist) {
          bestScreenDist = d;
          bestIdx = idx;
        }
      }
    });
    hoveredPhotoIndex = bestIdx;
    return hoveredPhotoIndex;
  }

  btnMode.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMode();
  });

  btnAutoRotate.addEventListener("click", (e) => {
    e.stopPropagation();
    autoRotate = !autoRotate;
    btnAutoRotate.classList.toggle("is-on", autoRotate);
  });

  document.getElementById("btn-prev-photo").addEventListener("click", (e) => {
    e.stopPropagation();
    prevPhoto();
  });
  document.getElementById("btn-next-photo").addEventListener("click", (e) => {
    e.stopPropagation();
    nextPhoto();
  });
  document.getElementById("btn-close-photo").addEventListener("click", (e) => {
    e.stopPropagation();
    closePhoto();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePhoto();
    else if (e.key === "ArrowRight") nextPhoto();
    else if (e.key === "ArrowLeft") prevPhoto();
    else if (e.key === " ") {
      e.preventDefault();
      toggleMode();
    }
  });

  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  let isDragging = false;
  let dragMoved = false;
  let prevPointer = { x: 0, y: 0 };
  let lastDragDx = 0;
  let pinchStartDist = 0;
  let pinchStartCamZ = 23;

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && !e.isPrimary) return;
    isDragging = true;
    dragMoved = false;
    lastDragDx = 0;
    prevPointer = { x: e.clientX, y: e.clientY };
  });

  window.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    if (e.pointerType === "touch" && !e.isPrimary) return;
    const dx = e.clientX - prevPointer.x;
    const dy = e.clientY - prevPointer.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) dragMoved = true;
    const sens = e.pointerType === "touch" || window.innerWidth < 800 ? 0.014 : 0.0075;
    targetRotY += dx * sens;
    lastDragDx = dx * sens;
    handPauseUntil = performance.now() + 2000;
    prevPointer = { x: e.clientX, y: e.clientY };
  });

  function endPointerDrag(e) {
    if (!isDragging) return;
    isDragging = false;
    if (Math.abs(lastDragDx) > 0.008) {
      handRotVel = Math.max(-0.14, Math.min(0.14, lastDragDx * 0.75));
    }
    if (!dragMoved && e && typeof e.clientX === "number") {
      pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(photoMeshesForRaycast, false);
      if (hits.length > 0) {
        const hitIdx = hits[0].object.userData.photoIndex;
        if (focusedIndex === hitIdx) closePhoto();
        else focusPhoto(hitIdx);
      } else if (focusedIndex >= 0) {
        closePhoto();
      }
    }
  }

  window.addEventListener("pointerup", endPointerDrag);
  window.addEventListener("pointercancel", () => {
    isDragging = false;
  });

  // 手机双指捏合缩放
  renderer.domElement.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) {
        isDragging = false;
        pinchStartDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        pinchStartCamZ = targetCamZ;
      }
    },
    { passive: true }
  );
  renderer.domElement.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const ratio = pinchStartDist / Math.max(20, dist);
        targetCamZ = Math.max(11, Math.min(30, pinchStartCamZ * ratio));
      }
    },
    { passive: false }
  );

  renderer.domElement.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      targetCamZ = Math.max(11, Math.min(28, targetCamZ + e.deltaY * 0.012));
    },
    { passive: false }
  );

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeBloom();
  });

  // ==========================================
  // 3.5 Lightweight Inline Bloom Post-Processing (matches christmas-tree-main glow)
  // ==========================================
  const dpr = Math.min(window.devicePixelRatio, 2);
  const rtParams = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType };
  let rtMain = new THREE.WebGLRenderTarget(window.innerWidth * dpr, window.innerHeight * dpr, rtParams);
  let rtBloomA = new THREE.WebGLRenderTarget(Math.max(2, (window.innerWidth * dpr) >> 2), Math.max(2, (window.innerHeight * dpr) >> 2), rtParams);
  let rtBloomB = new THREE.WebGLRenderTarget(Math.max(2, (window.innerWidth * dpr) >> 2), Math.max(2, (window.innerHeight * dpr) >> 2), rtParams);

  function resizeBloom() {
    const curDpr = Math.min(window.devicePixelRatio, 2);
    const w = Math.max(2, Math.floor(window.innerWidth * curDpr));
    const h = Math.max(2, Math.floor(window.innerHeight * curDpr));
    rtMain.setSize(w, h);
    rtBloomA.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    rtBloomB.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
  }

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.65 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float w = smoothstep(uThreshold, uThreshold + 0.25, lum);
        gl_FragColor = vec4(c * w, 1.0);
      }
    `,
    depthTest: false, depthWrite: false
  });

  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
      void main(){
        vec4 sum = texture2D(tDiffuse, vUv) * 0.227027;
        sum += texture2D(tDiffuse, vUv + uDir * 1.384615) * 0.316216;
        sum += texture2D(tDiffuse, vUv - uDir * 1.384615) * 0.316216;
        sum += texture2D(tDiffuse, vUv + uDir * 3.230769) * 0.070270;
        sum += texture2D(tDiffuse, vUv - uDir * 3.230769) * 0.070270;
        gl_FragColor = sum;
      }
    `,
    depthTest: false, depthWrite: false
  });

  const compMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, uStrength: { value: 0.72 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform float uStrength; varying vec2 vUv;
      void main(){
        vec3 base = texture2D(tDiffuse, vUv).rgb;
        vec3 bloom = texture2D(tBloom, vUv).rgb;
        gl_FragColor = vec4(base + bloom * uStrength, 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false, depthWrite: false
  });

  const postQuad = new THREE.Mesh(quadGeo, brightMat);
  postScene.add(postQuad);

  function renderWithBloom() {
    renderer.setRenderTarget(rtMain);
    renderer.render(scene, camera);

    postQuad.material = brightMat;
    brightMat.uniforms.tDiffuse.value = rtMain.texture;
    renderer.setRenderTarget(rtBloomA);
    renderer.render(postScene, postCam);

    const texelX = 1.6 / rtBloomA.width;
    const texelY = 1.6 / rtBloomA.height;
    postQuad.material = blurMat;
    for (let i = 0; i < 2; i++) {
      blurMat.uniforms.tDiffuse.value = rtBloomA.texture;
      blurMat.uniforms.uDir.value.set(texelX, 0);
      renderer.setRenderTarget(rtBloomB);
      renderer.render(postScene, postCam);

      blurMat.uniforms.tDiffuse.value = rtBloomB.texture;
      blurMat.uniforms.uDir.value.set(0, texelY);
      renderer.setRenderTarget(rtBloomA);
      renderer.render(postScene, postCam);
    }

    postQuad.material = compMat;
    compMat.uniforms.tDiffuse.value = rtMain.texture;
    compMat.uniforms.tBloom.value = rtBloomA.texture;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  // ==========================================
  // 4. Animation Loop
  // ==========================================
  const clock = new THREE.Clock();
  const tmpVec = new THREE.Vector3();
  const invOrbitQuat = new THREE.Quaternion();

  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    if (Math.abs(handRotVel) > 0.0004) {
      targetRotY += handRotVel;
      handRotVel *= 0.93;
    } else {
      handRotVel = 0;
    }
    if (autoRotate && !isDragging && focusedIndex < 0 && performance.now() > handPauseUntil) {
      targetRotY += 0.003;
    }
    tree.group.rotation.y += (targetRotY - tree.group.rotation.y) * 0.08;
    photoOrbitGroup.rotation.y = tree.group.rotation.y;
    camera.position.z += (targetCamZ - camera.position.z) * 0.08;
    camera.lookAt(lookTarget);

    sky.update(t);
    aurora.update(t);
    mountains.update(t);
    snowGround.update(t);
    snowfall.update(t);
    tree.update(t, renderer, camera);

    scatterProgress += ((isScattered ? 1 : 0) - scatterProgress) * 0.045;
    invOrbitQuat.copy(photoOrbitGroup.quaternion).invert();

    photoFrames.forEach((pf, idx) => {
      if (idx === focusedIndex) {
        const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const targetWorldPos = camera.position.clone().add(camForward.multiplyScalar(6.2));
        targetWorldPos.y -= 0.15;
        photoOrbitGroup.worldToLocal(targetWorldPos);

        const u = Math.min(1, Math.max(0, (t - focusAnimStart) / FOCUS_DURATION));
        const ease = 1 - Math.pow(1 - u, 3);
        const focusScale = window.innerWidth < 800 ? 1.6 : 2.2;

        if (u < 1) {
          // 螺旋飞入 + 自转 2 圈后定格到镜头前
          const spiralAngle = u * Math.PI * 2 * 2.0;
          const spiralR = Math.sin(u * Math.PI) * 3.4 * (1 - ease);
          tmpVec.lerpVectors(focusStartPos, targetWorldPos, ease);
          tmpVec.x += Math.cos(spiralAngle) * spiralR;
          tmpVec.z += Math.sin(spiralAngle) * spiralR;
          tmpVec.y += Math.sin(u * Math.PI) * 1.1 * (1 - ease);
          pf.group.position.copy(tmpVec);

          const baseQuat = invOrbitQuat.clone().multiply(camera.quaternion);
          const spinAngle = (1 - ease) * Math.PI * 2 * 2.0;
          spinQuat.setFromAxisAngle(spinAxisY, spinAngle);
          pf.group.quaternion.copy(baseQuat).multiply(spinQuat);

          const curScale = 0.65 + (focusScale - 0.65) * ease;
          pf.group.scale.set(curScale, curScale, curScale);
        } else {
          pf.group.position.lerp(targetWorldPos, 0.18);
          const targetLocalQuat = invOrbitQuat.clone().multiply(camera.quaternion);
          pf.group.quaternion.slerp(targetLocalQuat, 0.18);
          pf.group.scale.lerp(tmpVec.set(focusScale, focusScale, focusScale), 0.18);
        }
        pf.backGlow.material.opacity = 0.65;
      } else {
        const targetPos = tmpVec.lerpVectors(pf.treePos, pf.galaxyPos, scatterProgress);
        targetPos.y += Math.sin(t * 1.1 + idx * 1.3) * 0.16;
        pf.group.position.lerp(targetPos, 0.08);

        const targetLocalQuat = invOrbitQuat.clone().multiply(camera.quaternion);
        pf.group.quaternion.slerp(targetLocalQuat, 0.08);

          const isHovered = idx === hoveredPhotoIndex && focusedIndex < 0;
          const baseScale = focusedIndex >= 0 ? 0.6 : (isHovered ? 1.24 : 0.85) + scatterProgress * 0.25;
          pf.group.scale.lerp(new THREE.Vector3(baseScale, baseScale, baseScale), 0.12);
          pf.backGlow.material.opacity = focusedIndex >= 0 ? 0.15 : isHovered ? 0.85 : 0.38;
      }
    });

    renderWithBloom();
  }

  animate();

  window.ChristmasScene = {
    setScattered,
    toggleMode,
    focusPhoto,
    focusNearestPhoto,
    closePhoto,
    nextPhoto,
    prevPhoto,
    setHandControl: (dx) => {
      targetRotY += dx * 1.15;
      handPauseUntil = performance.now() + 1800;
      if (Math.abs(dx) > 0.035) {
        handRotVel = Math.max(-0.14, Math.min(0.14, dx * 0.45));
      }
    },
    pickPhotoAtScreen,
    clearHover: () => { hoveredPhotoIndex = -1; },
    isScattered: () => isScattered,
    hasFocusedPhoto: () => focusedIndex >= 0
  };
})();
