import { apiFetch } from '../../lib/api-client';
import type { CashRange, CashRegister } from './types';

/** Read the admin cash register for a `[from, to)` instant window. */
export async function getCash(range: CashRange = {}): Promise<CashRegister> {
  const params = new URLSearchParams();
  if (range.from) {
    params.set('from', range.from);
  }
  if (range.to) {
    params.set('to', range.to);
  }

  const query = params.toString();
  return apiFetch<CashRegister>(`/cash${query ? `?${query}` : ''}`);
}
