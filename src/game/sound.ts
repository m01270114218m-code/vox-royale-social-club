// Small synthesized sound effects; only call from event handlers or effects.

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0) {
  const a = audio();
  if (!a) return;
  const start = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(a.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const sound = {
  bet: () => {
    tone(1250, 0.09, "triangle", 0.12);
    tone(1700, 0.12, "triangle", 0.1, 0.05);
  },
  hop: () => tone(620, 0.05, "square", 0.04),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, "triangle", 0.14, i * 0.11)),
  lose: () => {
    tone(300, 0.22, "sine", 0.1);
    tone(220, 0.3, "sine", 0.1, 0.16);
  },
};
