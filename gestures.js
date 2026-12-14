(function () {
  const btnCamera = document.getElementById("btn-camera");
  const camLabel = document.getElementById("cam-label");
  const cameraPip = document.getElementById("camera-pip");
  const videoEl = document.getElementById("webcam-video");
  const overlayCanvas = document.getElementById("hand-overlay");
  const gestureBadge = document.getElementById("gesture-badge");
  const ctx = overlayCanvas.getContext("2d");

  let active = false;
  let hands = null;
  let rafId = 0;
  let stream = null;
  let sendingFrame = false;
  let prevPalm = null;
  let lastPinchTime = 0;
  let wasPinching = false;
  let openHoldFrames = 0;
  let closeHoldFrames = 0;
  let thumbOpenFrames = 0;
  let swipeCooldownUntil = 0;
  let lastSwipeSwitch = 0;

  // 屏幕上显示的手指选照片光标
  const fingerCursor = document.createElement("div");
  fingerCursor.style.cssText =
    "position:fixed;width:28px;height:28px;border-radius:50%;border:2px solid #ffd98a;" +
    "box-shadow:0 0 14px rgba(255,217,138,0.85),inset 0 0 8px rgba(255,217,138,0.45);" +
    "pointer-events:none;z-index:9999;transform:translate(-50%,-50%);display:none;" +
    "transition:transform 0.08s ease,border-color 0.15s ease;";
  document.body.appendChild(fingerCursor);

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
  ];

  function dist2D(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.hypot(dx, dy);
  }

  function drawSkeleton(landmarks) {
    const w = overlayCanvas.width;
    const h = overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!landmarks) return;

    ctx.strokeStyle = "rgba(94, 234, 212, 0.85)";
    ctx.lineWidth = 2;
    HAND_CONNECTIONS.forEach(([i, j]) => {
      const a = landmarks[i];
      const b = landmarks[j];
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
    });

    landmarks.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, idx === 4 || idx === 8 ? 4.5 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = idx === 4 || idx === 8 ? "#fcd34d" : "#ffffff";
      ctx.fill();
    });
  }

  function classifyGesture(lm) {
    const wrist = lm[0];
    const palmSize = dist2D(wrist, lm[9]) + 0.001;

    const indexExt = dist2D(wrist, lm[8]) > dist2D(wrist, lm[6]) * 1.15;
    const middleExt = dist2D(wrist, lm[12]) > dist2D(wrist, lm[10]) * 1.15;
    const ringExt = dist2D(wrist, lm[16]) > dist2D(wrist, lm[14]) * 1.15;
    const pinkyExt = dist2D(wrist, lm[20]) > dist2D(wrist, lm[18]) * 1.15;
    const thumbExt = dist2D(lm[4], lm[17]) > dist2D(lm[2], lm[17]) * 1.15;
    const thumbSpread = dist2D(lm[4], lm[5]) / palmSize;

    const otherExtCount = (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);
    const allExtCount = (indexExt ? 1 : 0) + otherExtCount;
    const pinchDist = dist2D(lm[4], lm[8]) / palmSize;

    // 1. 五指张开 -> 圣诞树爆开
    if (allExtCount >= 4 && thumbExt) {
      return "five_open";
    }
    // 2. 拇指和食指大张（L形，拇指明显外展且指尖距离大）-> 照片开
    if (indexExt && thumbExt && otherExtCount === 0 && thumbSpread >= 0.55 && pinchDist >= 0.72) {
      return "thumb_index_open";
    }
    // 3. 拇指和食指合拢（捏合）-> 照片关
    if (pinchDist < 0.34 && (otherExtCount >= 1 || window.ChristmasScene.hasFocusedPhoto())) {
      return "thumb_index_close";
    }
    // 4. 单伸食指（指照片选图，不会触发开照片）
    if (indexExt && otherExtCount === 0) {
      return "point";
    }
    // 5. 五指合拢（握拳）-> 圣诞树合拢
    if (allExtCount === 0 && !thumbExt) {
      return "five_close";
    }
    return "move";
  }

  function onResults(results) {
    if (!active) return;
    if (overlayCanvas.width !== videoEl.videoWidth && videoEl.videoWidth > 0) {
      overlayCanvas.width = videoEl.videoWidth;
      overlayCanvas.height = videoEl.videoHeight;
    }

    const lm = results.multiHandLandmarks && results.multiHandLandmarks[0];
    if (!lm) {
      drawSkeleton(null);
      prevPalm = null;
      wasPinching = false;
      openHoldFrames = 0;
      closeHoldFrames = 0;
      thumbOpenFrames = 0;
      fingerCursor.style.display = "none";
      window.ChristmasScene.clearHover();
      gestureBadge.textContent = "请将手放入画面中";
      return;
    }

    drawSkeleton(lm);

    const gesture = classifyGesture(lm);
    const now = performance.now();
    const palm = lm[9];
    let dx = 0;
    if (prevPalm) {
      dx = (palm.x - prevPalm.x) * -4.8;
      if (Math.abs(dx) > 0.05) {
        // 仅在快速撇手后短暂冷却 260ms，防止甩手误触同时保证张手秒开
        swipeCooldownUntil = now + 260;
        openHoldFrames = 0;
      }
      // 左右撇手带动圣诞树/照片左/右旋转（单指移动时也可微调照片位置）
      if (Math.abs(dx) > 0.0025) {
        if (window.ChristmasScene.hasFocusedPhoto() && Math.abs(dx) > 0.16 && now - lastSwipeSwitch > 650) {
          if (dx > 0) window.ChristmasScene.nextPhoto();
          else window.ChristmasScene.prevPhoto();
          lastSwipeSwitch = now;
        } else if (!window.ChristmasScene.hasFocusedPhoto()) {
          window.ChristmasScene.setHandControl(gesture === "point" ? dx * 0.65 : dx);
        }
      }
    }
    prevPalm = { x: palm.x, y: palm.y };

    if (gesture !== "five_open") openHoldFrames = 0;
    if (gesture !== "five_close") closeHoldFrames = 0;
    if (gesture !== "thumb_index_open") thumbOpenFrames = 0;

    if (gesture === "point") {
      wasPinching = false;
      const tipX = 1 - lm[8].x;
      const tipY = lm[8].y;
      fingerCursor.style.display = "block";
      fingerCursor.style.left = `${tipX * window.innerWidth}px`;
      fingerCursor.style.top = `${tipY * window.innerHeight}px`;

      const picked = window.ChristmasScene.pickPhotoAtScreen(tipX, tipY);
      if (picked >= 0) {
        fingerCursor.style.borderColor = "#5eead4";
        fingerCursor.style.transform = "translate(-50%,-50%) scale(1.25)";
        gestureBadge.textContent = `☝️ 已指中第 ${picked + 1} 张 · 张开拇指打开`;
      } else {
        fingerCursor.style.borderColor = "#ffd98a";
        fingerCursor.style.transform = "translate(-50%,-50%) scale(1)";
        gestureBadge.textContent = "☝️ 移动食指选照片 / 带动旋转";
      }
    } else if (gesture === "thumb_index_open") {
      const tipX = 1 - lm[8].x;
      const tipY = lm[8].y;
      fingerCursor.style.display = "block";
      fingerCursor.style.left = `${tipX * window.innerWidth}px`;
      fingerCursor.style.top = `${tipY * window.innerHeight}px`;
      window.ChristmasScene.pickPhotoAtScreen(tipX, tipY);

      thumbOpenFrames++;
      gestureBadge.textContent = "👆 拇指食指大张 · 照片开";
      if (thumbOpenFrames >= 3 && !wasPinching && now - lastPinchTime > 650) {
        if (!window.ChristmasScene.hasFocusedPhoto()) {
          window.ChristmasScene.focusNearestPhoto();
        }
        lastPinchTime = now;
        wasPinching = true;
      }
    } else if (gesture === "thumb_index_close") {
      wasPinching = false;
      fingerCursor.style.display = "none";
      window.ChristmasScene.clearHover();
      gestureBadge.textContent = "🤏 拇指食指合拢 · 照片关";
      if (window.ChristmasScene.hasFocusedPhoto()) {
        window.ChristmasScene.closePhoto();
      }
    } else if (gesture === "five_open") {
      wasPinching = false;
      fingerCursor.style.display = "none";
      window.ChristmasScene.clearHover();
      // 不在快速撇手冷却期内，且保持张手 3 帧（约 0.1 秒）立即爆开
      if (now > swipeCooldownUntil && Math.abs(dx) < 0.06) {
        openHoldFrames++;
      } else {
        openHoldFrames = 0;
      }
      if (openHoldFrames >= 3) {
        gestureBadge.textContent = "🖐️ 五指张开 · 圣诞树爆开";
        if (window.ChristmasScene.hasFocusedPhoto()) {
          window.ChristmasScene.closePhoto();
        }
        if (!window.ChristmasScene.isScattered()) {
          window.ChristmasScene.setScattered(true);
        }
      } else {
        gestureBadge.textContent = dx < -0.02 ? "👈 向左撇 · 树向左转" : dx > 0.02 ? "👉 向右撇 · 树向右转" : "🖐️ 稳住张手以爆开...";
      }
    } else if (gesture === "five_close") {
      wasPinching = false;
      fingerCursor.style.display = "none";
      window.ChristmasScene.clearHover();
      if (Math.abs(dx) < 0.04) {
        closeHoldFrames++;
      } else {
        closeHoldFrames = 0;
      }
      if (closeHoldFrames >= 3) {
        gestureBadge.textContent = "✊ 五指合拢 · 圣诞树合拢";
        if (window.ChristmasScene.hasFocusedPhoto()) {
          window.ChristmasScene.closePhoto();
        }
        if (window.ChristmasScene.isScattered()) {
          window.ChristmasScene.setScattered(false);
        }
      } else {
        gestureBadge.textContent = "✊ 握拳 · 准备合拢";
      }
    } else {
      wasPinching = false;
      fingerCursor.style.display = "none";
      window.ChristmasScene.clearHover();
      gestureBadge.textContent = dx < -0.02 ? "👈 向左撇 · 树向左转" : dx > 0.02 ? "👉 向右撇 · 树向右转" : "👋 左右撇手旋转圣诞树";
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraPip.classList.remove("hidden");
      gestureBadge.textContent = window.isSecureContext
        ? "当前浏览器不支持摄像头"
        : "手机端需通过 HTTPS 网址打开才能使用手势";
      return;
    }

    if (!window.Hands) {
      gestureBadge.textContent = "手势库加载中或离线，请使用触控滑动";
      cameraPip.classList.remove("hidden");
      return;
    }

    try {
      active = true;
      btnCamera.classList.add("cam-active");
      camLabel.textContent = "关闭手势";
      cameraPip.classList.remove("hidden");
      gestureBadge.textContent = "正在启动摄像头...";

      if (!hands) {
        hands = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });
        hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 1,
          minDetectionConfidence: 0.55,
          minTrackingConfidence: 0.5
        });
        hands.onResults(onResults);
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false
        });
      } catch (e1) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false
        });
      }

      videoEl.setAttribute("playsinline", "");
      videoEl.setAttribute("webkit-playsinline", "");
      videoEl.autoplay = true;
      videoEl.muted = true;
      videoEl.srcObject = stream;
      await videoEl.play();

      gestureBadge.textContent = "手势识别已就绪";

      const processFrame = async () => {
        if (!active) return;
        if (
          videoEl.readyState >= 2 &&
          videoEl.videoWidth > 0 &&
          videoEl.videoHeight > 0 &&
          !sendingFrame &&
          hands
        ) {
          sendingFrame = true;
          try {
            await hands.send({ image: videoEl });
          } catch (e) {}
          sendingFrame = false;
        }
        rafId = requestAnimationFrame(processFrame);
      };
      rafId = requestAnimationFrame(processFrame);
    } catch (err) {
      active = false;
      btnCamera.classList.remove("cam-active");
      camLabel.textContent = "手势操控";
      const reason = err && (err.name || err.message) ? ` (${err.name || err.message})` : "";
      gestureBadge.textContent = window.isSecureContext
        ? `摄像头启动失败${reason}，请改用触控滑动`
        : "手机端需通过 HTTPS 网址打开才能开启摄像头";
    }
  }

  function stopCamera() {
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    sendingFrame = false;
    prevPalm = null;
    wasPinching = false;
    openHoldFrames = 0;
    closeHoldFrames = 0;
    thumbOpenFrames = 0;
    fingerCursor.style.display = "none";
    if (window.ChristmasScene && window.ChristmasScene.clearHover) {
      window.ChristmasScene.clearHover();
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (videoEl.srcObject) {
      videoEl.srcObject.getTracks().forEach((t) => t.stop());
      videoEl.srcObject = null;
    }
    btnCamera.classList.remove("cam-active");
    camLabel.textContent = "手势操控";
    cameraPip.classList.add("hidden");
  }

  btnCamera.addEventListener("click", (e) => {
    e.stopPropagation();
    if (window.ChristmasMusic) window.ChristmasMusic.startIfIdle();
    if (active) stopCamera();
    else startCamera();
  });
})();
