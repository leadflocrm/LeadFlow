import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
vi.mock("../src/supabaseClient", () => ({ supabase: {} }));

const mockUser = { name: 'John Doe', role: 'admin' };

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    logout: vi.fn(),
    isAdmin: true,
    authFetch: vi.fn().mockResolvedValue({ notifications: [], unread: 0 }),
  }),
}));

import Header from '../src/components/header/Header';

describe('Header Component', () => {
  it('renders user initials correctly', () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    // Should display 'JD' as initials for John Doe
    expect(screen.getByText('JD')).toBeInTheDocument();
  });
});
