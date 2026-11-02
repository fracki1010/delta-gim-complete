import { apiFetch } from '../../lib/api-client';
import type { CashMovement, CashRange, CashRegister, CreateCashMovementInput } from './types';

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

/** A successful movement create is wrapped in `{ movement }`. */
interface MovementEnvelope {
  movement: CashMovement;
}

/** Add a manual income/expense line to the cash register. */
export async function createCashMovement(input: CreateCashMovementInput): Promise<CashMovement> {
  const { movement } = await apiFetch<MovementEnvelope>('/cash/movements', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return movement;
}

/** Delete a manual movement; the backend answers `204 No Content`. */
export async function deleteCashMovement(id: string): Promise<void> {
  await apiFetch<void>(`/cash/movements/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
