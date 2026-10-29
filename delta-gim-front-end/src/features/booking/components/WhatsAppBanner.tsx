import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { WHATSAPP_SUPPORT_MESSAGE, whatsAppLink } from '../../../lib/whatsapp';
import { useSettings } from '../../settings/hooks';

/**
 * Persistent WhatsApp support banner.
 *
 * The number is tenant-configured, so an unset value hides the banner instead of
 * opening an empty `wa.me` conversation.
 */
export function WhatsAppBanner() {
  const theme = useTheme();
  const { data } = useSettings();
  const number = data?.whatsappNumber?.trim();

  if (!number) {
    return null;
  }

  return (
    <Paper
      component="a"
      href={whatsAppLink(number, WHATSAPP_SUPPORT_MESSAGE)}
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
