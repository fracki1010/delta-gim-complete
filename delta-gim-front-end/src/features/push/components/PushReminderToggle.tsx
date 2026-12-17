import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Typography from '@mui/material/Typography';
import { getPushConfig } from '../api';
import { currentPushSubscription, disablePush, enablePush, isPushSupported } from '../push';

type Status = 'loading' | 'hidden' | 'off' | 'on' | 'error';

/**
 * Opt-in for device push (class reminders, waitlist promotions). Hidden when the
 * browser or the server cannot do push, so members never see a dead control.
 */
export function PushReminderToggle() {
  const [status, setStatus] = useState<Status>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isPushSupported()) {
        setStatus('hidden');
        return;
      }
      try {
        const config = await getPushConfig();
        if (cancelled) return;
        if (!config.publicKey) {
          setStatus('hidden');
          return;
        }
        setPublicKey(config.publicKey);
        const existing = await currentPushSubscription();
        if (!cancelled) setStatus(existing ? 'on' : 'off');
      } catch {
        if (!cancelled) setStatus('hidden');
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (status === 'loading' || status === 'hidden') return null;

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      if (next && publicKey) {
        const granted = await enablePush(publicKey);
        setStatus(granted ? 'on' : 'off');
      } else {
        await disablePush();
        setStatus('off');
      }
    } catch {
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={1} sx={{ mb: 2 }}>
      <FormControlLabel
        control={
          <Switch
            checked={status === 'on'}
            disabled={busy}
            onChange={(event) => void toggle(event.target.checked)}
          />
        }
        label={
          <Typography variant="body2">
            Avisar en este dispositivo (clases y lista de espera)
          </Typography>
        }
      />
      {status === 'error' ? (
        <Alert severity="warning">No pudimos activar los avisos en este dispositivo.</Alert>
      ) : null}
    </Stack>
  );
}
