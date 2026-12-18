(function (root) {
  'use strict';

  const clamp = (value) => Math.max(0, Math.min(1, value));
  const smooth = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function createTimeline() {
    let state = 'closed';
    let elapsed = 0;
    let lid = 0;
    let mist = 0;
    let startLid = 0;
    let startMist = 0;

    return {
      open() {
        if (state !== 'closed') return;
        state = 'opening';
        elapsed = 0;
      },
      collect() {
        if (state !== 'open' && state !== 'opening') return;
        startLid = lid;
        startMist = mist;
        state = 'collecting';
        elapsed = 0;
      },
      update(delta) {
        if (!Number.isFinite(delta) || delta < 0) return;
        elapsed += delta;
        if (state === 'opening') {
          lid = smooth(elapsed / 1.4);
          mist = smooth((elapsed - 0.55) / 2.45);
          if (elapsed >= 3) state = 'open';
        } else if (state === 'collecting') {
          mist = startMist * (1 - smooth(elapsed / 5));
          if (elapsed >= 5) {
            mist = 0;
            state = 'closing';
            elapsed = 0;
          }
        } else if (state === 'closing') {
          lid = startLid * (1 - smooth(elapsed / 1.2));
          if (elapsed >= 1.2) {
            lid = 0;
            state = 'closed';
            elapsed = 0;
          }
        }
      },
      snapshot() {
        return { state, lid, mist };
      },
      mistPose() {
        const returning = state === 'collecting' || state === 'closing';
        const scale = Math.pow(returning ? startMist : mist, 0.72);
        const collection = state === 'collecting' ? smooth(elapsed / 5) : state === 'closing' ? 1 : 0;
        return {
          scale,
          centerY: 1.97 + 1.12 * scale - (0.35 + 2.5 * scale) * collection,
          stretch: 1 + Math.sin(collection * Math.PI) * 0.24,
          collection
        };
      }
    };
  }

  root.MistTimeline = { createTimeline };
  if (typeof module !== 'undefined' && module.exports) module.exports = { createTimeline };
})(typeof window !== 'undefined' ? window : globalThis);
