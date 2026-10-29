import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';

/** Support entry point. Replace with the gym's business number when available. */
export const WHATSAPP_SUPPORT_URL = 'https://wa.me/';

/** Persistent WhatsApp support banner. */
export function WhatsAppBanner() {
  const theme = useTheme();

  return (
    <Paper
      component="a"
      href={WHATSAPP_SUPPORT_URL}
      target="_blank"
      rel="noreferrer"
      elevation={0}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        p: 2,
        borderRadius: 3,
        bgcolor: theme.tokens.color.surfaceContainerLow,
        border: 1,
        borderColor: 'divider',
        color: 'text.primary',
        textDecoration: 'none',
      }}
    >
      <MaterialSymbol name="chat" size={22} />
      <Box sx={{ flexGrow: 1 }}>
        <Typography variant="subtitle2">¿Necesitas ayuda?</Typography>
        <Typography variant="body2" color="text.secondary">
          Conversa con nuestro equipo por WhatsApp.
        </Typography>
      </Box>
      <MaterialSymbol name="open_in_new" size={18} />
    </Paper>
  );
}
