import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Router tests resolve lazy route modules; allow the first chunk to load even
// when the full suite runs many jsdom workers in parallel.
configure({ asyncUtilTimeout: 5_000 });
