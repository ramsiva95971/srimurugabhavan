import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const mockLogin = vi.fn();

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    login: mockLogin,
  }),
}));

describe('LoginPage', () => {
  it('renders accessible owner email, password, and sign in controls', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Sri Murugabhavan' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Owner Email/i)).toHaveValue('owner@srimurugabhavan.local');
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('shows validation error when password is empty', async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const form = screen.getByRole('button', { name: /Sign In/i }).closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Password is required');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('calls login with trimmed email and password on valid submit', async () => {
    mockLogin.mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/^Password$/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /Sign In/i }));
    expect(mockLogin).toHaveBeenCalledWith('owner@srimurugabhavan.local', 'secret123');
  });
});
