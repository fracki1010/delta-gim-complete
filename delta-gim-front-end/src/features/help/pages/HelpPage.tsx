import type { ReactNode } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { Link } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import { WHATSAPP_SUPPORT_MESSAGE, whatsAppLink } from '../../../lib/whatsapp';
import { useSettings } from '../../settings/hooks';

interface FaqItem {
  readonly question: string;
  readonly answer: ReactNode;
}

interface HelpSection {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly items: readonly FaqItem[];
}

/** First-run path: what a new member does in their first visit. */
const FIRST_STEPS: readonly { readonly title: string; readonly description: string }[] = [
  {
    title: 'Entrá con tu cuenta',
    description:
      'Iniciá sesión con Google. Tu cuenta ya está creada por el gimnasio: no necesitás registrarte.',
  },
  {
    title: 'Reservá una clase',
    description:
      'En Reservar elegí el día y la clase, abrí el detalle y confirmá la reserva. Aparece al instante en Mis Clases.',
  },
  {
    title: 'Mostrá tu QR al llegar',
    description:
      'Abrí tu QR de socio desde la barra superior y mostralo en recepción para registrar tu ingreso.',
  },
];

const SECTIONS: readonly HelpSection[] = [
  {
    id: 'reservas',
    title: 'Reservas',
    summary: 'Reservar, lista de espera y cancelaciones.',
    items: [
      {
        question: '¿Cómo reservo una clase?',
        answer:
          'Entrá a Reservar, elegí el día y la clase que quieras hacer y abrí su detalle. Si quedan lugares, tocá "Reservar": la reserva se confirma al instante y la vas a ver en Mis Clases.',
      },
      {
        question: '¿Cómo funciona la lista de espera?',
        answer:
          'Si la clase está completa, podés sumarte a la lista de espera. Cuando se libera un lugar te avisamos, y si confirmás a tiempo el lugar es tuyo. Tu posición en la fila se respeta por orden de llegada.',
      },
      {
        question: '¿Cómo cancelo una reserva?',
        answer:
          'En Mis Clases buscá la reserva y tocá "Cancelar reserva". Cancelá con anticipación para liberar el lugar y conservar tu crédito.',
      },
      {
        question: '¿Qué pasa si no puedo ir?',
        answer:
          'Cancelá tu reserva así otro socio puede usar el lugar. Si no cancelás y no llegás, la clase queda como ausencia y el crédito se descuenta igual. Si surge algo de último momento, escribinos por WhatsApp.',
      },
    ],
  },
  {
    id: 'cuenta-y-pases',
    title: 'Cuenta y pases',
    summary: 'Créditos, movimientos, QR de socio y datos personales.',
    items: [
      {
        question: '¿Cómo funcionan los pases y créditos?',
        answer:
          'Cada pase incluye una cantidad de créditos. Reservar una clase descuenta un crédito y, si cancelás dentro del plazo permitido, el crédito vuelve a tu cuenta. Los pases vencen: revisá la fecha antes de reservar.',
      },
      {
        question: '¿Dónde veo mis créditos y movimientos?',
        answer: (
          <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
            <Typography variant="body2" color="text.secondary">
              En la pestaña Perfil ves tu saldo, tus pases activos y cada movimiento de créditos,
              con la clase y la fecha de cada uno.
            </Typography>
            <Button
              component={Link}
              to="/member/perfil"
              size="small"
              variant="outlined"
              endIcon={<MaterialSymbol name="arrow_forward" size={16} />}
            >
              Ver mis créditos
            </Button>
          </Stack>
        ),
      },
      {
        question: '¿Dónde veo mi QR de socio?',
        answer:
          'En la barra superior de la app tocá el ícono de QR (Mi QR). Vas a ver tu código, tu nombre y tu número de socio, además de un código de respaldo para dictar en recepción si la cámara no funciona.',
      },
      {
        question: '¿Cómo actualizo mis datos?',
        answer:
          'El nombre, el correo y el número de socio los administra el equipo del gimnasio. Escribinos por WhatsApp con el dato que querés cambiar y lo actualizamos desde recepción.',
      },
    ],
  },
  {
    id: 'en-el-gimnasio',
    title: 'En el gimnasio',
    summary: 'Ingreso, requisitos y contacto.',
    items: [
      {
        question: '¿Cómo registro mi ingreso?',
        answer:
          'Mostrá tu QR de socio en recepción y el equipo escanea tu código. Si no podés abrirlo, dictá el código de respaldo que aparece debajo del QR.',
      },
      {
        question: '¿Qué necesito para entrenar?',
        answer:
          'Apto médico vigente y créditos disponibles para reservar. Recepción revisa ambos: si falta alguno, te avisan al escanear tu código y podés resolverlo antes de la clase.',
      },
      {
        question: '¿A quién contacto si tengo un problema?',
        answer:
          'Escribinos por WhatsApp desde el botón de abajo. El equipo de recepción responde las consultas sobre reservas, pases y horarios.',
      },
    ],
  },
];

