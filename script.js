/* =========================================================
   Buzzer Beater: game logic
   User input -> code responds -> experience communicates:
   1. AIM: sliders set angle and power; an aim arrow responds.
   2. SHOOT UNDER PRESSURE: the less time left, the bigger the
      random wobble added to the shot before it is simulated.
   3. PRESSURE LOG: every timed shot is saved and plotted so the
      player can see how the clock changed their accuracy.
   ========================================================= */
(() => {
  'use strict';

  /* ---------- constants ---------- */
  const LW = 600, LH = 360;          // logical drawing size of the court
  const START = { x: 80, y: 300 };   // where the ball starts
  const HOOP = { x: 500, y: 150 };   // center of the rim
  const FLOOR = 316;                 // top of the floor
  const G = 0.25;                    // gravity added each frame
  const BALL_R = 14;
  const MAKE_TOL = 12;               // how close to the rim line a shot must cross to go in
  const MAX_LOG = 30;
  const LOG_KEY = 'buzzerBeaterLog.v1';
  const SOUND_KEY = 'buzzerBeaterSound.v1';

  /* ---------- elements ---------- */
  const $ = id => document.getElementById(id);
  const canvas = $('court');
  const ctx = canvas.getContext('2d');
  const angleEl = $('angle'), powerEl = $('power');
  const angleOut = $('angleOut'), powerOut = $('powerOut');
  const clockEl = $('clock'), statusEl = $('status'), scoreEl = $('score');
  const startBtn = $('startBtn'), shootBtn = $('shootBtn'), resetBtn = $('resetBtn');
  const practiceEl = $('practice'), soundBtn = $('soundBtn'), clearBtn = $('clearBtn');
  const earlyEl = $('earlySplit'), lateEl = $('lateSplit');
  const chartBody = $('chartBody'), chartDesc = $('chartDesc'), logRows = $('logRows');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => motionQuery.matches;

  /* ---------- state ---------- */
  let tenths = 100;        // clock in tenths of a second (100 = 10.0s)
  let endAt = 0;           // timestamp when the clock hits zero
  let running = false;     // is the clock running?
  let shooting = false;    // is a shot in the air?
  let practice = false;    // practice mode: no clock, not logged
  let timer = null;
  let trail = [];          // dots behind the ball
  let ballPos = null;      // null = ball sits at the start
  let spin = 0;
  let soundOn = true;
  let log = [];

  const rand = () => Math.random() * 2 - 1;   // random number from -1 to 1

  /* ---------- safe storage (can fail in private windows) ---------- */
  function readStore(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function writeStore(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* ignore */ } }

  function validShot(s) {
    return s && typeof s.made === 'boolean' && typeof s.secondsLeft === 'number' &&
      (s.offset === null || typeof s.offset === 'number');
  }
  function loadLog() {
    try {
      const arr = JSON.parse(readStore(LOG_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter(validShot).slice(-MAX_LOG) : [];
    } catch (e) { return []; }
  }
  const saveLog = () => writeStore(LOG_KEY, JSON.stringify(log));

  /* ---------- sound (Web Audio, no files needed) ---------- */
  let audioCtx = null;
  function getAudio() {
    if (!soundOn) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    const ac = getAudio(); if (!ac) return;
    const t = ac.currentTime + (when || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq) {
    const ac = getAudio(); if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ac.createGain(); const t = ac.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(ac.destination);
    src.start(t);
  }
  const sfx = {
    tick()   { tone(880, 0.05, 'square', 0.04); },
    shoot()  { tone(260, 0.18, 'sine', 0.08, 0, 620); },
    make()   { noise(0.4, 0.18, 3200); tone(784, 0.3, 'triangle', 0.1, 0.08); tone(1047, 0.35, 'triangle', 0.08, 0.18); },
    miss()   { tone(190, 0.28, 'triangle', 0.22, 0, 90); tone(310, 0.1, 'square', 0.05); },
    buzzer() { tone(125, 0.9, 'sawtooth', 0.16); tone(129, 0.9, 'sawtooth', 0.1); }
  };

  /* ---------- physics: simulate the ball's flight ---------- */
  // Returns every point of the path, whether the shot went in, and how far
  // (in pixels) the ball was from the rim line when it passed the hoop.
  // offset < 0 means high, offset > 0 means low, null means it fell short.
  function simulate(angleDeg, power) {
    const rad = angleDeg * Math.PI / 180;
    const v = power * 0.16;
    let x = START.x, y = START.y;
    let vx = v * Math.cos(rad), vy = -v * Math.sin(rad);
    const pts = [[x, y]];
    let made = false, offset = null, crossed = false;
    for (let i = 0; i < 600; i++) {
      const px = x, py = y;
      x += vx; y += vy; vy += G;
      if (!crossed && px < HOOP.x && x >= HOOP.x) {
        crossed = true;
        const t = (HOOP.x - px) / (x - px);
        const yc = py + (y - py) * t;
        offset = yc - HOOP.y;
        if (vy > 0 && Math.abs(offset) <= MAKE_TOL) {
          made = true;
          pts.push([HOOP.x, yc], [HOOP.x - 4, yc + 45]);
          break;
        }
      }
      pts.push([x, y]);
      if (vy > 0 && y >= FLOOR - BALL_R) break;   // hit the floor
      if (x > LW || y > LH) break;
    }
    return { pts, made, offset };
  }

  /* ---------- canvas drawing ---------- */
  // Crisp on high-density phone screens: the drawing buffer is sized to the
  // real pixels, and ctx.setTransform maps the 600x360 drawing space onto it.
  function sizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = canvas.clientWidth || LW;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssW * dpr * LH / LW);
    const scale = canvas.width / LW;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawCourt();
  }

  function drawBall(x, y, rot) {
    const r = BALL_R;
    ctx.save();
    ctx.translate(x, y);
    const shade = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    shade.addColorStop(0, '#ffb36b');
    shade.addColorStop(0.6, '#f27a1a');
    shade.addColorStop(1, '#b84d08');
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(rot || 0);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
    ctx.beginPath(); ctx.arc(-r * 1.15, 0, r * 0.95, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(r * 1.15, 0, r * 0.95, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  }

  // Dashed arrow showing the angle you aimed (length grows with power).
  function drawAim() {
    const a = Number(angleEl.value) * Math.PI / 180;
    const len = 24 + Number(powerEl.value) * 0.7;
    const dx = Math.cos(a), dy = -Math.sin(a);
    const x1 = START.x + dx * (BALL_R + 4), y1 = START.y + dy * (BALL_R + 4);
    const x2 = START.x + dx * (BALL_R + len), y2 = START.y + dy * (BALL_R + len);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,122,26,0.95)';
    ctx.fillStyle = 'rgba(255,122,26,0.95)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2 + dx * 6, y2 + dy * 6);
    ctx.lineTo(x2 - dx * 8 - dy * 7, y2 - dy * 8 + dx * 7);
    ctx.lineTo(x2 - dx * 8 + dy * 7, y2 - dy * 8 - dx * 7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawCourt() {
    ctx.clearRect(0, 0, LW, LH);

    // floor: black with an orange stripe
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, FLOOR, LW, LH - FLOOR);
    ctx.fillStyle = '#ff7a1a';
    ctx.fillRect(0, FLOOR, LW, 4);

    // backboard
    ctx.fillStyle = '#f7f3ec';
    ctx.fillRect(HOOP.x + 28, HOOP.y - 60, 6, 70);

    // net
    ctx.strokeStyle = 'rgba(247,243,236,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k <= 4; k++) {
      ctx.moveTo(HOOP.x - 24 + k * 12, HOOP.y);
      ctx.lineTo(HOOP.x - 14 + k * 7, HOOP.y + 32);
    }
    ctx.moveTo(HOOP.x - 20, HOOP.y + 12);
    ctx.lineTo(HOOP.x + 20, HOOP.y + 12);
    ctx.stroke();

    // rim
    ctx.strokeStyle = '#ff4d2e';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(HOOP.x - 24, HOOP.y); ctx.lineTo(HOOP.x + 24, HOOP.y); ctx.stroke();

    // trail
    ctx.fillStyle = 'rgba(168,182,212,0.45)';
    trail.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); });

    if (!shooting && !ballPos) drawAim();
    const b = ballPos || [START.x, START.y];
    drawBall(b[0], b[1], spin);
  }

  function animate(pts, done) {
    trail = [];
    if (reducedMotion()) {            // skip the animation for reduced-motion users
      trail = pts.slice();
      ballPos = pts[pts.length - 1];
      spin = 0;
      drawCourt();
      done();
      return;
    }
    let i = 0;
    const step = () => {
      i = Math.min(i + 2, pts.length - 1);
      trail = pts.slice(0, i + 1);
      ballPos = pts[i];
      spin = i * 0.15;
      drawCourt();
      if (i < pts.length - 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }

  /* ---------- clock ---------- */
  function setStatus(msg) { statusEl.textContent = msg; }

  function renderClock() {
    clockEl.textContent = practice ? '--.-' : (tenths / 10).toFixed(1);
    clockEl.setAttribute('aria-label', practice ? 'Practice mode, clock is off' : 'Time left');
    clockEl.classList.toggle('urgent', running && !practice && tenths <= 30);
  }
  function stopClock() { clearInterval(timer); timer = null; running = false; }

  function startClock() {
    if (running || shooting || practice) return;
    getAudio();                               // unlock sound on this click
    trail = []; ballPos = null; spin = 0;
    tenths = 100;
    endAt = performance.now() + 10000;
    running = true;
    renderClock();
    drawCourt();
    startBtn.disabled = true;
    shootBtn.disabled = false;
    setStatus('Clock is running. Take the shot.');
    timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - performance.now()) / 100));
      if (left !== tenths) {
        tenths = left;
        renderClock();
        if (tenths > 0 && tenths % 10 === 0 && tenths <= 30) sfx.tick();
      }
      if (tenths <= 0) onBuzzer();
    }, 50);
  }

  function onBuzzer() {
    stopClock();
    renderClock();
    shootBtn.disabled = true;
    startBtn.disabled = false;
    sfx.buzzer();
    setStatus('Buzzer! Time expired before you shot. Press Start to try again.');
  }

  /* ---------- shooting ---------- */
  function shoot() {
    if (shooting) return;
    if (!practice && !running) return;
    shooting = true;

    let secondsLeft = null, nerves = 0;
    if (!practice) {
      const left = Math.max(0, Math.ceil((endAt - performance.now()) / 100));
      tenths = left;
      secondsLeft = left / 10;
      nerves = (100 - left) / 100;            // 0 at 10.0s, 1 at 0.0s
    }
    stopClock();
    renderClock();
    shootBtn.disabled = true;
    startBtn.disabled = true;
    resetBtn.disabled = true;
    practiceEl.disabled = true;
    clearBtn.disabled = true;

    // Pressure: the less time left, the bigger the random wobble.
    const wobbleA = 0.5 + 3 * nerves;         // degrees
    const wobbleP = 0.5 + 4 * nerves;         // power points
    const a = Number(angleEl.value) + rand() * wobbleA;
    const p = Number(powerEl.value) + rand() * wobbleP;

    sfx.shoot();
    const { pts, made, offset } = simulate(a, p);
    animate(pts, () => finish(made, offset, secondsLeft, wobbleA, wobbleP));
  }

  function finish(made, offset, secondsLeft, wobbleA, wobbleP) {
    let crowd;
    if (secondsLeft === null) crowd = made ? 'Smooth. Nothing but net.' : 'Off the mark. Adjust and try again.';
    else if (made && secondsLeft < 2) crowd = 'BUZZER BEATER! The building erupts.';
    else if (made && secondsLeft < 5) crowd = 'Cold-blooded. The crowd is on its feet.';
    else if (made) crowd = 'Swish. Polite applause.';
    else if (secondsLeft < 2) crowd = 'Off the rim. The crowd groans.';
    else crowd = 'Miss. Somebody grabs the rebound.';

    let detail;
    if (secondsLeft === null) {
      detail = ' Practice shot, not logged.';
    } else {
      log.push({ made, secondsLeft, offset });
      if (log.length > MAX_LOG) log = log.slice(-MAX_LOG);
      saveLog();
      renderLog();
      detail = ' Shot taken with ' + secondsLeft.toFixed(1) + 's left.';
    }
    setStatus(
      (made ? 'Good! ' : 'No good. ') + crowd + detail +
      ' Pressure wobble was up to ±' + wobbleA.toFixed(1) + '° and ±' + wobbleP.toFixed(1) + ' power.'
    );
    made ? sfx.make() : sfx.miss();

    shooting = false;
    resetBtn.disabled = false;
    practiceEl.disabled = false;
    clearBtn.disabled = false;
    if (practice) { shootBtn.disabled = false; startBtn.disabled = true; }
    else { startBtn.disabled = false; shootBtn.disabled = true; }
  }

  function reset(message) {
    stopClock();
    shooting = false;
    tenths = 100;
    trail = []; ballPos = null; spin = 0;
    startBtn.disabled = practice;
    shootBtn.disabled = !practice;
    resetBtn.disabled = false;
    practiceEl.disabled = false;
    clearBtn.disabled = false;
    renderClock();
    drawCourt();
    setStatus(message || (practice
      ? 'Practice mode: no clock, and your shots are not logged. Press Shoot whenever you’re ready.'
      : 'Press Start when you’re ready.'));
  }

  /* ---------- pressure log: summary, chart, table ---------- */
  const pct = (m, n) => n ? (100 * m / n).toFixed(1) + '%' : '–';
  function totals(filter) {
    const s = log.filter(filter);
    return { m: s.filter(x => x.made).length, n: s.length };
  }
  const fmt = t => t.m + ' / ' + t.n + ' (' + pct(t.m, t.n) + ')';

  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(name, attrs, text) {
    const n = document.createElementNS(SVGNS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  }
  // chart geometry (viewBox 320 x 210)
  const C = { L: 52, R: 308, T: 14, B: 170, MAXOFF: 60 };
  const yMid = (C.T + C.B) / 2;
  const halfH = (C.B - C.T) / 2;
  const xFor = s => C.L + (10 - s) / 10 * (C.R - C.L);        // time runs left (10) to right (0)
  const yFor = off => yMid + Math.max(-C.MAXOFF, Math.min(C.MAXOFF, off)) / C.MAXOFF * halfH;

  function renderChart() {
    while (chartBody.firstChild) chartBody.removeChild(chartBody.firstChild);
    const add = n => chartBody.appendChild(n);
    const label = { 'font-size': 11, fill: '#a8b6d4' };

    const bandH = MAKE_TOL / C.MAXOFF * halfH;                 // the "through the rim" band
    add(svgEl('rect', { x: C.L, y: yMid - bandH, width: C.R - C.L, height: bandH * 2, fill: 'rgba(255,122,26,0.18)' }));

    for (let s = 10; s >= 0; s -= 2) {
      const x = xFor(s);
      add(svgEl('line', { x1: x, y1: C.T, x2: x, y2: C.B, stroke: 'rgba(168,182,212,0.25)', 'stroke-width': 1 }));
      add(svgEl('text', Object.assign({ x: x, y: C.B + 15, 'text-anchor': 'middle' }, label), String(s)));
    }
    add(svgEl('line', { x1: C.L, y1: yMid, x2: C.R, y2: yMid, stroke: '#ff7a1a', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));

    add(svgEl('text', Object.assign({ x: C.L - 8, y: C.T + 8, 'text-anchor': 'end' }, label), 'high'));
    add(svgEl('text', Object.assign({ x: C.L - 8, y: yMid + 4, 'text-anchor': 'end' }, label), 'rim'));
    add(svgEl('text', Object.assign({ x: C.L - 8, y: C.B, 'text-anchor': 'end' }, label), 'low'));
    add(svgEl('text', Object.assign({ x: (C.L + C.R) / 2, y: C.B + 34, 'text-anchor': 'middle' }, label), 'Seconds left when you shot'));

    log.forEach(s => {
      const cx = xFor(Math.max(0, Math.min(10, s.secondsLeft)));
      const cy = s.offset === null ? yFor(C.MAXOFF) : yFor(s.offset);
      if (s.made) {
        add(svgEl('circle', { cx: cx, cy: cy, r: 5, fill: '#ff7a1a', stroke: '#07080d', 'stroke-width': 1 }));
      } else {
        add(svgEl('path', {
          d: 'M' + (cx - 4) + ' ' + (cy - 4) + 'L' + (cx + 4) + ' ' + (cy + 4) +
             'M' + (cx + 4) + ' ' + (cy - 4) + 'L' + (cx - 4) + ' ' + (cy + 4),
          stroke: '#f7f3ec', 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none'
        }));
      }
    });

    const t = totals(() => true);
    chartDesc.textContent = t.n
      ? t.n + ' timed shots plotted by seconds left. ' + t.m + ' made and ' + (t.n - t.m) + ' missed. A table of every shot is below the chart.'
      : 'No shots logged yet.';
  }

  function renderTable() {
    while (logRows.firstChild) logRows.removeChild(logRows.firstChild);
    log.forEach((s, i) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = String(i + 1);
      const rim = s.made ? 'through the rim'
        : s.offset === null ? 'fell short'
        : Math.abs(s.offset).toFixed(0) + ' px ' + (s.offset < 0 ? 'high' : 'low');
      const cells = [s.secondsLeft.toFixed(1) + 's', s.made ? 'Make' : 'Miss', rim];
      tr.appendChild(th);
      cells.forEach(c => { const td = document.createElement('td'); td.textContent = c; tr.appendChild(td); });
      logRows.appendChild(tr);
    });
  }

  function renderLog() {
    scoreEl.textContent = fmt(totals(() => true));
    earlyEl.textContent = fmt(totals(s => s.secondsLeft > 5));
    lateEl.textContent = fmt(totals(s => s.secondsLeft <= 5));
    renderChart();
    renderTable();
  }

  /* ---------- controls ---------- */
  function onAim() {
    angleOut.textContent = angleEl.value;
    powerOut.textContent = powerEl.value;
    if (!shooting) { trail = []; ballPos = null; spin = 0; }   // put the ball back so the aim arrow shows
    drawCourt();
  }

  function applySound() {
    soundBtn.textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
    soundBtn.setAttribute('aria-pressed', String(soundOn));
  }

  angleEl.addEventListener('input', onAim);
  powerEl.addEventListener('input', onAim);
  startBtn.addEventListener('click', startClock);
  shootBtn.addEventListener('click', shoot);
  resetBtn.addEventListener('click', () => reset());
  practiceEl.addEventListener('change', () => { practice = practiceEl.checked; reset(); });
  soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    writeStore(SOUND_KEY, soundOn ? 'on' : 'off');
    applySound();
    if (soundOn) sfx.tick();
  });
  clearBtn.addEventListener('click', () => {
    log = []; saveLog(); renderLog();
    setStatus('Pressure log cleared.');
  });

  // Space bar: start the clock, or shoot (unless a button/checkbox has focus,
  // where Space already activates that control).
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    const t = e.target, tag = t && t.tagName;
    if (tag === 'BUTTON' || tag === 'SUMMARY' || (tag === 'INPUT' && t.type === 'checkbox')) return;
    e.preventDefault();
    if (shooting) return;
    if (practice || running) shoot();
    else if (!startBtn.disabled) startClock();
  });

  /* ---------- start up ---------- */
  soundOn = readStore(SOUND_KEY) !== 'off';
  log = loadLog();
  applySound();
  renderClock();
  renderLog();
  sizeCanvas();
  if ('ResizeObserver' in window) new ResizeObserver(sizeCanvas).observe(canvas);
  else window.addEventListener('resize', sizeCanvas);
})();
