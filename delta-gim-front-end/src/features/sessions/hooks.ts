import { useCallback } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../lib/api-client';
import { queryKeys } from '../../lib/query-keys';
import { FAST_INTERVAL_MS } from '../../lib/live';
import {
  cancelSession,
  createSession,
  deactivateSessionRule,
  deleteSessionRule,
  updateSessionRule,
  type SessionRuleUpdateInput,
  generateSessions,
  getAgenda,
  getSession,
  listCancelledSessions,
  listSessionRules,
  restoreSession,
  suspendSessions,
  updateSession,
  type AgendaFilters,
} from './api';
import type { SessionUpdateInput } from './types';

export interface AgendaOptions extends AgendaFilters {
  /** Hold the request until the actor (for example a coach id) is known. */
  readonly enabled?: boolean;
}

/**
 * One query per visible range. Date-only keys keep the cache stable across
 * re-renders, and `keepPreviousData` keeps the last range visible while the next
 * one loads.
 */
export function useAgenda(from: string, to: string, options: AgendaOptions = {}) {
  const { activityId, coachId, includeCancelled, enabled = true } = options;

  return useQuery({
    queryKey: queryKeys.sessions.agenda(from, to, { activityId, coachId, includeCancelled }),
    queryFn: () => getAgenda(from, to, { activityId, coachId, includeCancelled }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    refetchInterval: FAST_INTERVAL_MS,
    enabled,
  });
}

export interface SessionDetailOptions {
  /** Hold the read until a real id is known, for example from a route param. */
  readonly enabled?: boolean;
}

/**
 * One occurrence for the member class detail. A `404` is a real answer (the
 * session no longer exists), so it is not retried; other failures keep the
 * default single retry.
 */
export function useSession(id: string, options: SessionDetailOptions = {}) {
  const { enabled = true } = options;

  return useQuery({
    queryKey: queryKeys.sessions.detail(id),
    queryFn: () => getSession(id),
    staleTime: 30_000,
    refetchInterval: FAST_INTERVAL_MS,
    enabled: enabled && id.length > 0,
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 404) && failureCount < 1,
  });
}

/** Session writes refresh every agenda window and the cached rosters. */
function useSessionInvalidation() {
  const queryClient = useQueryClient();

  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.rosterAll() });
    // Activity schedules embed the same occurrences, so they go stale too.
    void queryClient.invalidateQueries({ queryKey: queryKeys.activities.scheduleAll() });
  }, [queryClient]);
}

export function useCreateSession() {
  const invalidate = useSessionInvalidation();
  return useMutation({ mutationFn: createSession, onSuccess: invalidate });
}

export function useUpdateSession() {
  const invalidate = useSessionInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { readonly id: string; readonly input: SessionUpdateInput }) =>
      updateSession(id, input),
    onSuccess: invalidate,
  });
}

export function useCancelSession() {
  const invalidate = useSessionInvalidation();
  return useMutation({
    mutationFn: ({ id, reason }: { readonly id: string; readonly reason?: string }) =>
      cancelSession(id, reason),
    onSuccess: invalidate,
  });
}

/** A generation rewrites a whole week, so every agenda window is invalidated. */
export function useGenerateSessions() {
  const invalidate = useSessionInvalidation();
  return useMutation({ mutationFn: generateSessions, onSuccess: invalidate });
}

/** Bulk suspension touches many occurrences, so every agenda and roster reloads. */
export function useSuspendSessions() {
  const invalidate = useSessionInvalidation();
  return useMutation({ mutationFn: suspendSessions, onSuccess: invalidate });
}

/** Active recurrence rules, admin console only. */
export function useSessionRules(options: { readonly enabled?: boolean } = {}) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: queryKeys.sessions.rules(),
    queryFn: listSessionRules,
    staleTime: 60_000,
    enabled,
  });
}

/**
 * Stopping a rule cancels future materialization only, so the agenda may still
 * show the sessions already generated; both the rule list and agenda reload.
 */
export function useDeactivateSessionRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deactivateSessionRule,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.agendaAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.rules() });
    },
  });
}

/**
 * Editing a template changes its future occurrences, and a time change cancels
 * booked ones, so the agenda, rosters and rule list all reload.
 */
export function useUpdateSessionRule() {
  const invalidate = useSessionInvalidation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SessionRuleUpdateInput }) =>
      updateSessionRule(id, input),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.rules() });
    },
  });
}

/**
 * Deleting a rule cancels its future occurrences, so the agenda, rosters, and
 * rule list all reload.
 */
export function useDeleteSessionRule() {
  const invalidate = useSessionInvalidation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSessionRule,
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.rules() });
    },
  });
}

/** Upcoming cancelled classes. Always fresh: restores must not show stale rows. */
export function useCancelledSessions(options: { readonly enabled?: boolean } = {}) {
  const { enabled = true } = options;
  return useQuery({
    queryKey: queryKeys.sessions.cancelled(),
    queryFn: listCancelledSessions,
    staleTime: 0,
    enabled,
  });
}

/** Reopening a class changes the agenda, the rosters and the cancelled list. */
export function useRestoreSession() {
  const invalidate = useSessionInvalidation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreSession,
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.cancelled() });
    },
  });
}