function FirstSteps() {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Paper
      component="section"
      aria-labelledby="help-first-steps-title"
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 3,
        bgcolor: color.surfaceContainer,
        border: 1,
        borderColor: 'divider',
      }}
    >
      <Typography id="help-first-steps-title" variant="h6" component="h2" sx={{ mb: 1.5 }}>
        Primeros pasos
      </Typography>
      <Box
        component="ol"
        role="list"
        sx={{
          m: 0,
          p: 0,
          listStyle: 'none',
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
          gap: 1.5,
        }}
      >
        {FIRST_STEPS.map((step, index) => (
          <Box component="li" key={step.title} sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
            <Box
              aria-hidden
              sx={{
                width: 28,
                height: 28,
                flexShrink: 0,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                fontFamily: theme.tokens.font.headline,
                fontSize: 14,
                fontWeight: 700,
                color: color.primaryContainer,
                bgcolor: alpha(color.primaryContainer, 0.12),
                border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
              }}
            >
              {index + 1}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle2" component="p">
                {step.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {step.description}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Paper>
  );
}

function ContactCard() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const settings = useSettings();
  const whatsappNumber = settings.data?.whatsappNumber?.trim() ?? '';
  const supportHours = settings.data?.supportHours?.trim() || null;

  return (
    <Paper
      component="section"
      aria-labelledby="help-contact-title"
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 3,
        bgcolor: color.surfaceContainerLow,
        border: 1,
        borderColor: 'divider',
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
        <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
          <MaterialSymbol name="support_agent" size={22} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography id="help-contact-title" variant="h6" component="h2">
            Contacto
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Reservas, pases y horarios: el equipo de recepción te responde por WhatsApp.
          </Typography>
        </Box>
      </Stack>

      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', mt: 2, color: 'text.secondary', minWidth: 0 }}
      >
        <MaterialSymbol name="schedule" size={18} />
        <Typography variant="body2">
          <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>
            Horario de atención:{' '}
          </Box>
          {settings.isLoading
            ? 'Cargando…'
            : (supportHours ?? 'Todavía no hay un horario configurado.')}
        </Typography>
      </Stack>

      {settings.isLoading ? null : whatsappNumber ? (
        <Button
          component="a"
          href={whatsAppLink(whatsappNumber, WHATSAPP_SUPPORT_MESSAGE)}
          target="_blank"
          rel="noreferrer"
          variant="contained"
          fullWidth
          startIcon={<MaterialSymbol name="chat" size={18} />}
          sx={{ mt: 2 }}
        >
          Escribinos por WhatsApp
        </Button>
      ) : (
        <Alert severity="info" sx={{ mt: 2 }}>
          Todavía no hay un WhatsApp configurado.
        </Alert>
      )}
    </Paper>
  );
}

/** Ayuda: first-run guidance, grouped answers and the WhatsApp support entry point. */
export function HelpPage() {
  const theme = useTheme();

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
      <Box>
        <Typography variant="h5" component="h1">
          Ayuda
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Respuestas rápidas para usar DELTA GIM.
        </Typography>
      </Box>

      <FirstSteps />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
          alignItems: 'start',
          gap: 2,
        }}
      >
        {SECTIONS.map((section) => (
          <Box
            component="section"
            key={section.id}
            aria-labelledby={`help-${section.id}-title`}
            sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}
          >
            <Box>
              <Typography id={`help-${section.id}-title`} variant="h6" component="h2">
                {section.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {section.summary}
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
              {section.items.map((item) => (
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
                    <Typography variant="subtitle1" component="span" sx={{ minWidth: 0 }}>
                      {item.question}
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails>
                    {typeof item.answer === 'string' ? (
                      <Typography variant="body2" color="text.secondary">
                        {item.answer}
                      </Typography>
                    ) : (
                      item.answer
                    )}
                  </AccordionDetails>
                </Accordion>
              ))}
            </Paper>
          </Box>
        ))}
      </Box>

      <ContactCard />
    </Box>
  );
}
