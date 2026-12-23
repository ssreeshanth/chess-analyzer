import type { MoveClassification } from '../types/chess';

type AudioContextConstructor = typeof AudioContext;

let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): AudioContextConstructor | null {
  const globalObj = globalThis as typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor;
  };
  if (typeof globalObj.AudioContext === 'function') {
    return globalObj.AudioContext;
  }
  if (typeof globalObj.webkitAudioContext === 'function') {
    return globalObj.webkitAudioContext;
  }
  return null;
}

function getAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    return null;
  }
  try {
    if (!sharedAudioContext || !(sharedAudioContext instanceof Ctor)) {
      sharedAudioContext = new Ctor();
    }
    if (sharedAudioContext.state === 'suspended') {
      void sharedAudioContext.resume().catch(() => {});
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

interface ToneSpec {
  freqStart: number;
  freqEnd?: number;
  duration: number;
  delay?: number;
  gain?: number;
  type?: OscillatorType;
  lowpassFreq?: number;
}

interface NoiseClickSpec {
  centerFreq: number;
  q?: number;
  duration: number;
  delay?: number;
  gain?: number;
}

interface AcousticCue {
  tones: readonly ToneSpec[];
  clicks?: readonly NoiseClickSpec[];
}

function scheduleNoiseClick(ctx: AudioContext, baseTime: number, click: NoiseClickSpec): void {
  if (
    typeof ctx.createBuffer !== 'function' ||
    typeof ctx.createBufferSource !== 'function'
  ) {
    return;
  }

  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * click.duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const channel = buffer.getChannelData(0);

  // Fast decaying deterministic white noise creates a dry wood-on-wood transient.
  let seed = 0x1234567;
  for (let i = 0; i < frameCount; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    const decay = Math.pow(1 - i / frameCount, 2.6);
    channel[i] = white * decay;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const start = baseTime + (click.delay ?? 0);
  const end = start + click.duration;
  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(click.gain ?? 0.22, start);
  gainNode.gain.exponentialRampToValueAtTime(0.001, end);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(click.centerFreq, start);
    filter.Q.setValueAtTime(click.q ?? 2.0, start);
    src.connect(filter);
    filter.connect(gainNode);
  } else {
    src.connect(gainNode);
  }

  gainNode.connect(ctx.destination);
  src.start(start);
  src.stop(end);
}

function playCue(cue: AcousticCue): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const baseTime = ctx.currentTime;

    for (const click of cue.clicks ?? []) {
      scheduleNoiseClick(ctx, baseTime, click);
    }

    for (const tone of cue.tones) {
      const start = baseTime + (tone.delay ?? 0);
      const end = start + tone.duration;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = tone.type ?? 'triangle';
      osc.frequency.setValueAtTime(tone.freqStart, start);
      if (tone.freqEnd !== undefined && tone.freqEnd > 0) {
        osc.frequency.exponentialRampToValueAtTime(tone.freqEnd, end);
      }

      const peakGain = tone.gain ?? 0.16;
      gainNode.gain.setValueAtTime(peakGain, start);
      gainNode.gain.exponentialRampToValueAtTime(0.001, end);

      if (tone.lowpassFreq && typeof ctx.createBiquadFilter === 'function') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(tone.lowpassFreq, start);
        osc.connect(filter);
        filter.connect(gainNode);
      } else {
        osc.connect(gainNode);
      }

      gainNode.connect(ctx.destination);
      osc.start(start);
      osc.stop(end);
    }
  } catch {
    // Audio playback should never interrupt gameplay or analysis.
  }
}

const WOOD_MOVE_CUE: AcousticCue = {
  clicks: [{ centerFreq: 980, q: 2.2, duration: 0.028, gain: 0.2 }],
  tones: [
    {
      freqStart: 195,
      freqEnd: 82,
      duration: 0.052,
      gain: 0.18,
      type: 'triangle',
      lowpassFreq: 560,
    },
  ],
};

const WOOD_CAPTURE_CUE: AcousticCue = {
  clicks: [
    { centerFreq: 1650, q: 1.7, duration: 0.036, gain: 0.28 },
    { centerFreq: 860, q: 2.1, duration: 0.024, delay: 0.018, gain: 0.14 },
  ],
  tones: [
    {
      freqStart: 285,
      freqEnd: 98,
      duration: 0.058,
      gain: 0.22,
      type: 'triangle',
      lowpassFreq: 900,
    },
    {
      freqStart: 165,
      freqEnd: 84,
      duration: 0.042,
      delay: 0.016,
      gain: 0.12,
      type: 'sine',
      lowpassFreq: 520,
    },
  ],
};

/**
 * Plays a Chess.com-style wooden board acoustic cue based on SAN notation
 * and optional move classification. No-ops safely when muted or AudioContext is absent.
 */
