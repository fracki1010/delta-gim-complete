import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { PassesPill } from '../../passes/components/PassesPill';

export interface GreetingCardProps {
  readonly displayName: string;
  readonly monthLabel: string;
}

/** Greeting plus the month of the selected day. */
export function GreetingCard({ displayName, monthLabel }: GreetingCardProps) {
  const theme = useTheme();
  const firstName = displayName.trim().split(/\s+/)[0] || 'amigo';

  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 3,
        bgcolor: theme.tokens.color.surfaceContainer,
        border: 1,
        borderColor: 'divider',
      }}
    >
      <Stack
        direction="row"
        spacing={2}
        sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h1" sx={{ overflowWrap: 'anywhere' }}>
            ¡Hola, {firstName}!
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            ¿Listo para reservar tu próxima clase?
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={0.5}
          sx={{ alignItems: 'center', color: 'primary.main', whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          <MaterialSymbol name="calendar_month" size={18} />
          <Typography variant="subtitle2" sx={{ color: 'primary.main' }}>
            {monthLabel}
          </Typography>
        </Stack>
      </Stack>
      <Box sx={{ mt: 1.5 }}>
        <PassesPill />
      </Box>
    </Paper>
  );
}
