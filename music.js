(function () {
  const NOTE_FREQ = {
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77
  };

  // Each step: [melodyNote, durationBeats, optionalBassNote]
  const SONGS = [
    {
      title: "We Wish You a Merry Christmas",
      bpm: 136,
      notes: [
        ["D4", 1, "G3"], ["G4", 1], ["G4", 0.5], ["A4", 0.5], ["G4", 0.5], ["Fs4", 0.5],
        ["E4", 1, "C3"], ["E4", 1], ["E4", 1],
        ["A4", 1, "A3"], ["A4", 0.5], ["B4", 0.5], ["A4", 0.5], ["G4", 0.5],
        ["Fs4", 1, "D3"], ["D4", 1], ["D4", 1],
        ["B4", 1, "G3"], ["B4", 0.5], ["C5", 0.5], ["B4", 0.5], ["A4", 0.5],
        ["G4", 1, "E3"], ["E4", 1], ["D4", 0.5], ["D4", 0.5],
        ["E4", 1, "C3"], ["A4", 1, "D3"], ["Fs4", 1],
        ["G4", 2, "G3"], [null, 1]
      ]
    },
    {
      title: "Jingle Bells (铃儿响叮当)",
      bpm: 146,
      notes: [
        ["E4", 1, "C3"], ["E4", 1], ["E4", 2],
        ["E4", 1, "C3"], ["E4", 1], ["E4", 2],
        ["E4", 1, "C3"], ["G4", 1], ["C4", 1.5], ["D4", 0.5], ["E4", 3], [null, 1],
        ["F4", 1, "F3"], ["F4", 1], ["F4", 1.5], ["F4", 0.5],
        ["F4", 1, "C3"], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5],
        ["E4", 1, "G3"], ["D4", 1], ["D4", 1], ["E4", 1],
        ["D4", 2, "G3"], ["G4", 2],
        ["E4", 1, "C3"], ["E4", 1], ["E4", 2],
        ["E4", 1, "C3"], ["E4", 1], ["E4", 2],
        ["E4", 1, "C3"], ["G4", 1], ["C4", 1.5], ["D4", 0.5], ["E4", 3], [null, 1],
        ["F4", 1, "F3"], ["F4", 1], ["F4", 1.5], ["F4", 0.5],
        ["F4", 1, "C3"], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5],
        ["G4", 1, "G3"], ["G4", 1], ["F4", 1], ["D4", 1], ["C4", 3], [null, 1]
      ]
    },
    {
      title: "Silent Night (平安夜)",
      bpm: 88,
      notes: [
        ["G4", 1.5, "C3"], ["A4", 0.5], ["G4", 1], ["E4", 3],
        ["G4", 1.5, "C3"], ["A4", 0.5], ["G4", 1], ["E4", 3],
        ["D5", 2, "G3"], ["D5", 1], ["B4", 3],
        ["C5", 2, "C3"], ["C5", 1], ["G4", 3],
        ["A4", 2, "F3"], ["A4", 1], ["C5", 1.5], ["B4", 0.5], ["A4", 1],
        ["G4", 1.5, "C3"], ["A4", 0.5], ["G4", 1], ["E4", 3],
        ["A4", 2, "F3"], ["A4", 1], ["C5", 1.5], ["B4", 0.5], ["A4", 1],
        ["G4", 1.5, "C3"], ["A4", 0.5], ["G4", 1], ["E4", 3],
        ["D5", 2, "G3"], ["D5", 1], ["F5", 1.5], ["D5", 0.5], ["B4", 1],
        ["C5", 3, "C3"], ["E5", 3],
        ["C5", 1.5, "G3"], ["G4", 0.5], ["E4", 1], ["G4", 1.5], ["F4", 0.5], ["D4", 1],
        ["C4", 4, "C3"], [null, 1]
      ]
    },
    {
      title: "Last Christmas (浪漫圣诞)",
      bpm: 112,
      notes: [
        ["E5", 1.5, "C3"], ["E5", 1], ["D5", 1.5], ["A4", 1],
        ["E5", 1, "A3"], ["E5", 0.5], ["Fs5", 1], ["D5", 2], [null, 1],
        ["D5", 1.5, "D3"], ["D5", 1], ["E5", 1], ["Fs5", 0.5], ["B4", 2],
        ["C5", 1, "G3"], ["D5", 1], ["C5", 1], ["B4", 2], [null, 1],
        ["E5", 1.5, "C3"], ["E5", 1], ["D5", 1.5], ["A4", 1],
        ["E5", 1, "A3"], ["Fs5", 1], ["D5", 2.5], [null, 0.5],
        ["B4", 1, "D3"], ["C5", 1], ["D5", 1], ["B4", 1.5], ["A4", 1.5], ["G4", 2], [null, 1]
      ]
    }
  ];

  let ctx = null;
  let masterGain = null;
  let reverbNode = null;
  let playing = false;
  let songIdx = 0;
  let stepIdx = 0;
  let timerId = null;
  let currentEnergy = 0;
  let autoStarted = false;

  const songs = [
    { title: "Christmas Night", src: "christmas-night.mp3" }
  ];
  let audioEl = null;
  let useMp3 = true;
  const btnPlay = document.getElementById("btn-play-music");
  const btnNext = document.getElementById("btn-next-song");
  const playIcon = document.getElementById("play-icon");
  const songTitleEl = document.getElementById("song-title");
  const barsEl = document.getElementById("music-bars");

  function createReverbImpulse(audioCtx, seconds = 2.4, decay = 2.8) {
    const rate = audioCtx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = audioCtx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.55;

      reverbNode = ctx.createConvolver();
      reverbNode.buffer = createReverbImpulse(ctx, 2.2, 2.6);

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.38;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.78;

      masterGain.connect(dryGain);
      masterGain.connect(reverbNode);
      reverbNode.connect(wetGain);
      dryGain.connect(ctx.destination);
      wetGain.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      ctx.resume();
    }
  }

  function playBellNote(freq, durationSec, volume = 0.24) {
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, now);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.18, now);
    osc2Gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec * 0.7);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(0.45, durationSec * 1.45));

    osc1.connect(gain);
    osc2.connect(osc2Gain);
    osc2Gain.connect(gain);
    gain.connect(masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec * 1.6);
    osc2.stop(now + durationSec * 1.6);
  }

  function playWarmPad(freq, durationSec) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(480, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec * 2.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    osc.start(now);
    osc.stop(now + durationSec * 2.3);
  }

  function scheduleNext() {
    if (!playing) return;
    const song = SONGS[songIdx];
    const step = song.notes[stepIdx];
    const [note, beats, bass] = step;
    const beatSec = 60 / song.bpm;
    const durSec = beats * beatSec;

    if (note && NOTE_FREQ[note]) {
      playBellNote(NOTE_FREQ[note], durSec, 0.24);
      currentEnergy = Math.min(1, currentEnergy + 0.55);
    }
    if (bass && NOTE_FREQ[bass]) {
      playWarmPad(NOTE_FREQ[bass], durSec * 1.5);
      currentEnergy = Math.min(1, currentEnergy + 0.35);
    }

    stepIdx++;
    if (stepIdx >= song.notes.length) {
      timerId = setTimeout(() => {
        if (playing) next();
      }, durSec * 1000);
    } else {
      timerId = setTimeout(scheduleNext, durSec * 1000);
    }
  }

  function updateUI() {
    songTitleEl.textContent = useMp3 ? "Christmas Night" : SONGS[songIdx].title;
    playIcon.textContent = playing ? "❚❚" : "▶";
    barsEl.classList.toggle("playing", playing);
  }

  function ensureAudioEl() {
    if (!audioEl) {
      audioEl = new Audio("christmas-night.mp3");
      audioEl.loop = false;
      audioEl.volume = 0.65;
      audioEl.addEventListener("ended", () => {
        if (playing) next();
      });
      audioEl.addEventListener("error", () => {
        useMp3 = false;
        if (playing) {
          ensureContext();
          scheduleNext();
        }
        updateUI();
      });
    }
  }

  function start() {
    if (playing) return;
    playing = true;
    autoStarted = true;
    if (useMp3) {
      ensureAudioEl();
      audioEl.play().catch((err) => {
        if (err && err.name === "NotAllowedError") {
          // 浏览器拦截无交互自动播放时，保持待机状态等待首次点击/触摸
          playing = false;
          autoStarted = false;
          updateUI();
          return;
        }
        useMp3 = false;
        ensureContext();
        scheduleNext();
        updateUI();
      });
    } else {
      ensureContext();
      scheduleNext();
    }
    updateUI();
  }

  function pause() {
    playing = false;
    if (audioEl) audioEl.pause();
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
    updateUI();
  }

  function toggle() {
    if (playing) pause();
    else start();
  }

  function next() {
    if (useMp3) {
      useMp3 = false;
      if (audioEl) audioEl.pause();
      songIdx = 0;
    } else if (songIdx === SONGS.length - 1) {
      useMp3 = true;
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
    } else {
      songIdx = (songIdx + 1) % SONGS.length;
    }
    stepIdx = 0;
    if (playing) {
      if (timerId) clearTimeout(timerId);
      if (useMp3) {
        ensureAudioEl();
        audioEl.currentTime = 0;
        audioEl.play().catch(() => {});
      } else {
        ensureContext();
        scheduleNext();
      }
    } else {
      start();
    }
    updateUI();
  }

  function startIfIdle() {
    if (!autoStarted && !playing) {
      start();
    }
  }

  function getEnergy() {
    currentEnergy *= 0.92;
    return playing ? currentEnergy : 0.08;
  }

  btnPlay.addEventListener("click", (e) => {
    e.stopPropagation();
    toggle();
  });

  btnNext.addEventListener("click", (e) => {
    e.stopPropagation();
    next();
  });

  // 尝试自动播放；若被浏览器静音策略拦截，则在首次触摸/点击/按键时立刻自动播放
  window.addEventListener("pointerdown", () => startIfIdle(), { once: true });
  window.addEventListener("touchstart", () => startIfIdle(), { once: true });
  window.addEventListener("keydown", () => startIfIdle(), { once: true });

  updateUI();
  start();

  window.ChristmasMusic = {
    start,
    pause,
    toggle,
    next,
    startIfIdle,
    getEnergy,
    isPlaying: () => playing
  };
})();
