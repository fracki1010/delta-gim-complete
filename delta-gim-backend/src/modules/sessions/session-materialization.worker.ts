import { DateTime } from 'luxon';

import { env } from '../../config/env.js';
import { logger, type Logger } from '../../lib/logger.js';
import { SessionRuleModel } from '../../models/session-rule.js';
import { ensureInfiniteRules } from './session-rules.js';

/** Delay before the first materialization pass after boot. */
export const DEFAULT_INITIAL_DELAY_MS = 30_000;

/** Interval between materialization passes: once a day. */
export const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** How far ahead of `now` the worker materializes infinite rules. */
export const MATERIALIZATION_HORIZON_MONTHS = 2;

/** Horizon (`now` plus two calendar months) as a UTC instant. */
export function materializationHorizon(now: Date = new Date()): Date {
  return DateTime.fromJSDate(now, { zone: 'utc' })
    .plus({ months: MATERIALIZATION_HORIZON_MONTHS })
    .toJSDate();
}

/** Tenant ids that currently own at least one active infinite rule. */
export async function listTenantsWithInfiniteRules(): Promise<string[]> {
  const tenantIds = await SessionRuleModel.distinct('tenantId', {
    isActive: true,
    endsOn: null,
  });

  return tenantIds.map((tenantId) => String(tenantId));
}

/** Outcome of one full pass over every tenant. */
export interface MaterializationRunResult {
  /** Tenants visited in this pass. */
  tenants: number;
  /** Occurrences created across all tenants. */
  created: number;
  /** Tenants whose materialization failed (and was logged). */
  failed: number;
}

export interface InfiniteMaterializationWorkerOptions {
  /** Override the enabled flag. Defaults to `env.NODE_ENV !== 'test'`. */
  enabled?: boolean;
  /** Delay before the first pass. Defaults to `DEFAULT_INITIAL_DELAY_MS`. */
  initialDelayMs?: number;
  /** Interval between passes. Defaults to `DEFAULT_INTERVAL_MS`. */
  intervalMs?: number;
  /** Clock used to resolve the horizon. Tests inject a fixed clock. */
  now?: () => Date;
  /** Horizon resolver. Defaults to `materializationHorizon`. */
  horizon?: (now: Date) => Date;
  /** Tenant discovery. Defaults to `listTenantsWithInfiniteRules`. */
  listTenants?: () => Promise<string[]>;
  /** Per-tenant materialization. Defaults to `ensureInfiniteRules`. */
  materializeTenant?: (tenantId: string, through: Date) => Promise<number>;
  /** Logger override. Defaults to the application logger. */
  logger?: Logger;
}

export interface InfiniteMaterializationWorker {
  /** Whether the worker is allowed to schedule passes in this process. */
  readonly enabled: boolean;
  /** Schedule the first pass shortly after boot, then one per interval. */
  start(): void;
  /** Stop scheduling and wait for an in-flight pass to settle. */
  stop(): Promise<void>;
  /** Run one pass immediately (used by tests and operators). */
  runOnce(): Promise<MaterializationRunResult>;
}

/**
 * Background materializer for infinite recurrences.
 *
 * The scheduler is intentionally dependency-free: a single unref'd timer runs
 * one pass shortly after boot and then once a day. Each pass visits every
 * tenant with active infinite rules and materializes up to `now + 2 months`.
 * The worker is disabled under `NODE_ENV=test` unless explicitly enabled, so
 * test processes never touch the clock or the database behind the suite's back.
 */
export function createInfiniteMaterializationWorker(
  options: InfiniteMaterializationWorkerOptions = {},
): InfiniteMaterializationWorker {
  const enabled = options.enabled ?? env.NODE_ENV !== 'test';
  const initialDelayMs = options.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const now = options.now ?? (() => new Date());
  const horizon = options.horizon ?? materializationHorizon;
  const listTenants = options.listTenants ?? listTenantsWithInfiniteRules;
  const materializeTenant = options.materializeTenant ?? ensureInfiniteRules;
  const log = options.logger ?? logger;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let inFlight: Promise<MaterializationRunResult> | null = null;

  async function runOnce(): Promise<MaterializationRunResult> {
    const result: MaterializationRunResult = { tenants: 0, created: 0, failed: 0 };

    let tenantIds: string[];
    try {
      tenantIds = await listTenants();
    } catch (error) {
      log.error({ err: error }, 'Infinite materialization could not list tenants');
      return result;
    }

    const through = horizon(now());

    for (const tenantId of tenantIds) {
      result.tenants += 1;
      try {
        result.created += await materializeTenant(tenantId, through);
      } catch (error) {
        result.failed += 1;
        log.error(
          { err: error, tenantId, through: through.toISOString() },
          'Infinite materialization failed for tenant',
        );
      }
    }

    if (result.tenants > 0) {
      log.info(
        {
          tenants: result.tenants,
          created: result.created,
          failed: result.failed,
          through: through.toISOString(),
        },
        'Infinite materialization pass finished',
      );
    }

    return result;
  }

  function scheduleNext(delayMs: number): void {
    if (stopped || !enabled) return;

    timer = setTimeout(() => {
      timer = null;
      inFlight = runOnce().finally(() => {
        inFlight = null;
        scheduleNext(intervalMs);
      });
    }, delayMs);

    // The scheduler alone must never keep the process alive.
    timer.unref();
  }

  return {
    enabled,

    start() {
      if (!enabled || stopped) return;
      if (timer || inFlight) return;
      scheduleNext(initialDelayMs);
    },

    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (inFlight) {
        await inFlight;
      }
    },

    runOnce,
  };
}
