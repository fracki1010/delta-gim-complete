import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { installChunkReloadGuard, scheduleChunkReloadGuardClear } from './lib/chunk-reload';
import './styles/global.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root not found');
}

// A deploy invalidates the current chunk graph. Recover before React boots so
// a stale lazy import never unmounts the tree into a white screen.
installChunkReloadGuard();

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// The app booted without hitting the reload path; let a later stale chunk try
// one recovery reload after the guard window instead of looping now.
scheduleChunkReloadGuardClear();
