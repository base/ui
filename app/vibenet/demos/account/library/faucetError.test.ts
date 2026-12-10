import { describe, expect, it } from 'vitest';

import { VibenetApiError } from '../../../library/client';
import { faucetErrorReason } from './faucetError';

describe('faucetErrorReason', () => {
  it("shows the faucet's own reason for a cooldown", () => {
    expect(faucetErrorReason(new VibenetApiError('IP rate limited. Try again in 6s.', 429))).toBe(
      'IP rate limited. Try again in 6s.',
    );
  });

  it('explains a 429 that came back without a reason', () => {
    const err = new VibenetApiError('vibenet API request to /api/vibenet/faucet/drip failed (429)', 429);
    expect(faucetErrorReason(err)).toBe('Rate limited. Wait a few seconds and try again.');
  });

  it('names the status for other bodiless API errors', () => {
    const err = new VibenetApiError('vibenet API request to /api/vibenet/faucet/drip failed (502)', 502);
    expect(faucetErrorReason(err)).toBe('The faucet returned an error (502). Please try again shortly.');
  });

  it('reports a network failure', () => {
    expect(faucetErrorReason(new TypeError('Failed to fetch'))).toBe(
      "Couldn't reach the faucet. Check your connection and try again.",
    );
  });

  it('falls back to the error message, then a generic hint', () => {
    expect(faucetErrorReason(new Error('boom'))).toBe('boom');
    expect(faucetErrorReason('nope')).toBe('Please try again shortly.');
  });
});
