import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { CREDIT_KIND_META } from '../appearance';
import type { CreditKind } from '../types';

export interface CreditBalanceTileProps {
  readonly kind: CreditKind;
  /** Usable credits for this family. */
  readonly value: number;
  /** `md` is the profile tile; `sm` is the compact staff console tile. */
  readonly size?: 'md' | 'sm';
  readonly testId?: string;
}

/**
 * Tinted balance card for one credit family. Shared by the member profile and
 * the staff detail so the teal/violet language never drifts between screens.
 */
export function CreditBalanceTile({ kind, value, size = 'md', testId }: CreditBalanceTileProps) {
  const meta = CREDIT_KIND_META[kind];
  const compact = size === 'sm';

  return (
    <Box
      data-testid={testId}
      className="pop-in"
      sx={{
        p: compact ? 1.25 : 1.5,
        height: '100%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.5 : 1,
        borderRadius: 2,
        border: 1,
        borderColor: alpha(meta.color, 0.4),
        bgcolor: alpha(meta.color, 0.12),
      }}
    >
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          sx={{
            display: 'grid',
            placeItems: 'center',
            width: compact ? 28 : 32,
            height: compact ? 28 : 32,
            borderRadius: '50%',
            bgcolor: alpha(meta.color, 0.18),
            color: meta.color,
          }}
        >
          <MaterialSymbol name={meta.icon} size={compact ? 18 : 20} />
        </Box>
        <Typography
          variant={compact ? 'subtitle2' : 'subtitle1'}
          component="p"
          sx={{ minWidth: 0, fontWeight: 700, color: meta.color }}
        >
          {meta.label}
        </Typography>
      </Stack>

      <Typography
        variant={compact ? 'h6' : 'h4'}
        component="p"
        sx={{ lineHeight: 1, fontWeight: 700, color: meta.color }}
      >
        {value}
      </Typography>

      {compact ? null : (
        <Typography variant="caption" color="text.secondary">
          {meta.description}
        </Typography>
      )}
    </Box>
  );
}
