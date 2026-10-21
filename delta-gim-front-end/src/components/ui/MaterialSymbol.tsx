import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

export interface MaterialSymbolProps {
  /** Material Symbols ligature name, for example `calendar_month`. */
  readonly name: string;
  /** Rendered size in pixels. */
  readonly size?: number;
  readonly ariaHidden?: boolean;
}

/**
 * Icon primitive backed by the existing Material Symbols font. Keeps icon
 * font tokens in the theme instead of hard-coding font families in JSX.
 */
export function MaterialSymbol({ name, size = 20, ariaHidden = true }: MaterialSymbolProps) {
  const theme = useTheme();

  return (
    <Box
      component="span"
      className="material-symbols-outlined"
      aria-hidden={ariaHidden || undefined}
      sx={{
        fontFamily: theme.tokens.font.icon,
        fontSize: size,
        lineHeight: 1,
        display: 'inline-block',
        flexShrink: 0,
      }}
    >
      {name}
    </Box>
  );
}
