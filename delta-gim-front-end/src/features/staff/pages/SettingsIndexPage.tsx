import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { SettingsSection } from './SettingsPage';

interface SettingsItem {
  readonly id: SettingsSection;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
}

const ITEMS: readonly SettingsItem[] = [
  {
    id: 'gym',
    title: 'Gimnasio',
    description: 'WhatsApp de soporte, horario de atención y zona horaria',
    icon: 'storefront',
  },
  {
    id: 'pricing',
    title: 'Créditos y precios',
    description: 'Créditos por clase y paquetes que se venden',
    icon: 'confirmation_number',
  },
  {
    id: 'attendance',
    title: 'Asistencia',
    description: 'Minutos de gracia para marcar presente después de la clase',
    icon: 'how_to_reg',
  },
  {
    id: 'bookings',
    title: 'Inscripciones',
    description: 'Cierre de inscripciones y aviso previo a la clase',
    icon: 'event_available',
  },
  {
    id: 'invitations',
    title: 'Invitaciones',
    description: 'Plazo por defecto para las invitaciones nuevas',
    icon: 'mail',
  },
];

/** Entry point for Ajustes: one row per configurable area. */
export function SettingsIndexPage() {
  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          Ajustes
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Elegí qué querés configurar.
        </Typography>
      </Box>

      <Card>
        <List disablePadding>
          {ITEMS.map((item) => (
            <ListItemButton
              key={item.id}
              component={RouterLink}
              to={`/staff/settings/${item.id}`}
              sx={{ py: 2 }}
            >
              <ListItemIcon sx={{ minWidth: 44 }}>
                <MaterialSymbol name={item.icon} size={22} />
              </ListItemIcon>
              <ListItemText
                primary={
                  <Box component="span" sx={{ fontWeight: 700 }}>
                    {item.title}
                  </Box>
                }
                secondary={item.description}
              />
              <MaterialSymbol name="chevron_right" size={22} />
            </ListItemButton>
          ))}
        </List>
      </Card>
    </Stack>
  );
}
