import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { PlaceholderPage } from '../../../components/ui/PlaceholderPage';
import { useHealth } from '../hooks';

export function HealthPage() {
  const { data, isPending, isError, error } = useHealth();

  return (
    <PlaceholderPage title="Backend health" description="Live probe of the API health endpoint.">
      {isPending ? <CircularProgress size={20} /> : null}
      {isError ? <Alert severity="error">{error?.message ?? 'Request failed'}</Alert> : null}
      {data ? (
        <Stack spacing={0.5}>
          <Typography variant="body2">status: {data.status}</Typography>
          <Typography variant="body2">database: {data.database}</Typography>
        </Stack>
      ) : null}
    </PlaceholderPage>
  );
}
