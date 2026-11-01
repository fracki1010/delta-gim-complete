import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import { useLocation } from 'react-router';

export interface PageTransitionProps {
  readonly children: ReactNode;
}

/**
 * Fade-and-rise wrapper for route content. The keyed box restarts the CSS
 * animation on navigation while leaving the route tree itself untouched; the
 * keyframes live in global.css and are disabled under reduced motion.
 */
export function PageTransition({ children }: PageTransitionProps) {
  const { pathname } = useLocation();

  return (
    <Box key={pathname} className="page-transition">
      {children}
    </Box>
  );
}
