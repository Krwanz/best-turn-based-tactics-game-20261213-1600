// Procedural WebAudio sound: every effect is oscillators and filtered noise,
// no audio files. The context starts on the first user gesture; M mutes.

export function createAudio() {
  let context = null;
  let muted = false;
  let unlocked = false; // no AudioContext before the first user gesture

  function ensure() {
    if (!unlocked) return null;
    if (!context) {
      try { context = new (window.AudioContext || window.webkitAudioContext)(); } catch { context = null; }
    }
    if (context?.state === 'suspended') context.resume();
    return context;
  }

  function tone(freq, seconds, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
    if (muted || !ensure()) return;
    const t = context.currentTime + delay;
    const osc = context.createOscillator();
    const amp = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + seconds);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(amp).connect(context.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }

  function noise(seconds, { gain = 0.1, delay = 0, low = 400, high = 2400 } = {}) {
    if (muted || !ensure()) return;
    const t = context.currentTime + delay;
    const buffer = context.createBuffer(1, Math.max(1, context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(high, t);
    filter.frequency.exponentialRampToValueAtTime(low, t + seconds);
    const amp = context.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(amp).connect(context.destination);
    source.start(t);
  }

  return {
    unlock() { unlocked = true; ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted: () => muted,
    select() { tone(660, 0.07, { type: 'triangle', gain: 0.06 }); },
    move() { noise(0.16, { gain: 0.05, low: 300, high: 900 }); },
    swing() { noise(0.14, { gain: 0.09, low: 500, high: 3200 }); },
    hit() { tone(160, 0.16, { type: 'square', gain: 0.1, slide: -90 }); noise(0.12, { gain: 0.08 }); },
    crit() { tone(220, 0.22, { type: 'sawtooth', gain: 0.12, slide: -140 }); tone(880, 0.18, { type: 'triangle', gain: 0.08, delay: 0.03 }); },
    miss() { noise(0.2, { gain: 0.06, low: 900, high: 3600 }); },
    heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.24, { type: 'sine', gain: 0.07, delay: i * 0.08 })); },
    blast() { noise(0.45, { gain: 0.16, low: 90, high: 1600 }); tone(70, 0.4, { type: 'sine', gain: 0.16, slide: -30 }); },
    bell() { tone(196, 1.1, { type: 'sine', gain: 0.14 }); tone(294, 0.9, { type: 'sine', gain: 0.07, delay: 0.02 }); tone(392, 0.7, { type: 'sine', gain: 0.05, delay: 0.04 }); },
    death() { tone(320, 0.4, { type: 'triangle', gain: 0.1, slide: -220 }); },
    turn() { tone(440, 0.09, { type: 'triangle', gain: 0.05 }); tone(587, 0.1, { type: 'triangle', gain: 0.05, delay: 0.07 }); },
    victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.42, { type: 'triangle', gain: 0.1, delay: i * 0.14 })); },
    defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.09, delay: i * 0.18 })); },
  };
}
