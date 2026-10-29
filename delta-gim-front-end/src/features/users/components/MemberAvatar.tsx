import Avatar from '@mui/material/Avatar';
import { alpha, useTheme } from '@mui/material/styles';
import type { SxProps, Theme } from '@mui/material/styles';

export interface MemberAvatarProps {
  readonly name: string;
  /** Google profile picture; falls back to the name initial when missing. */
  readonly src?: string | null;
  /** Square size in pixels. */
  readonly size?: number;
  readonly sx?: SxProps<Theme>;
}

/**
 * Member identity avatar. The initial stays behind the photo so a broken or
 * missing image degrades to a readable fallback instead of an empty circle.
 */
export function MemberAvatar({ name, src, size = 40, sx }: MemberAvatarProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  const extra = Array.isArray(sx) ? sx : sx ? [sx] : [];

  return (
    <Avatar
      data-testid="member-avatar"
      data-avatar-src={src ?? ''}
      src={src ?? undefined}
      sx={[
        {
          width: size,
          height: size,
          fontSize: Math.round(size * 0.4),
          fontWeight: 700,
          color: color.primaryContainer,
          bgcolor: alpha(color.primaryContainer, 0.14),
        },
        ...extra,
      ]}
    >
      {initial}
    </Avatar>
  );
}
