import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { useMarkAllNotificationsRead, useMyNotifications } from '../hooks';
import type { NotificationType } from '../types';

const TYPE_ICONS: Record<NotificationType, string> = {
  waitlist_promoted: 'event_seat',
  session_cancelled: 'event_busy',
  pass_granted: 'confirmation_number',
};

/**
 * Spanish relative label for an inbox row. Recent events read as "hace 5
 * minutos"; anything older than a month falls back to a short date.
 */
function formatRelativeDate(iso: string, now: number = Date.now()): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return '';

  const formatter = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
  const diffMinutes = Math.round((timestamp - now) / 60_000);

  if (Math.abs(diffMinutes) < 60) return formatter.format(diffMinutes, 'minute');

  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) return formatter.format(diffHours, 'hour');

  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) return formatter.format(diffDays, 'day');

  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium' }).format(new Date(timestamp));
}

function EmptyState() {
  return (
    <Stack spacing={1} sx={{ py: 5, alignItems: 'center', textAlign: 'center' }}>
      <MaterialSymbol name="notifications_off" size={32} />
      <Typography variant="subtitle1" component="p">
        No tienes notificaciones.
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Te avisaremos cuando haya novedades.
      </Typography>
    </Stack>
  );
}

/**
 * Member header affordance: a bell with the unread badge that opens the inbox.
 *
 * The list is intentionally read-only except for "mark all as read"; the backend
 * keeps each notification addressed to the signed-in member only.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const query = useMyNotifications();
  const markAll = useMarkAllNotificationsRead();

  const notifications = query.data?.notifications ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;

  return (
    <>
      <Tooltip title="Notificaciones">
        <IconButton
          aria-label="Notificaciones"
          data-testid="notification-bell"
          onClick={() => setOpen(true)}
        >
          <Badge color="error" badgeContent={unreadCount} invisible={unreadCount === 0} max={99}>
            <MaterialSymbol name="notifications" size={22} />
          </Badge>
        </IconButton>
      </Tooltip>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Notificaciones</DialogTitle>
        <DialogContent>
          {query.isPending ? (
            <Stack role="status" spacing={1.5} sx={{ py: 4, alignItems: 'center' }}>
              <CircularProgress size={28} />
              <Typography variant="body2" color="text.secondary">
                Cargando notificaciones…
              </Typography>
            </Stack>
          ) : query.isError ? (
            <Alert severity="error">
              No pudimos cargar tus notificaciones. Inténtalo de nuevo.
            </Alert>
          ) : notifications.length === 0 ? (
            <EmptyState />
          ) : (
            <List disablePadding>
              {notifications.map((notification) => (
                <ListItem key={notification.id} alignItems="flex-start" sx={{ gap: 1, px: 0 }}>
                  <Box sx={{ mt: 0.5, color: 'text.secondary' }}>
                    <MaterialSymbol name={TYPE_ICONS[notification.type]} size={20} />
                  </Box>
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <Typography variant="subtitle2" component="span">
                          {notification.title}
                        </Typography>
                        {notification.readAt === null ? (
                          <Box
                            component="span"
                            data-testid="notification-unread-dot"
                            aria-hidden="true"
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              bgcolor: 'primary.main',
                              flexShrink: 0,
                            }}
                          />
                        ) : null}
                      </Stack>
                    }
                    secondary={
                      <>
                        <Typography variant="body2" color="text.secondary" component="p">
                          {notification.body}
                        </Typography>
                        <Typography variant="caption" color="text.disabled" component="p">
                          {formatRelativeDate(notification.createdAt)}
                        </Typography>
                      </>
                    }
                  />
                </ListItem>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
          <Button
            onClick={() => markAll.mutate()}
            disabled={unreadCount === 0 || markAll.isPending}
          >
            Marcar todo como leído
          </Button>
          <Button onClick={() => setOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
