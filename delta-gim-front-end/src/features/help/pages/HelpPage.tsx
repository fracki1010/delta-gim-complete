import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { WhatsAppBanner } from '../../booking/components/WhatsAppBanner';

interface FaqItem {
  readonly question: string;
  readonly answer: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: '¿Cómo reservo una clase?',
    answer:
      'Entrá a Reservar, elegí el día y la clase que quieras hacer y tocá "Reservar". Si quedan lugares, la reserva se confirma al instante y la vas a ver en Mis Clases.',
  },
  {
    question: '¿Cómo funcionan los pases y créditos?',
    answer:
      'Cada pase incluye una cantidad de créditos. Reservar una clase descuenta un crédito y, si cancelás dentro del plazo permitido, el crédito vuelve a tu cuenta.',
  },
  {
    question: '¿Cómo funciona la lista de espera?',
    answer:
      'Si la clase está completa, podés sumarte a la lista de espera. Cuando se libera un lugar te avisamos, y si confirmás a tiempo el lugar es tuyo.',
  },
  {
    question: '¿Cómo cancelo una reserva?',
    answer:
      'En Mis Clases buscá la reserva y tocá "Cancelar reserva". Cancelá con anticipación para liberar el lugar y conservar tu crédito.',
  },
  {
    question: '¿Qué pasa si no puedo ir?',
    answer:
      'Cancelá tu reserva así otro socio puede usar el lugar. Si surge algo de último momento, escribinos por WhatsApp y te ayudamos.',
  },
  {
    question: '¿A quién contacto si tengo un problema?',
    answer:
      'Escribinos por WhatsApp desde el botón de abajo. El equipo de recepción responde las consultas sobre reservas, pases y horarios.',
  },
];

/** Ayuda: quick answers plus the existing WhatsApp support entry point. */
export function HelpPage() {
  const theme = useTheme();

  return (
    <Box
      sx={{
        px: { xs: 2, md: 4 },
        py: 2,
        mx: 'auto',
        maxWidth: 720,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Box>
        <Typography variant="h5" component="h1">
          Ayuda
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Respuestas rápidas para usar DELTA GIM.
        </Typography>
      </Box>

      <Paper
        elevation={0}
        sx={{
          bgcolor: theme.tokens.color.surfaceContainerLow,
          border: 1,
          borderColor: 'divider',
          borderRadius: 3,
          overflow: 'hidden',
        }}
      >
        {FAQ_ITEMS.map((item) => (
          <Accordion
            key={item.question}
            disableGutters
            elevation={0}
            sx={{
              bgcolor: 'transparent',
              borderBottom: 1,
              borderColor: 'divider',
              '&:last-of-type': { borderBottom: 0 },
              '&::before': { display: 'none' },
            }}
          >
            <AccordionSummary expandIcon={<MaterialSymbol name="expand_more" size={22} />}>
              <Typography variant="subtitle1" component="span">
                {item.question}
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2" color="text.secondary">
                {item.answer}
              </Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Paper>

      <WhatsAppBanner />
    </Box>
  );
}
