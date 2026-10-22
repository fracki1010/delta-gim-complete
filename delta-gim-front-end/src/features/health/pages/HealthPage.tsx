import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { PlaceholderPage } from '../../../components/ui/PlaceholderPage';
import { useHealth } from '../hooks';

export function HealthPage() {
  const { data, isPending, isError, error } = useHealth();

  return (
    <PlaceholderPage
      title="Estado del backend"
      description="Comprobación en vivo del endpoint de estado de la API."
    >
      {isPending ? <CircularProgress size={20} /> : null}
      {isError ? <Alert severity="error">{error?.message ?? 'La solicitud falló'}</Alert> : null}
      {data ? (
        <Stack spacing={0.5}>
          <Typography variant="body2">estado: {data.status}</Typography>
          <Typography variant="body2">base de datos: {data.database}</Typography>
        </Stack>
      ) : null}
    </PlaceholderPage>
  );
}
