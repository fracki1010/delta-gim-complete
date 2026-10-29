import type { RefObject } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { roleLabel } from '../../auth/roles';
import { brandTokens } from '../../../theme/tokens';
import { formatExpiryDate, inviteeName } from '../invitation-message';
import type { Invitation } from '../types';

/** Design size of the share card. The preview scales it down with a transform. */
export const INVITATION_CARD_SIZE = 1080;

export interface InvitationCardProps {
  readonly invitation: Invitation;
  /** Ref to the card node captured by `html-to-image` for sharing/download. */
  readonly cardRef?: RefObject<HTMLDivElement | null>;
}

const { color, font } = brandTokens;

interface CardFieldProps {
  readonly label: string;
  readonly value: string;
}

function CardField({ label, value }: CardFieldProps) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
      <Typography
        component="p"
        sx={{
          fontFamily: font.body,
          fontSize: '20px',
          letterSpacing: '4px',
          textTransform: 'uppercase',
          color: color.onSurfaceVariant,
        }}
      >
        {label}
      </Typography>
      <Typography
        component="p"
        title={value}
        sx={{
          fontFamily: font.body,
          fontSize: '30px',
          fontWeight: 500,
          color: color.onSurface,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value}
      </Typography>
    </Box>
  );
}

/**
 * Fixed-size, brand-styled invitation card rendered at
 * {@link INVITATION_CARD_SIZE}. Colors and fonts use the raw brand tokens
 * instead of theme CSS variables so an exported PNG keeps its styling.
 */
export function InvitationCard({ invitation, cardRef }: InvitationCardProps) {
  const name = inviteeName(invitation);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  return (
    <Box
      ref={cardRef}
      aria-label="Tarjeta de invitación"
      sx={{
        width: INVITATION_CARD_SIZE,
        height: INVITATION_CARD_SIZE,
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        p: '96px',
        color: color.onSurface,
        bgcolor: color.surface,
        backgroundImage: `radial-gradient(circle at 84% 6%, rgba(255, 107, 0, 0.3), transparent 46%), radial-gradient(circle at 4% 98%, rgba(255, 87, 8, 0.16), transparent 42%), linear-gradient(160deg, ${color.surfaceContainerHigh} 0%, ${color.surface} 60%)`,
        fontFamily: font.body,
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          border: `2px solid rgba(255, 107, 0, 0.32)`,
          pointerEvents: 'none',
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: '-170px',
          top: '-170px',
          width: '540px',
          height: '540px',
          borderRadius: '50%',
          border: `2px solid rgba(255, 107, 0, 0.26)`,
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          right: '-40px',
          top: '-40px',
          width: '300px',
          height: '300px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255, 107, 0, 0.34), transparent 70%)',
        }}
      />

      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Box
            aria-hidden
            sx={{
              width: '18px',
              height: '64px',
              borderRadius: '9px',
              bgcolor: color.primaryContainer,
            }}
          />
          <Typography
            component="p"
            sx={{
              fontFamily: font.headline,
              fontSize: '48px',
              fontWeight: 700,
              letterSpacing: '2px',
              color: color.onSurface,
            }}
          >
            DELTA GIM
          </Typography>
        </Box>
        <Box
          sx={{
            border: `1px solid ${color.primaryContainer}`,
            color: color.primaryContainer,
            borderRadius: '999px',
            px: '28px',
            py: '12px',
            fontSize: '24px',
            fontWeight: 600,
            letterSpacing: '8px',
            textTransform: 'uppercase',
          }}
        >
          Invitación
        </Box>
      </Box>

      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: '28px',
        }}
      >
        <Typography
          component="p"
          sx={{
            fontFamily: font.body,
            fontSize: '26px',
            letterSpacing: '6px',
            textTransform: 'uppercase',
            color: color.onSurfaceVariant,
          }}
        >
          Una invitación personal para
        </Typography>
        <Typography
          component="p"
          sx={{
            fontFamily: font.headline,
            fontSize: name.length > 24 ? '72px' : '104px',
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: '-1px',
            wordBreak: 'break-word',
          }}
        >
          {name}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Box aria-hidden sx={{ width: '72px', height: '4px', bgcolor: color.primaryContainer }} />
          <Typography
            component="p"
            sx={{ fontFamily: font.body, fontSize: '34px', color: color.onSurface }}
          >
            Te damos la bienvenida como{' '}
            <Box component="span" sx={{ color: color.primaryContainer, fontWeight: 600 }}>
              {roleLabel(invitation.role)}
            </Box>
          </Typography>
        </Box>
      </Box>

      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: '28px',
        }}
      >
        <Box
          aria-hidden
          sx={{
            height: '2px',
            width: '100%',
            background: `linear-gradient(90deg, ${color.primaryContainer}, rgba(255, 107, 0, 0))`,
          }}
        />
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <CardField label="Acceso" value={origin} />
          <Typography
            component="p"
            sx={{ fontFamily: font.body, fontSize: '26px', color: color.onSurfaceVariant }}
          >
            Entrá con el link e iniciá sesión con tu cuenta de Google.
          </Typography>
        </Box>
        <Typography
          component="p"
          sx={{ fontFamily: font.body, fontSize: '24px', color: color.onSurfaceVariant }}
        >
          Invitación válida hasta el {formatExpiryDate(invitation.expiresAt)}
        </Typography>
      </Box>
    </Box>
  );
}
