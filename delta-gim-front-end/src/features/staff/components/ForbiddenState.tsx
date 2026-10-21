import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Button from '@mui/material/Button';

export interface ForbiddenStateProps {
  readonly title?: string;
  readonly description?: string;
  readonly onRetry?: () => void;
}

/**
 * Explicit permission failure. Rendering this instead of an empty result keeps
 * a `403` distinguishable from a successful query with zero rows.
 */
export function ForbiddenState({
  title = 'Access denied',
  description = 'You do not have permission to view this content.',
  onRetry,
}: ForbiddenStateProps) {
  return (
    <Alert
      severity="warning"
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    >
      <AlertTitle>{title}</AlertTitle>
      {description}
    </Alert>
  );
}
