"use client";

/**
 * Tiny synthesized sound effects (Web Audio) — no audio files to download.
 * Browsers only allow sound after a tap, so `unlockAudio()` runs on the first
 * pointer press. Muting is remembered per device.
 */

let ctx: AudioContext | null = null;
const MUTE_KEY = "gn:sfx-muted";

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  audio();
}

function tone(
  freq: number,
  at: number,
  dur: number,
  { type = "triangle", gain = 0.18, to }: { type?: OscillatorType; gain?: number; to?: number } = {},
) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const play = (fn: () => void) => {
  if (!isMuted()) fn();
};

export const sfx = {
  /** Rising arpeggio + sparkle: a number was cracked. */
  success: () =>
    play(() => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.22, { gain: 0.2 }));
      tone(1568, 0.36, 0.45, { type: "sine", gain: 0.12 });
      tone(2093, 0.42, 0.4, { type: "sine", gain: 0.08 });
    }),
  /** Short beep: a wrong guess. */
  beep: () => play(() => tone(660, 0, 0.12, { type: "square", gain: 0.07 })),
  /** Descending buzzer: time ran out / your number got cracked. */
  fail: () =>
    play(() => {
      tone(392, 0, 0.22, { type: "sawtooth", gain: 0.1, to: 330 });
      tone(311, 0.24, 0.42, { type: "sawtooth", gain: 0.1, to: 196 });
    }),
  /** Quick upward swoosh + chime: a new truth/dare card flips in. */
  reveal: () =>
    play(() => {
      tone(300, 0, 0.18, { type: "sine", gain: 0.08, to: 900 });
      tone(880, 0.14, 0.3, { gain: 0.14 });
      tone(1318.5, 0.2, 0.35, { type: "sine", gain: 0.08 });
    }),
  /** Two-note ding: the picker landed on the next player. */
  ding: () =>
    play(() => {
      tone(784, 0, 0.18, { gain: 0.14 });
      tone(1175, 0.1, 0.35, { gain: 0.12 });
    }),
  /** Soft clock tick for the last seconds of the hourglass. */
  tick: () => play(() => tone(1500, 0, 0.04, { type: "square", gain: 0.035 })),
  /** Alarm: three fast beeps, then the buzzer — time's up. */
  alarm: () =>
    play(() => {
      [0, 0.14, 0.28].forEach((at) => tone(880, at, 0.1, { type: "square", gain: 0.08 }));
      tone(330, 0.46, 0.5, { type: "sawtooth", gain: 0.1, to: 150 });
    }),
  /** Loud doorbell, twice: your opponent has played — your turn. */
  yourTurn: () =>
    play(() => {
      [0, 0.55].forEach((at) => {
        tone(1318.5, at, 0.32, { type: "square", gain: 0.16 });
        tone(1318.5, at, 0.32, { gain: 0.3 });
        tone(987.8, at + 0.2, 0.5, { type: "square", gain: 0.14 });
        tone(987.8, at + 0.2, 0.5, { gain: 0.3 });
      });
      tone(1975.5, 1.05, 0.5, { type: "sine", gain: 0.18 });
    }),
  /** Glass clink: shot taken. */
  clink: () =>
    play(() => {
      tone(2637, 0, 0.25, { type: "sine", gain: 0.1 });
      tone(3520, 0.01, 0.2, { type: "sine", gain: 0.06 });
      tone(2637, 0.12, 0.3, { type: "sine", gain: 0.07 });
    }),
};
