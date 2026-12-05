import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PwaStatusBanner } from './PwaStatusBanner';

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}));

describe('PwaStatusBanner install prompt', () => {
  it('shows Install RestaurantOS popup on beforeinstallprompt and triggers prompt()', async () => {
    localStorage.clear();
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <PwaStatusBanner />
      </QueryClientProvider>,
    );

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const evt = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    evt.prompt = promptSpy;
    evt.userChoice = Promise.resolve({ outcome: 'accepted' });

    act(() => {
      window.dispatchEvent(evt);
    });

    expect(await screen.findByText('Install RestaurantOS')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    expect(promptSpy).toHaveBeenCalledTimes(1);
  });
});
