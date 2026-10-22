import Avatar from '@mui/material/Avatar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { SessionCoach } from '../../sessions/types';

export interface CoachBadgeProps {
  readonly coach: SessionCoach | null;
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

/** Compact coach identity with an avatar or initial; neutral when unassigned. */
export function CoachBadge({ coach }: CoachBadgeProps) {
  if (!coach) {
    return (
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
        <MaterialSymbol name="person" size={16} />
        <Typography variant="caption">Coach to be announced</Typography>
      </Stack>
    );
  }

  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
      <Avatar
        src={coach.avatarUrl ?? undefined}
        alt=""
        sx={{ width: 18, height: 18, fontSize: 11 }}
      >
        {initialOf(coach.name)}
      </Avatar>
      <Typography variant="caption">{coach.name}</Typography>
    </Stack>
  );
}
