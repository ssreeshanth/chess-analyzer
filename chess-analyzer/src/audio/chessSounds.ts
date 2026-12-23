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
}

function playTones(tones: readonly ToneSpec[]): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const baseTime = ctx.currentTime;
    for (const tone of tones) {
      const start = baseTime + (tone.delay ?? 0);
      const end = start + tone.duration;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = tone.type ?? 'sine';
      osc.frequency.setValueAtTime(tone.freqStart, start);
      if (tone.freqEnd !== undefined && tone.freqEnd > 0) {
        osc.frequency.exponentialRampToValueAtTime(tone.freqEnd, end);
      }

      const peakGain = tone.gain ?? 0.12;
      gainNode.gain.setValueAtTime(peakGain, start);
      gainNode.gain.exponentialRampToValueAtTime(0.001, end);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(start);
      osc.stop(end);
    }
  } catch {
    // Audio playback should never interrupt gameplay or analysis.
  }
}

/**
 * Plays a short synthesized Web Audio cue for a chess move based on SAN notation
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
  if (opts.classification === 'blunder' || opts.classification === 'miss') {
    playTones([
      { freqStart: 220, freqEnd: 150, duration: 0.16, gain: 0.12, type: 'triangle' },
    ]);
    return;
  }

  if (san.includes('+') || san.includes('#')) {
    playTones([
      { freqStart: 660, freqEnd: 880, duration: 0.11, gain: 0.12, type: 'sine' },
    ]);
    return;
  }

  if (san.includes('O-O')) {
    playTones([
      { freqStart: 360, duration: 0.06, delay: 0, gain: 0.1, type: 'triangle' },
      { freqStart: 440, duration: 0.07, delay: 0.07, gain: 0.1, type: 'triangle' },
    ]);
    return;
  }

  if (san.includes('x')) {
    playTones([
      { freqStart: 480, freqEnd: 240, duration: 0.08, gain: 0.13, type: 'triangle' },
    ]);
    return;
  }

  playTones([
    { freqStart: 320, freqEnd: 260, duration: 0.06, gain: 0.1, type: 'sine' },
  ]);
}

/**
 * Plays a synthesized feedback cue for practice mode (`correct` or `retry`).
 * No-ops safely when muted or AudioContext is absent.
 */
export function playPracticeSound(kind: 'correct' | 'retry', muted?: boolean): void {
  if (muted) {
    return;
  }

  if (kind === 'correct') {
    playTones([
      { freqStart: 523.25, duration: 0.09, delay: 0, gain: 0.11, type: 'sine' },
      { freqStart: 659.25, duration: 0.14, delay: 0.08, gain: 0.12, type: 'sine' },
    ]);
    return;
  }

  playTones([
    { freqStart: 280, freqEnd: 210, duration: 0.14, gain: 0.11, type: 'triangle' },
  ]);
}
