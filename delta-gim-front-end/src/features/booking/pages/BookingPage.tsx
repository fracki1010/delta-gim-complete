import { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { useNavigate } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { staggerDelay } from '../../../components/ui/motion';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import { Toast, describeMutationError } from '../../../components/ui/Toast';
import type { ToastMessage } from '../../../components/ui/Toast';
import { useAuth } from '../../auth/hooks';
import { ACTIVITY_CATEGORY_LABELS } from '../../activities/appearance';
import { useActivities } from '../../activities/hooks';
import type { ActivityCategory } from '../../activities/types';
import { ACTIVITY_CATEGORIES } from '../../activities/validation';
import { useBookSession, useMyBookings } from '../../bookings/hooks';
import { useAgenda } from '../../sessions/hooks';
import { useSettings } from '../../settings/hooks';
import { useJoinWaitlist } from '../../waitlist/hooks';
import { ActivityFilterPills } from '../components/ActivityFilterPills';
import type { ActivityFilter, ActivityFilterOption } from '../components/ActivityFilterPills';
import { ClassCard, ClassCardSkeleton } from '../components/ClassCard';
import { DayCarousel } from '../components/DayCarousel';
import { GreetingCard } from '../components/GreetingCard';
import { WhatsAppBanner } from '../components/WhatsAppBanner';
import {
  addDaysToKey,
  buildWeekDays,
  formatMonthLabel,
  groupSessionsByDay,
  resolveAgendaTimeZone,
  todayDateKey,
  todayDateKeyInZone,
} from '../lib/dates';

const CATEGORY_ORDER: readonly ActivityCategory[] = ACTIVITY_CATEGORIES;

/** Reservar: one weekly agenda query with client-side day and category filters. */
export function BookingPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { user } = useAuth();

  // The agenda is a rolling seven-day window from today. Past days cannot be
  // booked, so showing them reads as "nothing available".
  const settingsQuery = useSettings();
  const [weekStart, setWeekStart] = useState(() => todayDateKey());
  const [selectedDay, setSelectedDay] = useState(() => todayDateKey());
  const [category, setCategory] = useState<ActivityFilter>('all');
  // Once the member picks a day, the agenda must never move it for them.
  const manualDaySelection = useRef(false);
  // Re-anchor once when the gym zone arrives, because "today" may differ from
  // the browser's day. After that the member owns the visible range.
  const anchoredToGymZone = useRef(false);

  const days = useMemo(() => buildWeekDays(weekStart), [weekStart]);
  const weekEnd = days[6] ?? weekStart;

  const agenda = useAgenda(weekStart, weekEnd);
  // Inactive templates stay in the map so an existing session can still be
  // filtered and named while its category lives outside the active catalog.
  const activitiesQuery = useActivities(true);
  const myBookings = useMyBookings();
  const bookMutation = useBookSession();
  const waitlistMutation = useJoinWaitlist();
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const sessions = useMemo(() => agenda.data ?? [], [agenda.data]);
  const activities = activitiesQuery.data ?? [];
  const activitiesById = useMemo(
    () => new Map(activities.map((activity) => [activity.id, activity])),
    [activities],
  );

  const bookedSessionIds = useMemo(
    () =>
      new Set(
        (myBookings.data ?? [])
          .filter((booking) => booking.status === 'booked')
          .map((booking) => booking.sessionId),
      ),
    [myBookings.data],
  );

  const bookSessionId = bookMutation.isPending ? bookMutation.variables : undefined;
  const waitlistSessionId = waitlistMutation.isPending ? waitlistMutation.variables : undefined;

  const handleBook = (sessionId: string) => {
    bookMutation.mutate(sessionId, {
      onSuccess: () =>
        setToast({ severity: 'success', message: 'Reserva confirmada. ¡Nos vemos allí!' }),
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

  const handleJoinWaitlist = (sessionId: string) => {
    waitlistMutation.mutate(sessionId, {
      onSuccess: (result) =>
        setToast({
          severity: 'success',
          message: `Estás en el puesto #${result.position} de la lista de espera.`,
        }),
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

  const timeZone = useMemo(
    () => resolveAgendaTimeZone(sessions, settingsQuery.data?.timezone),
    [sessions, settingsQuery.data?.timezone],
  );
  const today = useMemo(() => todayDateKeyInZone(timeZone), [timeZone]);
  const grouped = useMemo(() => groupSessionsByDay(sessions, timeZone), [sessions, timeZone]);

  useEffect(() => {
    if (anchoredToGymZone.current || !settingsQuery.data) {
      return;
    }
    anchoredToGymZone.current = true;
    if (!days.includes(today)) {
      setWeekStart(today);
      setSelectedDay(today);
    }
  }, [settingsQuery.data, days, today]);

  // An empty "today" should not look like a dead week: once the agenda settles,
  // advance to the first upcoming day with sessions. Manual choices win.
  useEffect(() => {
    if (agenda.data === undefined || agenda.isFetching || manualDaySelection.current) {
      return;
    }
    if ((grouped[selectedDay] ?? []).length > 0) {
      return;
    }

    const firstUpcomingDay = days.find((day) => day >= today && (grouped[day]?.length ?? 0) > 0);
    if (firstUpcomingDay && firstUpcomingDay !== selectedDay) {
      setSelectedDay(firstUpcomingDay);
    }
  }, [agenda.data, agenda.isFetching, days, grouped, selectedDay, today]);

  const daySessions = grouped[selectedDay] ?? [];
  const filtered =
    category === 'all'
      ? daySessions
      : daySessions.filter(
          (session) => activitiesById.get(session.activityId)?.category === category,
        );

  const filterOptions = useMemo<ActivityFilterOption[]>(() => {
    const counts = new Map<ActivityCategory, number>();
    for (const session of sessions) {
      const value = activitiesById.get(session.activityId)?.category;
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }

    return [
      { value: 'all', label: 'Todas', count: sessions.length },
      ...CATEGORY_ORDER.filter((value) => counts.has(value)).map((value) => ({
        value,
        label: ACTIVITY_CATEGORY_LABELS[value],
        count: counts.get(value) ?? 0,
      })),
    ];
  }, [sessions, activitiesById]);

  const handleSelectDay = (day: string) => {
    manualDaySelection.current = true;
    setSelectedDay(day);
  };

  const shiftWeek = (direction: 1 | -1) => {
    // The window can never move before today; the control is disabled anyway,
    // but the guard keeps the invariant if it is ever called programmatically.
    if (direction === -1 && weekStart <= today) {
      return;
    }
    const nextStart = addDaysToKey(weekStart, direction * 7);
    // Changing weeks re-opens the default-day choice for the new week.
    manualDaySelection.current = false;
    setWeekStart(nextStart);
    setSelectedDay(nextStart);
  };

  const showSkeletons = agenda.isPending || (agenda.isFetching && filtered.length === 0);

  return (
    <Box
      sx={{
        px: { xs: 2, md: 4 },
        py: 2,
        mx: 'auto',
        maxWidth: memberContentMaxWidth,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <GreetingCard
        displayName={user?.displayName ?? 'amigo'}
        monthLabel={formatMonthLabel(selectedDay)}
      />

      <DayCarousel
        days={days}
        selectedDay={selectedDay}
        today={today}
        canGoPrevious={weekStart !== today}
        onSelectDay={handleSelectDay}
        onPreviousWeek={() => shiftWeek(-1)}
        onNextWeek={() => shiftWeek(1)}
      />

      <ActivityFilterPills options={filterOptions} value={category} onChange={setCategory} />

      {agenda.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void agenda.refetch()}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar la agenda.
        </Alert>
      ) : showSkeletons ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 1.5,
          }}
        >
          {[0, 1, 2].map((index) => (
            <ClassCardSkeleton key={index} />
          ))}
        </Box>
      ) : filtered.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            p: 3,
            textAlign: 'center',
            bgcolor: theme.tokens.color.surfaceContainerLow,
            border: 1,
            borderColor: 'divider',
            borderRadius: 3,
          }}
        >
          <MaterialSymbol name="event_busy" size={32} />
          <Typography variant="h6" sx={{ mt: 1 }}>
            No hay clases programadas
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Prueba otro día, cambia el filtro o vuelve a consultar pronto.
          </Typography>
        </Paper>
      ) : (
        <Box
          data-testid="agenda-list"
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 1.5,
          }}
        >
          {filtered.map((session, index) => (
            <ClassCard
              key={session.id}
              session={session}
              activity={activitiesById.get(session.activityId)}
              isBooked={bookedSessionIds.has(session.id)}
              isBooking={bookSessionId === session.id}
              isJoiningWaitlist={waitlistSessionId === session.id}
              onBook={handleBook}
              onJoinWaitlist={handleJoinWaitlist}
              onOpenActivity={(activityId) => navigate(`/member/actividades/${activityId}`)}
              entranceDelay={staggerDelay(index)}
            />
          ))}
        </Box>
      )}

      <WhatsAppBanner />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
