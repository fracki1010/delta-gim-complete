import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from '../src/components/ui/BrandLogo';

describe('BrandLogo', () => {
  it('renders an accessible image named after the brand', () => {
    render(<BrandLogo />);

    const logo = screen.getByRole('img', { name: 'DELTA GIM' });
    expect(logo).toBeInTheDocument();
    expect(logo).toHaveAttribute('alt', 'DELTA GIM');
    expect(logo).toHaveAttribute('src', expect.stringContaining('logo-delta'));
  });

  it('honours a custom height', () => {
    render(<BrandLogo height={120} />);

    expect(screen.getByRole('img', { name: 'DELTA GIM' })).toHaveStyle({ height: '120px' });
  });
});
