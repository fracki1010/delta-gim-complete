import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageTransition } from '../src/components/ui/PageTransition';
import { staggerDelay } from '../src/components/ui/motion';
import { renderWithRouter } from './utils/renderWithProviders';

describe('PageTransition', () => {
  it('renders route content inside the animated wrapper', () => {
    const { container } = renderWithRouter(
      <PageTransition>
        <h1>Mis Clases</h1>
      </PageTransition>,
    );

    expect(screen.getByRole('heading', { name: 'Mis Clases' })).toBeInTheDocument();
    expect(container.querySelector('.page-transition')).not.toBeNull();
  });
});

describe('staggerDelay', () => {
  it('steps by 30ms and caps at the eighth item', () => {
    expect(staggerDelay(0)).toBe('0ms');
    expect(staggerDelay(1)).toBe('30ms');
    expect(staggerDelay(7)).toBe('210ms');
    expect(staggerDelay(12)).toBe('210ms');
  });
});
