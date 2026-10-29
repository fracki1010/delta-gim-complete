import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { ACTIVITY_COLOR_SWATCHES } from '../../activities/appearance';

export interface ColorSwatchPickerProps {
  /** Current `#RRGGBB` value, possibly empty. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Validation message for the free-form hex input. */
  readonly error?: string;
}

/** Readable glyph color for a swatch background (light for dark hues). */
function contrastOn(hex: string): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.6 ? '#0C0E11' : '#FFFFFF';
}

/**
 * Visual accent picker: a wrap of preset swatches plus a validated hex input
 * for anything outside the palette. Presets are toggle buttons (`aria-pressed`)
 * and every target keeps the 44px tap floor.
 */
export function ColorSwatchPicker({ value, onChange, error }: ColorSwatchPickerProps) {
  const theme = useTheme();
  const current = value.trim().toUpperCase();

  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        Color
      </Typography>
      <Box
        role="group"
        aria-label="Color de la actividad"
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}
      >
        {ACTIVITY_COLOR_SWATCHES.map((swatch) => {
          const selected = current === swatch.value.toUpperCase();

          return (
            <Box
              key={swatch.value}
              component="button"
              type="button"
              aria-pressed={selected}
              aria-label={`${swatch.label} (${swatch.value})`}
              title={swatch.value}
              onClick={() => onChange(swatch.value)}
              sx={{
                width: 44,
                height: 44,
                p: 0,
                borderRadius: '50%',
                border: 0,
                bgcolor: swatch.value,
                color: contrastOn(swatch.value),
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
                outline: selected ? `2px solid ${theme.palette.text.primary}` : 'none',
                outlineOffset: 3,
                transition: 'outline-color 120ms ease',
              }}
            >
              {selected ? <MaterialSymbol name="check" size={22} /> : null}
            </Box>
          );
        })}
      </Box>
      <TextField
        size="small"
        label="Color personalizado"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={Boolean(error)}
        helperText={error ?? 'Hex #RRGGBB, por ejemplo #FF6B00'}
        fullWidth
        sx={{ mt: 1.5 }}
      />
    </Box>
  );
}
