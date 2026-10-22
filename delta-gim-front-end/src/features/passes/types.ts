/** Bundle families an operator can grant, mirroring the backend vocabulary. */
export type PassType = 'single' | 'pack' | 'membership';

/** One credit bundle owned by a member. Instants are ISO-8601 strings. */
export interface Pass {
  id: string;
  tenantId: string;
  userId: string;
  remaining: number;
  granted: number;
  type: PassType;
  expiresAt: string;
  grantedBy: string;
  /** Whether the pass can be consumed right now (credits left and unexpired). */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Aggregate the UI needs to show a member's usable balance. */
export interface PassSummary {
  availableCredits: number;
  activePasses: number;
  /** Soonest expiry among usable passes; `null` when none are usable. */
  nextExpiresAt: string | null;
}

/** A member's pass history plus the usable-balance summary. */
export interface PassesResult {
  passes: Pass[];
  summary: PassSummary;
}

/** Staff grant payload; the tenant and actor come from the verified session. */
export interface GrantPassInput {
  userId: string;
  credits: number;
  /** ISO-8601 instant with an explicit timezone. */
  expiresAt: string;
  type?: PassType;
}
