import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { CreditHistory } from '../../passes/components/CreditHistory';
import { PassList } from '../../passes/components/PassList';
import { useUserPassHistory, useUserPasses } from '../../passes/hooks';
import { formatPassInstant } from '../../passes/lib/format';
import type { UserSummary } from '../../users/types';
import { MEDICAL_STATUS_META, MEMBERSHIP_STATUS_META } from './memberStatus';
import { QueryStateBoundary } from './QueryStateBoundary';
import { StatusChip } from './StatusChip';

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export interface MemberPassesPanelProps {
  readonly member: UserSummary;
  readonly onGrant: () => void;
}

/**
 * Credit ledger for one member: identity, derived membership/medical status,
 * the usable balance, the pass list and the movement timeline. Reused by the
 * desktop column and the mobile bottom sheet so both keep identical behavior.
 */
export function MemberPassesPanel({ member, onGrant }: MemberPassesPanelProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const passesQuery = useUserPasses(member.id);
  const historyQuery = useUserPassHistory(member.id);

  const passes = passesQuery.data?.passes ?? [];
  const summary = passesQuery.data?.summary;
  const membershipMeta = MEMBERSHIP_STATUS_META[member.membership.status];
  const medicalMeta = MEDICAL_STATUS_META[member.medical.status];

  return (
    <Paper
      component="section"
      aria-label={`Pases de ${member.name}`}
      variant="outlined"
      sx={{ p: { xs: 1.5, sm: 2 }, borderColor: 'divider', borderRadius: 3 }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{
          alignItems: { xs: 'stretch', sm: 'center' },
          justifyContent: 'space-between',
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Avatar
            aria-hidden
            sx={{
              width: 48,
              height: 48,
              fontSize: 18,
              fontWeight: 700,
              color: color.primaryContainer,
              bgcolor: alpha(color.primaryContainer, 0.14),
              border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
            }}
          >
            {initialOf(member.name)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" component="h2" sx={{ lineHeight: 1.25 }}>
              Pases de {member.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="p" noWrap>
              {member.email}
            </Typography>
            <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.75 }}>
              {member.memberNumber != null ? (
                <Chip
                  size="small"
                  variant="outlined"
                  label={`#${member.memberNumber}`}
                  sx={{ fontWeight: 700 }}
                />
              ) : null}
              <StatusChip label={membershipMeta.label} tone={membershipMeta.tone} />
              {member.medical.status !== 'none' ? (
                <StatusChip label={medicalMeta.label} tone={medicalMeta.tone} />
              ) : null}
            </Stack>
          </Box>
        </Stack>

        <Button
          variant="contained"
          onClick={onGrant}
          startIcon={<MaterialSymbol name="add_circle" size={18} />}
          sx={{ flexShrink: 0 }}
        >
          Otorgar pase
        </Button>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ my: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip
          size="small"
          color="primary"
          label={`Créditos disponibles: ${summary?.availableCredits ?? 0}`}
        />
        <Chip
          size="small"
          variant="outlined"
          label={`Pases activos: ${summary?.activePasses ?? 0}`}
        />
        {summary?.nextExpiresAt ? (
          <Chip
            size="small"
            variant="outlined"
            label={`Próximo vencimiento: ${formatPassInstant(summary.nextExpiresAt)}`}
          />
        ) : null}
      </Stack>

      <QueryStateBoundary
        isLoading={passesQuery.isLoading}
        error={passesQuery.error}
        isEmpty={passes.length === 0}
        emptyMessage="Este socio todavía no tiene pases."
        onRetry={() => void passesQuery.refetch()}
      >
        <PassList passes={passes} />
      </QueryStateBoundary>

      <Box sx={{ mt: 3 }}>
        <Typography variant="h6" component="h3" sx={{ mb: 1 }}>
          Movimientos de {member.name}
        </Typography>
        <QueryStateBoundary
          isLoading={historyQuery.isLoading}
          error={historyQuery.error}
          isEmpty={(historyQuery.data ?? []).length === 0}
          emptyMessage="Este socio todavía no tiene movimientos de créditos."
          onRetry={() => void historyQuery.refetch()}
        >
          <CreditHistory movements={historyQuery.data ?? []} />
        </QueryStateBoundary>
      </Box>
    </Paper>
  );
}
