import { useId } from 'react';
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from './MaterialSymbol';

/** Rounded top corners shared by the panel shell and its drag handle. */
const PANEL_RADIUS = 24;

export interface BottomSheetProps {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Action row pinned below the scrollable body; its layout is caller-owned. */
  readonly footer?: ReactNode;
  /** Keeps backdrop, Escape and the close icon inert while a task is running. */
  readonly closeDisabled?: boolean;
}

/**
 * Mobile-first modal shell: a bottom drawer with a drag handle, a titled header,
 * a scrollable body and an optional action footer. It exposes the same dialog
 * semantics as the old centered dialogs (`role="dialog"`, `aria-modal`,
 * `aria-labelledby`) so existing flows and tests keep working.
 */
export function BottomSheet({
  open,
  title,
  onClose,
  children,
  footer,
  closeDisabled = false,
}: BottomSheetProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const titleId = useId();
  // Desktops get a right-side panel; phones keep the thumb-friendly sheet.
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true });
  // The slide is already subtle; honor the OS preference by removing it.
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)', { noSsr: true });
  const transitionDuration = reduceMotion ? 0 : { enter: 240, exit: 180 };

  const handleClose = () => {
    if (!closeDisabled) {
      onClose();
    }
  };

  return (
    <Drawer
      anchor={isDesktop ? 'right' : 'bottom'}
      open={open}
      onClose={handleClose}
      keepMounted={false}
      transitionDuration={transitionDuration}
      slotProps={{
        paper: {
          'aria-labelledby': titleId,
          sx: {
            display: 'flex',
            flexDirection: 'column',
            bgcolor: color.surfaceContainerLow,
            backgroundImage: 'none',
            ...(isDesktop
              ? {
                  height: '100%',
                  maxHeight: '100%',
                  width: { xs: '100%', sm: 420 },
                  maxWidth: '100%',
                  borderLeft: `1px solid ${color.outlineVariant}`,
                  borderTopLeftRadius: PANEL_RADIUS,
                  borderBottomLeftRadius: PANEL_RADIUS,
                  boxShadow: `-18px 0 48px ${alpha(color.surfaceContainerLowest, 0.6)}`,
                }
              : {
                  width: '100%',
                  maxWidth: { xs: '100%', sm: 640 },
                  // Cap the sheet below the standalone viewport, with a vh fallback.
                  maxHeight: '90vh',
                  '@supports (max-height: 90dvh)': { maxHeight: '90dvh' },
                  mx: 'auto',
                  borderTop: `1px solid ${color.outlineVariant}`,
                  borderTopLeftRadius: PANEL_RADIUS,
                  borderTopRightRadius: PANEL_RADIUS,
                  pb: 'env(safe-area-inset-bottom)',
                  boxShadow: `0 -18px 48px ${alpha(color.surfaceContainerLowest, 0.6)}`,
                }),
          },
        },
      }}
    >
      {isDesktop ? null : (
        <Box
          aria-hidden
          sx={{
            width: 40,
            height: 4,
            flexShrink: 0,
            borderRadius: 999,
            bgcolor: color.outline,
            opacity: 0.6,
            mx: 'auto',
            mt: 1.25,
          }}
        />
      )}

      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: { xs: 2, sm: 3 },
          pt: isDesktop ? 2 : 1,
          pb: 1.25,
          flexShrink: 0,
        }}
      >
        <Typography id={titleId} variant="h6" component="h2" sx={{ flexGrow: 1, minWidth: 0 }}>
          {title}
        </Typography>
        <IconButton
          aria-label="Cerrar panel"
          onClick={handleClose}
          disabled={closeDisabled}
          size="small"
          sx={{ flexShrink: 0 }}
        >
          <MaterialSymbol name="close" size={22} />
        </IconButton>
      </Box>

      <Box
        sx={{
          minHeight: 0,
          flex: 1,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          px: { xs: 2, sm: 3 },
          pt: 0.5,
          pb: 2,
        }}
      >
        {children}
      </Box>

      {footer ? (
        <Box
          sx={{
            flexShrink: 0,
            px: { xs: 2, sm: 3 },
            pt: 1.5,
            pb: 2,
            borderTop: `1px solid ${alpha(color.outlineVariant, 0.7)}`,
            bgcolor: color.surfaceContainerLow,
          }}
        >
          {footer}
        </Box>
      ) : null}
    </Drawer>
  );
}
