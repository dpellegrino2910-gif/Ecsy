import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FEEDBACK_SETTINGS,
  FEEDBACK_PATTERNS,
  parseFeedbackSettings,
} from './feedback.ts';

test('parseFeedbackSettings returns defaults on missing or invalid JSON', () => {
  assert.deepEqual(parseFeedbackSettings(null), DEFAULT_FEEDBACK_SETTINGS);
  assert.deepEqual(parseFeedbackSettings('not-json'), DEFAULT_FEEDBACK_SETTINGS);
  assert.deepEqual(parseFeedbackSettings('{}'), DEFAULT_FEEDBACK_SETTINGS);
});

test('parseFeedbackSettings preserves valid boolean overrides', () => {
  assert.deepEqual(
    parseFeedbackSettings(JSON.stringify({ soundEnabled: false, hapticsEnabled: true })),
    { soundEnabled: false, hapticsEnabled: true }
  );
  assert.deepEqual(
    parseFeedbackSettings(JSON.stringify({ soundEnabled: 'nope', hapticsEnabled: false })),
    { soundEnabled: true, hapticsEnabled: false }
  );
});

test('every feedback pattern defines valid vibration and audio steps', () => {
  const kinds = Object.keys(FEEDBACK_PATTERNS) as Array<keyof typeof FEEDBACK_PATTERNS>;
  assert.ok(kinds.includes('pay'));
  assert.ok(kinds.includes('tap'));
  assert.ok(kinds.includes('save'));
  assert.ok(kinds.includes('undo'));
  assert.ok(kinds.includes('delete'));

  for (const kind of kinds) {
    const pattern = FEEDBACK_PATTERNS[kind];
    assert.ok(pattern.vibration.length > 0);
    assert.ok(pattern.tones.length > 0);
    for (const tone of pattern.tones) {
      assert.ok(tone.frequency > 0);
      assert.ok(tone.durationSec > 0);
      assert.ok(tone.gain > 0 && tone.gain <= 0.5);
    }
  }
  assert.ok(FEEDBACK_PATTERNS.pay.tones.length >= 2);
});
