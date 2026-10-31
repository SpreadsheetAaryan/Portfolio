/* Tactile FLORA demo: a gripper lifts a cube while its fingertip force is
   plotted and written out as the text block the reward model reads.
   Illustrative curves only; the real results are the bars beside it. */
(() => {
  const root = document.getElementById('tf-demo');
  if (!root) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const el = {
    hand: $('tf-hand'), fl: $('tf-fl'), fr: $('tf-fr'), cube: $('tf-cube'),
    pl: $('tf-pl'), pr: $('tf-pr'), camNote: $('tf-cam-note'),
    line: $('tf-line'), area: $('tf-area'), head: $('tf-head'), flag: $('tf-flag'),
    prompt: $('tf-prompt'), sv: $('tf-sv'), st: $('tf-st'), svN: $('tf-sv-n'), stN: $('tf-st-n'),
  };

  const CYCLE = 7000;   // ms per run, plus a pause at the end
  const PAUSE = 1600;
  const SECS = 8;       // simulated seconds shown in the text block
  const SLIP = 0.5, LOST = 0.8, DROP = 0.82; // force weakens, contact ends, camera sees the drop
  let mode = 'firm';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const ramp = (t, a, b) => ease((t - a) / (b - a));
  const wobble = (t) => 0.04 * Math.sin(t * 61) + 0.025 * Math.sin(t * 137 + 1.3);

  // Normalized grip force at phase t in [0, 1].
  const force = (t) => {
    const grip = ramp(t, 0.2, 0.3);
    let f = grip * (1.62 - 0.2 * ramp(t, 0.3, 0.42)) + (grip > 0.05 ? wobble(t) : 0);
    if (mode === 'slip') f *= 1 - 0.72 * ramp(t, SLIP, 0.72) - 0.28 * ramp(t, 0.72, LOST);
    return Math.max(0, f);
  };
  const closure = (t) => ramp(t, 0.2, 0.3);
  const lift = (t) => ramp(t, 0.32, 0.6);

  // Plot geometry (matches the SVG viewBox).
  const X0 = 28, X1 = 232, Y0 = 120, YS = 50;
  const px = (t) => X0 + t * (X1 - X0);
  const py = (f) => Y0 - f * YS;

  const fmt = (n) => n.toFixed(2);
  const row = (t) => {
    const f = force(t), df = (force(t) - force(Math.max(0, t - 0.02))) / (0.02 * SECS);
    return `t=${(t * SECS).toFixed(2).padStart(4)} F=${fmt(f)} dF=${df >= 0 ? ' ' : ''}${fmt(df)} g=${fmt(closure(t) * 0.71)} c=${f > 0.08 ? 1 : 0}`;
  };

  // Reward scores (1-5). Video only notices the slip once the cube visibly drops;
  // the force-aware score follows the fingertips.
  const scores = (t) => {
    if (t < 0.3) return [null, null];
    const held = mode === 'firm' ? 1 : 1 - ramp(t, DROP, 0.9);
    const v = 1.6 + 2.5 * held;
    const tf = mode === 'firm' ? 4.7 : 1.4 + 3.3 * (1 - ramp(t, SLIP, 0.72));
    return [v, tf];
  };

  const render = (t) => {
    // Camera: approach, close, lift; on a slip the cube falls once contact is gone.
    const handY = 20 + 62 * ramp(t, 0, 0.2) - 62 * lift(t); // 82 = pads level with the cube
    const gap = 12 * closure(t);
    el.hand.setAttribute('transform', `translate(0 ${handY})`);
    el.fl.setAttribute('transform', `translate(${gap} 0)`);
    el.fr.setAttribute('transform', `translate(${-gap} 0)`);
    const carried = handY - 82;
    let cubeY = Math.min(0, carried);
    if (mode === 'slip' && t > DROP) {
      const k = clamp((t - DROP) / 0.06);
      cubeY = cubeY * (1 - k * k) + (k >= 1 ? -3 * Math.abs(Math.sin((t - DROP - 0.06) * 60)) * Math.max(0, 1 - (t - 0.88) * 12) : 0);
    } else if (mode === 'slip' && t > SLIP) cubeY += 4 * ramp(t, SLIP, DROP); // barely visible creep
    el.cube.setAttribute('transform', `translate(0 ${cubeY})`);
    const f = force(t);
    const glow = clamp(f / 1.6);
    el.pl.style.opacity = el.pr.style.opacity = (0.15 + 0.85 * glow).toFixed(2);
    el.camNote.textContent = t < 0.2 ? 'Approaching' : t < 0.32 ? 'Closing' : mode === 'slip' && t > DROP ? 'Drop visible on camera' : 'Lifting: looks fine';

    // Force trace.
    const n = Math.max(2, Math.round(t * 120));
    let d = '';
    for (let i = 0; i <= n; i++) { const u = (i / n) * t; d += `${i ? 'L' : 'M'}${px(u).toFixed(1)} ${py(force(u)).toFixed(1)}`; }
    el.line.setAttribute('d', d);
    el.area.setAttribute('d', `${d}L${px(t).toFixed(1)} ${Y0}L${X0} ${Y0}Z`);
    el.head.setAttribute('cx', px(t).toFixed(1));
    el.head.setAttribute('cy', py(f).toFixed(1));
    const showFlag = mode === 'slip' && t > SLIP + 0.04;
    el.flag.classList.toggle('is-on', showFlag);
    el.flag.setAttribute('transform', `translate(${px(SLIP + 0.06).toFixed(1)} ${py(force(SLIP + 0.06)).toFixed(1)})`);

    // Prompt text: header, running summary, last few frames.
    const step = 1 / 16;
    const rows = [];
    for (let u = 0; u <= t + 1e-9; u += step) rows.push(row(u));
    let hold = 0, peak = 0, low = 0, cnt = 0;
    for (let u = 0.3; u <= t; u += step) { const v = force(u); peak = Math.max(peak, v); cnt++; if (v > 0.08) hold += step * SECS; if (v < 0.5) low++; }
    const lines = [
      'Force (0 free space, 1 median grasp):',
      `summary: peak=${fmt(peak)} hold=${hold.toFixed(1)}s low=${cnt ? Math.round((low / cnt) * 100) : 0}%`,
      ...rows.slice(-5),
    ];
    el.prompt.textContent = lines.join('\n');

    const [v, s] = scores(t);
    const set = (bar, num, val) => {
      bar.style.width = val == null ? '0%' : `${((val - 1) / 4) * 100}%`;
      num.textContent = val == null ? '–' : `${val.toFixed(1)}/5`;
    };
    set(el.sv, el.svN, v);
    set(el.st, el.stN, s);
    root.classList.toggle('is-bad', mode === 'slip' && s != null && s < 3);
  };

  // Loop only while on screen.
  let start = 0, raf = 0, visible = false;
  const tick = (now) => {
    if (!start) start = now;
    const e = (now - start) % (CYCLE + PAUSE);
    render(Math.min(1, e / CYCLE));
    raf = requestAnimationFrame(tick);
  };
  const play = () => { if (!raf && !reduceMotion && visible) raf = requestAnimationFrame(tick); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  root.querySelectorAll('[data-tf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.tf;
      root.querySelectorAll('[data-tf]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      start = 0;
      if (reduceMotion) render(1);
    });
  });

  if (reduceMotion) { render(1); return; }
  render(0);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    visible ? play() : stop();
  }, { threshold: 0.15 }).observe(root);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()));
})();
