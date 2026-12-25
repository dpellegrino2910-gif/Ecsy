export type FeedbackKind = 'tap' | 'pay' | 'save' | 'undo' | 'delete';

export interface FeedbackSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

export const FEEDBACK_STORAGE_KEY = 'ecsy_feedback_settings';

export const DEFAULT_FEEDBACK_SETTINGS: FeedbackSettings = {
  soundEnabled: true,
  hapticsEnabled: true,
};

interface ToneStep {
  frequency: number;
  endFrequency?: number;
  startOffsetSec: number;
  durationSec: number;
  gain: number;
  type: OscillatorType;
}

export interface FeedbackPattern {
  vibration: number[];
  tones: ToneStep[];
}

export const FEEDBACK_PATTERNS: Record<FeedbackKind, FeedbackPattern> = {
  tap: {
    vibration: [10],
    tones: [
      {
        frequency: 620,
        endFrequency: 480,
        startOffsetSec: 0,
        durationSec: 0.028,
        gain: 0.045,
        type: 'triangle',
      },
    ],
  },
  save: {
    vibration: [18],
    tones: [
      {
        frequency: 523.25, // C5
        startOffsetSec: 0,
        durationSec: 0.075,
        gain: 0.08,
        type: 'sine',
      },
      {
        frequency: 659.25, // E5
        startOffsetSec: 0.055,
        durationSec: 0.11,
        gain: 0.07,
        type: 'sine',
      },
    ],
  },
  pay: {
    vibration: [22, 42, 34],
    tones: [
      {
        frequency: 587.33, // D5
        startOffsetSec: 0,
        durationSec: 0.085,
        gain: 0.11,
        type: 'sine',
      },
      {
        frequency: 880, // A5
        startOffsetSec: 0.075,
        durationSec: 0.16,
        gain: 0.12,
        type: 'sine',
      },
    ],
  },
  undo: {
    vibration: [15, 25, 15],
    tones: [
      {
        frequency: 493.88, // B4
        endFrequency: 369.99, // F#4
        startOffsetSec: 0,
        durationSec: 0.11,
        gain: 0.075,
        type: 'triangle',
      },
    ],
  },
  delete: {
    vibration: [28],
    tones: [
      {
        frequency: 392, // G4
        endFrequency: 246.94, // B3
        startOffsetSec: 0,
        durationSec: 0.12,
        gain: 0.075,
        type: 'triangle',
      },
    ],
  },
};

export function parseFeedbackSettings(raw: string | null): FeedbackSettings {
  if (!raw) return { ...DEFAULT_FEEDBACK_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<FeedbackSettings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_FEEDBACK_SETTINGS.soundEnabled,
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean'
          ? parsed.hapticsEnabled
          : DEFAULT_FEEDBACK_SETTINGS.hapticsEnabled,
    };
  } catch {
    return { ...DEFAULT_FEEDBACK_SETTINGS };
  }
}

export function getFeedbackSettings(): FeedbackSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_FEEDBACK_SETTINGS };
  try {
    return parseFeedbackSettings(window.localStorage.getItem(FEEDBACK_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_FEEDBACK_SETTINGS };
  }
}

export function saveFeedbackSettings(next: FeedbackSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay errors outside user gesture
    });
  }
  return sharedAudioCtx;
}

export function playTonePattern(pattern: FeedbackPattern): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const step of pattern.tones) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.type;
      const start = now + step.startOffsetSec;
      const end = start + step.durationSec;

      osc.frequency.setValueAtTime(step.frequency, start);
      if (typeof step.endFrequency === 'number') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, step.endFrequency), end);
      }

      // Quick attack + smooth exponential fade to avoid audible clicks
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(step.gain, start + Math.min(0.01, step.durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.015);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }
}

export function triggerVibration(pattern: number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Some browsers disallow vibration without gesture or on unsupported hardware
  }
}

/**
 * Plays synthesized audio and/or haptic vibration according to saved device settings.
 * Call synchronously inside click handlers so mobile browsers allow Web Audio playback.
 */
export function playFeedback(
  kind: FeedbackKind,
  override?: Partial<FeedbackSettings>
): void {
  const current = getFeedbackSettings();
  const soundEnabled = override?.soundEnabled ?? current.soundEnabled;
  const hapticsEnabled = override?.hapticsEnabled ?? current.hapticsEnabled;
  const pattern = FEEDBACK_PATTERNS[kind];

  if (hapticsEnabled) {
    triggerVibration(pattern.vibration);
  }
  if (soundEnabled) {
    playTonePattern(pattern);
  }
}
