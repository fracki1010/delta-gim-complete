import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

export interface PlaceholderPageProps {
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
}

/** Minimal page scaffold used by the placeholder routes in this shell. */
export function PlaceholderPage({ title, description, children }: PlaceholderPageProps) {
  return (
    <Stack spacing={2} sx={{ p: { xs: 2, md: 4 } }}>
      <Typography variant="h4" component="h1">
        {title}
      </Typography>
      {description ? (
        <Typography variant="body1" color="text.secondary">
          {description}
        </Typography>
      ) : null}
      {children ? <Box>{children}</Box> : null}
    </Stack>
  );
}
