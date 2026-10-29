import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { ACTIVITY_ICONS } from '../../activities/appearance';

export interface IconPickerProps {
  /** Selected Material Symbols name, or an empty string for the fallback. */
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/**
 * Visual icon picker: a scrollable grid of Material Symbols rendered with the
 * app's icon primitive. Each cell is a toggle button (`aria-pressed`) with a
 * Spanish label and a 44px minimum target.
 */
export function IconPicker({ value, onChange }: IconPickerProps) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        Ícono
      </Typography>
      <Box
        role="group"
        aria-label="Ícono de la actividad"
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(52px, 1fr))',
          gap: 1,
          maxHeight: 232,
          overflowY: 'auto',
          p: 1,
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
        }}
      >
        {ACTIVITY_ICONS.map((icon) => {
          const selected = value === icon.name;

          return (
            <Box
              key={icon.name}
              component="button"
              type="button"
              aria-pressed={selected}
              aria-label={icon.label}
              title={`${icon.label} · ${icon.name}`}
              onClick={() => onChange(icon.name)}
              sx={{
                minWidth: 44,
                minHeight: 44,
                p: 0.5,
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                borderRadius: 1.5,
                border: 1,
                borderColor: selected ? 'primary.main' : 'divider',
                bgcolor: selected ? 'action.selected' : 'transparent',
                color: selected ? 'primary.main' : 'text.secondary',
                '&:hover': { borderColor: 'primary.main', color: 'text.primary' },
              }}
            >
              <MaterialSymbol name={icon.name} size={24} />
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
