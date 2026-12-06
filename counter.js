/* Rep counter and signal filter. Shared by the app (browser) and tools/tune.js (Node), so the tuning replays exactly what the app does. */
(function (root) {
  const DEFAULT_K = { rise: 0.35, minRise: 0.07, tempo: 0.6, fast: 0.25 };
  const clamp01 = v => Math.max(0, Math.min(1, v));
  // Adaptive low-pass (One Euro): smooths jitter at rest, follows fast movement almost without lag. Time-based, so frame rate does not matter.
  function oneEuro(minCut = 8, beta = 2, dCut = 3) {
    let xp = null, dxp = 0, tp = 0;
    const al = (fc, dt) => { const r = 2 * Math.PI * fc * dt; return r / (r + 1); };
    const f = (x, t) => {
      if (xp == null) { xp = x; tp = t; return x; }
      const dt = Math.max(1e-3, t - tp); tp = t;
      dxp += al(dCut, dt) * ((x - xp) / dt - dxp);
      xp += al(minCut + beta * Math.abs(dxp), dt) * (x - xp);
      return xp;
    };
    f.reset = () => { xp = null; dxp = 0; tp = 0; };
    return f;
  }
  // k: rise = share of the required depth you must come back up before a rep counts, minRise = absolute minimum rise,
  //    tempo = a rep faster than this share of your usual interval is a glitch (0 = off), fast = how much the depth requirement relaxes for fast reps.
  function createCounter(depthReq = 0.25, k) {
    const c = { reps: 0, state: 'up', peak: null, low: null, bottom: null, tDown: 0, tUp: 0, tLast: 0, depthReq, lastRep: -1e9, ivs: [], k: Object.assign({}, DEFAULT_K, k) };
    c.reset = () => { c.reps = 0; c.state = 'up'; c.peak = null; c.low = null; c.bottom = null; c.ivs = []; c.lastRep = -1e9; };
    // x: 1 = arms extended (top), lower = chest closer to the floor. t in seconds.
    // Returns 'rep' | 'shallow' | null. A rep counts as soon as the way back up has clearly begun after a deep enough bottom.
    c.update = (x, t) => {
      const K = c.k, dt = c.tLast ? Math.min(0.5, t - c.tLast) : 0; c.tLast = t;
      if (c.peak == null) { c.peak = x; c.low = x; c.tUp = t; return null; }
      const d = c.depthReq;
      if (c.state === 'up') {
        if (x >= c.peak) { c.peak = x; c.low = x; c.tUp = t; }
        else {
          if (x < c.low) c.low = x;
          // the top reference slowly follows the body when you rest near the top (not when you are going down)
          if (t - c.tUp > 1.5 && c.peak - x < d * 0.4) c.peak -= (c.peak - x) * Math.min(1, 0.6 * dt);
        }
        // fast reps look shallower to the camera (blur, model lag), so the required depth shrinks with speed
        const v = (c.peak - x) / Math.max(0.05, t - c.tUp), dEff = d * (1 - K.fast * clamp01((v - 0.8) / 1.2));
        if (x < c.peak - dEff) { c.state = 'down'; c.bottom = x; c.tDown = c.tUp; return null; }
        // partial dip: went down at least half the required depth, then clearly came back up
        if (c.peak - c.low > Math.max(0.07, d * 0.5) && x > c.low + Math.max(0.05, d * 0.3)) {
          const shallow = c.peak - c.low; c.low = x; c.peak = Math.max(x, c.peak - shallow * 0.5);
          return 'shallow';
        }
        return null;
      }
      if (x < c.bottom) c.bottom = x;
      if (x > c.bottom + Math.max(K.minRise, d * K.rise)) {
        const amp = c.peak - c.bottom;
        c.state = 'up'; c.peak = x; c.low = x; c.tUp = t;
        if (t - c.tDown > 0.12 && t - c.lastRep > 0.25) {
          // tempo guard: once your rhythm is known, a rep that follows the last one far too fast is a landmark glitch
          const iv = t - c.lastRep, haveIv = c.reps > 0 && c.ivs.length >= 5, med = haveIv ? c.ivs.slice().sort((a, b) => a - b)[c.ivs.length >> 1] : 0;
          if (haveIv && K.tempo > 0 && iv < K.tempo * med) return null;
          if (c.reps > 0) { c.ivs.push(Math.min(iv, med ? 2.5 * med : iv)); if (c.ivs.length > 8) c.ivs.shift(); }
          c.reps++; c.lastRep = t; c.lastAmp = amp; return 'rep';
        }
      }
      return null;
    };
    return c;
  }
  // Phone on the body (pocket, armband): vertical acceleration -> relative height. Gravity and drift are removed with leaky filters, so only the
  // up and down of a rep remains. Returns x: 1 = low (hanging), smaller = higher up. sign: -1 on devices that report gravity with the other sign.
  function motionTracker(sign = 1, scale = 0.3) {
    const m = { g: null, v: 0, h: 0, t: 0 };
    m.reset = () => { m.v = 0; m.h = 0; m.t = 0; };
    m.update = (a, t) => {   // a = accelerationIncludingGravity {x,y,z}
      if (!m.t) { m.t = t; if (!m.g) m.g = { x: a.x, y: a.y, z: a.z }; return 1; }
      const dt = Math.min(0.1, Math.max(1e-3, t - m.t)); m.t = t;
      const al = 1 - Math.exp(-dt / 1.5), g = m.g;
      g.x += al * (a.x - g.x); g.y += al * (a.y - g.y); g.z += al * (a.z - g.z);
      const gn = Math.hypot(g.x, g.y, g.z) || 1;
      const av = sign * ((a.x - g.x) * g.x + (a.y - g.y) * g.y + (a.z - g.z) * g.z) / gn;   // m/s^2 along gravity, up = positive
      m.v = m.v * Math.exp(-dt / 1.0) + av * dt;
      m.h = m.h * Math.exp(-dt / 2.0) + m.v * dt;
      return Math.min(1, 1 - m.h / scale);   // below the start height does not count
    };
    return m;
  }
  // Background adaptation: scale factor for the depth presets from the amplitudes (top minus bottom) of recently counted reps.
  // Needs >= 5 reps; the required depth becomes 60% of the median amplitude (same rule as manual calibration), clamped to 0.6..1.6 x the preset.
  function autoFactor(amps, base) {
    if (!amps || amps.length < 5 || !(base > 0)) return 1;
    const m = amps.slice().sort((a, b) => a - b)[amps.length >> 1];
    return Math.max(0.6, Math.min(1.6, m * 0.6 / base));
  }
  const api = { autoFactor, oneEuro, createCounter, DEFAULT_K, motionTracker };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
