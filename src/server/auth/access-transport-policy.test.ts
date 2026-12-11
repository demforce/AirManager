import { describe, expect, it } from 'vitest';
import { evaluateTransportSample, fallbackAvailable } from './access-transport-policy';

describe('transport health used for password admission', () => {
  const start = 1_800_000_000_000;
  const target = 'fixture-channel';
  it('requires two fresh, independent observations of the same service, then closes on recovery', () => {
    const first = evaluateTransportSample(null, target, start, 'unavailable');
    expect(fallbackAvailable(first, target, start)).toBe(false);
    const simultaneous = evaluateTransportSample(first, target, start, 'unavailable');
    expect(fallbackAvailable(simultaneous, target, start)).toBe(false);
    const second = evaluateTransportSample(first, target, start + 5000, 'unavailable');
    expect(fallbackAvailable(second, target, start + 5001)).toBe(true);
    expect(fallbackAvailable(second, 'changed-config', start + 5001)).toBe(false);
    expect(fallbackAvailable(second, target, start + 100_000)).toBe(false);
    expect(fallbackAvailable(second, target, start)).toBe(false);
    for (const state of ['healthy', 'unknown'] as const) {
      expect(fallbackAvailable(evaluateTransportSample(second, target, start + 6000, state), target, start + 6000)).toBe(false);
    }
  });
  it('does not carry a stale failure into a new observation or accept corrupt evidence', () => {
    const first = evaluateTransportSample(null, target, start, 'unavailable');
    const next = evaluateTransportSample(first, target, start + 100_000, 'unavailable');
    expect(fallbackAvailable(next, target, start + 100_000)).toBe(false);
    for (const bad of [null, true, { status: 'unavailable' }, {}]) expect(fallbackAvailable(bad, target, start)).toBe(false);
  });
});

it('requires two new failures after an intervening accepted delivery', () => {
  const start = 1_800_000_000_000;
  const first = evaluateTransportSample(null, 'smtp', start, 'unavailable');
  const accepted = start + 4000;
  const next = evaluateTransportSample(first, 'smtp', start + 5000, 'unavailable', accepted);
  expect(fallbackAvailable(next, 'smtp', start + 5000)).toBe(false);
  const corroborated = evaluateTransportSample(next, 'smtp', start + 10_000, 'unavailable', accepted);
  expect(fallbackAvailable(corroborated, 'smtp', start + 10_000)).toBe(true);
});

it('recognizes an explicit service shutdown at the greeting, never a single recipient or auth error', async () => {
  const { monitorSmtpFailure } = await import('./access-transport-policy');
  expect(monitorSmtpFailure({ command: 'CONN', responseCode: 421 })).toBe('unavailable');
  for (const input of [{ command: 'RCPT TO', responseCode: 421 }, { command: 'AUTH', responseCode: 535 },
    { command: 'CONN', code: 'ETIMEDOUT' }, new Error('fixture')]) {
    expect(monitorSmtpFailure(input)).toBe('unknown');
  }
});
