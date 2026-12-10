import { describe, expect, it } from 'vitest';

import { insufficientBalanceMessage } from './balance';

const token = { decimals: 18, symbol: 'REPRO' };
const units = (n: bigint) => n * 10n ** 18n;

describe('insufficientBalanceMessage', () => {
  it('rejects an amount above the balance and names the balance', () => {
    expect(insufficientBalanceMessage(units(100n), units(1000n), token)).toBe(
      'Amount exceeds your balance of 100 REPRO.',
    );
  });

  it('allows an amount equal to or below the balance', () => {
    expect(insufficientBalanceMessage(units(100n), units(100n), token)).toBeNull();
    expect(insufficientBalanceMessage(units(100n), 1n, token)).toBeNull();
  });

  it('rejects any positive amount from an empty balance', () => {
    expect(insufficientBalanceMessage(0n, 1n, { decimals: 6, symbol: 'USDX' })).toBe(
      'Amount exceeds your balance of 0 USDX.',
    );
  });
});
