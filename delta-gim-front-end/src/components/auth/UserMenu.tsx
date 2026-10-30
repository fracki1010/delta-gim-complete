import { useState } from 'react';
import { useNavigate } from 'react-router';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useAuth } from '../../features/auth/hooks';

export interface UserMenuProps {
  /**
   * When set, tapping the avatar goes straight to this route instead of opening
   * the account menu. Staff shells keep the menu because they have no profile.
   */
  readonly profilePath?: string;
}

/**
 * Account affordance for authenticated layouts. The member shell passes
 * `profilePath` so the avatar is a one-tap shortcut into Perfil; the staff shell
 * keeps the menu with identity, the Perfil shortcut and logout.
 */
export function UserMenu({ profilePath }: UserMenuProps = {}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  if (!user) {
    return null;
  }

  const initials = user.displayName.trim().charAt(0).toUpperCase() || '?';

  const avatar = user.avatarUrl ? (
    <Avatar src={user.avatarUrl} alt={user.displayName} sx={{ width: 32, height: 32 }} />
  ) : (
    <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.main', color: 'primary.contrastText' }}>
      {initials}
    </Avatar>
  );

  // Member shell: the photo is the direct route into Perfil.
  if (profilePath) {
    return (
      <Tooltip title="Perfil">
        <IconButton aria-label="Ir a mi perfil" onClick={() => navigate(profilePath)}>
          {avatar}
        </IconButton>
      </Tooltip>
    );
  }

  const handleClose = () => setAnchorEl(null);

  const handleProfile = () => {
    handleClose();
    navigate('/member/perfil');
  };

  const handleLogout = async () => {
    handleClose();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <Box>
      <Tooltip title="Cuenta">
        <IconButton
          aria-label="Menú de cuenta"
          onClick={(event) => setAnchorEl(event.currentTarget)}
        >
          {avatar}
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="subtitle2">{user.displayName}</Typography>
          <Typography variant="caption" color="text.secondary">
            {user.email}
          </Typography>
        </Box>
        <MenuItem onClick={handleProfile}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ marginRight: 8 }}>
            person
          </span>
          Perfil
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => void handleLogout()}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ marginRight: 8 }}>
            logout
          </span>
          Cerrar sesión
        </MenuItem>
      </Menu>
    </Box>
  );
}
