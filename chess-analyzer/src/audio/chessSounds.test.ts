import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playChessMoveSound, playPracticeSound } from './chessSounds';

interface MockOscillator {
  type: OscillatorType;
  frequency: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface MockGain {
  gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
}

function createMockAudioContext() {
  const oscillators: MockOscillator[] = [];
  const gains: MockGain[] = [];

  class MockAudioContext {
    currentTime = 1.0;
    state: AudioContextState = 'running';
    destination = {} as AudioDestinationNode;
    resume = vi.fn().mockResolvedValue(undefined);

    createOscillator = vi.fn(() => {
      const osc: MockOscillator = {
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    });

    createGain = vi.fn(() => {
      const gain: MockGain = {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    });
  }

  return { MockAudioContext, oscillators, gains };
}

describe('chessSounds', () => {
  const originalAudioContext = globalThis.AudioContext;
  const originalWebkit = (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext;

  beforeEach(() => {
    delete (globalThis as { AudioContext?: unknown }).AudioContext;
    delete (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext;
  });

  afterEach(() => {
    if (originalAudioContext) {
      globalThis.AudioContext = originalAudioContext;
    } else {
      delete (globalThis as { AudioContext?: unknown }).AudioContext;
    }
    if (originalWebkit !== undefined) {
      (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext = originalWebkit;
    } else {
      delete (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext;
    }
    vi.restoreAllMocks();
  });

  it('no-ops cleanly when AudioContext is absent', () => {
    expect(() => playChessMoveSound({ san: 'e4' })).not.toThrow();
    expect(() => playPracticeSound('correct')).not.toThrow();
    expect(() => playPracticeSound('retry')).not.toThrow();
  });

  it('no-ops when muted is true', () => {
    const { MockAudioContext, oscillators } = createMockAudioContext();
    globalThis.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    playChessMoveSound({ san: 'Qxf7#', classification: 'blunder', muted: true });
    playPracticeSound('correct', true);

    expect(oscillators).toHaveLength(0);
  });

  it('uses webkitAudioContext fallback when AudioContext is unavailable', () => {
    const { MockAudioContext, oscillators } = createMockAudioContext();
    (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext = MockAudioContext;

    playChessMoveSound({ san: 'Nf3' });

    expect(oscillators.length).toBeGreaterThanOrEqual(1);
    expect(oscillators[0].start).toHaveBeenCalled();
    expect(oscillators[0].stop).toHaveBeenCalled();
  });

  it('produces distinct cues for regular move, capture, check, castle, and blunder/miss', () => {
    const { MockAudioContext, oscillators } = createMockAudioContext();
    globalThis.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    playChessMoveSound({ san: 'e4' });
    const moveFreq = oscillators.at(-1)!.frequency.setValueAtTime.mock.calls[0][0];

    playChessMoveSound({ san: 'Nxd4' });
    const captureFreq = oscillators.at(-1)!.frequency.setValueAtTime.mock.calls[0][0];

    playChessMoveSound({ san: 'Qh5+' });
    const checkFreq = oscillators.at(-1)!.frequency.setValueAtTime.mock.calls[0][0];

    const beforeCastle = oscillators.length;
    playChessMoveSound({ san: 'O-O' });
    const castleCount = oscillators.length - beforeCastle;

    playChessMoveSound({ san: 'Qf3', classification: 'blunder' });
    const blunderFreq = oscillators.at(-1)!.frequency.setValueAtTime.mock.calls[0][0];

    expect(new Set([moveFreq, captureFreq, checkFreq, blunderFreq]).size).toBeGreaterThanOrEqual(3);
    expect(castleCount).toBe(2);
  });

  it('produces distinct cues for practice correct and retry sounds', () => {
    const { MockAudioContext, oscillators } = createMockAudioContext();
    globalThis.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    playPracticeSound('correct');
    const correctFreqs = oscillators.map((o) => o.frequency.setValueAtTime.mock.calls[0][0]);

    const beforeRetry = oscillators.length;
    playPracticeSound('retry');
    const retryFreqs = oscillators
      .slice(beforeRetry)
      .map((o) => o.frequency.setValueAtTime.mock.calls[0][0]);

    expect(correctFreqs.length).toBeGreaterThanOrEqual(2);
    expect(correctFreqs[1]).toBeGreaterThan(correctFreqs[0]);
    expect(retryFreqs.length).toBeGreaterThanOrEqual(1);
    expect(retryFreqs[0]).toBeLessThan(correctFreqs[0]);
  });
});
