import { VibenetApiError } from '../../../library/client';

// The message client.ts falls back to when an error response has no `error` body.
const GENERIC_API_ERROR = /^vibenet API request to .* failed \(\d+\)$/;

/**
 * A short, user-facing reason a faucet drip failed. The faucet explains its own
 * refusals (e.g. "IP rate limited. Try again in 6s."), so that text is shown as
 * is; only a bodiless response or a network failure gets a generic reason.
 */
export function faucetErrorReason(err: unknown): string {
  if (err instanceof VibenetApiError) {
    if (err.message && !GENERIC_API_ERROR.test(err.message)) return err.message;
    if (err.status === 429) return 'Rate limited. Wait a few seconds and try again.';
    return `The faucet returned an error (${err.status}). Please try again shortly.`;
  }
  if (err instanceof TypeError) return "Couldn't reach the faucet. Check your connection and try again.";
  return err instanceof Error && err.message ? err.message : 'Please try again shortly.';
}
