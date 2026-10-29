import { lazy, Suspense, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';

// The QR encoder lives in the dialog chunk so it never reaches the member shell.
const MemberQrDialog = lazy(() => import('./MemberQrDialog'));

/** Member header affordance that opens the personal QR identity dialog. */
export function MemberQrButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Tooltip title="Mi QR">
        <IconButton aria-label="Mi QR" data-testid="member-qr-button" onClick={() => setOpen(true)}>
          <MaterialSymbol name="qr_code_2" size={22} />
        </IconButton>
      </Tooltip>

      {open ? (
        <Suspense fallback={null}>
          <MemberQrDialog open onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