export function playChessMoveSound(opts: {
  san?: string;
  classification?: MoveClassification;
  muted?: boolean;
}): void {
  if (opts.muted) {
    return;
  }

  const san = opts.san ?? '';
  const isCapture = san.includes('x');

  if (opts.classification === 'blunder' || opts.classification === 'miss') {
    playCue({
      clicks: [{ centerFreq: 760, q: 2.4, duration: 0.028, gain: 0.18 }],
      tones: [
        {
          freqStart: 165,
          freqEnd: 92,
          duration: 0.085,
          gain: 0.18,
          type: 'triangle',
          lowpassFreq: 420,
        },
        {
          freqStart: 140,
          freqEnd: 82,
          duration: 0.11,
          delay: 0.08,
          gain: 0.14,
          type: 'triangle',
          lowpassFreq: 380,
        },
      ],
    });
    return;
  }

  if (san.includes('#')) {
    playCue({
      clicks: [{ centerFreq: isCapture ? 1600 : 1020, q: 1.9, duration: 0.032, gain: 0.24 }],
      tones: [
        {
          freqStart: 220,
          freqEnd: 92,
          duration: 0.055,
          gain: 0.18,
          type: 'triangle',
          lowpassFreq: 650,
        },
        { freqStart: 587.33, duration: 0.11, delay: 0.015, gain: 0.11, type: 'sine' },
        { freqStart: 880, duration: 0.18, delay: 0.08, gain: 0.12, type: 'sine' },
      ],
    });
    return;
  }

  if (san.includes('+')) {
    playCue({
      clicks: [{ centerFreq: isCapture ? 1580 : 1050, q: 1.9, duration: 0.03, gain: 0.22 }],
      tones: [
        {
          freqStart: 215,
          freqEnd: 90,
          duration: 0.05,
          gain: 0.17,
          type: 'triangle',
          lowpassFreq: 620,
        },
        { freqStart: 740, freqEnd: 784, duration: 0.14, delay: 0.012, gain: 0.11, type: 'sine' },
      ],
    });
    return;
  }

  if (san.includes('O-O')) {
    playCue({
      clicks: [
        { centerFreq: 950, q: 2.2, duration: 0.026, delay: 0, gain: 0.19 },
        { centerFreq: 1080, q: 2.2, duration: 0.026, delay: 0.092, gain: 0.2 },
      ],
      tones: [
        {
          freqStart: 190,
          freqEnd: 82,
          duration: 0.05,
          delay: 0,
          gain: 0.17,
          type: 'triangle',
          lowpassFreq: 540,
        },
        {
          freqStart: 225,
          freqEnd: 94,
          duration: 0.052,
          delay: 0.092,
          gain: 0.17,
          type: 'triangle',
          lowpassFreq: 600,
        },
      ],
    });
    return;
  }

  if (san.includes('=')) {
    playCue({
      clicks: [{ centerFreq: isCapture ? 1600 : 1060, q: 1.8, duration: 0.03, gain: 0.22 }],
      tones: [
        {
          freqStart: 210,
          freqEnd: 92,
          duration: 0.05,
          gain: 0.17,
          type: 'triangle',
          lowpassFreq: 600,
        },
        { freqStart: 523.25, duration: 0.08, delay: 0.02, gain: 0.1, type: 'sine' },
        { freqStart: 783.99, duration: 0.13, delay: 0.075, gain: 0.11, type: 'sine' },
      ],
    });
    return;
  }

  if (isCapture) {
    playCue(WOOD_CAPTURE_CUE);
    return;
  }

  playCue(WOOD_MOVE_CUE);
}

/**
 * Plays a Chess.com-style feedback cue for practice mode (`correct` or `retry`).
 * No-ops safely when muted or AudioContext is absent.
 */
export function playPracticeSound(kind: 'correct' | 'retry', muted?: boolean): void {
  if (muted) {
    return;
  }

  if (kind === 'correct') {
    playCue({
      clicks: [{ centerFreq: 1100, q: 2.0, duration: 0.022, gain: 0.12 }],
      tones: [
        { freqStart: 523.25, duration: 0.085, delay: 0, gain: 0.11, type: 'sine' },
        { freqStart: 659.25, duration: 0.11, delay: 0.07, gain: 0.12, type: 'sine' },
        { freqStart: 783.99, duration: 0.16, delay: 0.14, gain: 0.12, type: 'sine' },
      ],
    });
    return;
  }

  playCue({
    clicks: [{ centerFreq: 700, q: 2.2, duration: 0.024, gain: 0.15 }],
    tones: [
      {
        freqStart: 175,
        freqEnd: 110,
        duration: 0.075,
        delay: 0,
        gain: 0.15,
        type: 'triangle',
        lowpassFreq: 420,
      },
      {
        freqStart: 150,
        freqEnd: 95,
        duration: 0.09,
        delay: 0.075,
        gain: 0.13,
        type: 'triangle',
        lowpassFreq: 380,
      },
    ],
  });
}
