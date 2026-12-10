import type { Address } from 'viem';

import { formatTokenAmount } from '../../account/shared';
import { client } from './constants';
import { b20Abi } from './protocol';
import type { TokenInfo } from './types';

/** The error to show when `value` exceeds `balance`, or null when it fits. */
export function insufficientBalanceMessage(
  balance: bigint,
  value: bigint,
  token: Pick<TokenInfo, 'decimals' | 'symbol'>,
): string | null {
  if (value <= balance) return null;
  return `Amount exceeds your balance of ${formatTokenAmount(balance, token.decimals)} ${token.symbol}.`;
}

/**
 * Reject a transfer the sender cannot cover before it is signed. Without this
 * an over-balance transfer was broadcast, reverted onchain, and cost gas. A
 * failed balance read does not block the send: the chain still enforces it.
 */
export async function assertSufficientBalance(token: TokenInfo, holder: Address, value: bigint): Promise<void> {
  let balance: bigint;
  try {
    balance = await client.readContract({
      address: token.address,
      abi: b20Abi,
      functionName: 'balanceOf',
      args: [holder],
    });
  } catch {
    return;
  }
  const message = insufficientBalanceMessage(balance, value, token);
  if (message) throw new Error(message);
}
