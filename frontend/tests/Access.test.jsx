import React from 'react';
import { act, render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '../src/context/AuthContext';
import ProtectedRoute from '../src/components/ProtectedRoute';
import AuthSuccess from '../src/components/auth/AuthSuccess';

const mock = vi.hoisted(() => ({ profile: vi.fn(), assurance: vi.fn() }));
vi.mock('../src/utils/api', () => ({ default: {} }));
vi.mock('../src/utils/mfa', () => ({ mfaState: mock.assurance }));
vi.mock('../src/supabaseClient', () => ({ supabase: {
  auth: { onAuthStateChange: callback => {
    mock.change = callback;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  } },
  from: () => ({ select: () => ({ eq: () => ({ single: mock.profile }) }) })
} }));

function start(role, extra = {}) {
  mock.assurance.mockResolvedValue({ required: false });
  mock.profile.mockResolvedValue({ data: { id: 'example', role, is_active: true, ...extra } });
  render(<AuthProvider><MemoryRouter initialEntries={['/auth/success']}><Routes>
    <Route path="/auth/success" element={<AuthSuccess />} />
    <Route path="/login" element={<div>Sign in</div>} />
    <Route path="/app" element={<ProtectedRoute>Workspace</ProtectedRoute>} />
  </Routes></MemoryRouter></AuthProvider>);
}
const signIn = () => act(() => mock.change('INITIAL_SESSION', { user: { id: 'example' } }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it.each(['admin','agent'])('opens the workspace after checking an active %s', async role => {
  start(role);
  signIn();
  expect(await screen.findByText('Workspace')).toBeInTheDocument();
});
it('requires the second factor before loading the profile', async () => {
  start('admin');
  mock.assurance.mockResolvedValue({ required: true });
  signIn();
  expect(await screen.findByText('Sign in')).toBeInTheDocument();
  expect(mock.profile).not.toHaveBeenCalled();
});
it('handles an unavailable verification service', async () => {
  start('agent');
  mock.assurance.mockRejectedValue(new Error());
  signIn();
  expect(await screen.findByText('Sign in')).toBeInTheDocument();
});
it('keeps inactive members out of the workspace', async () => {
  start('agent', { is_active: false });
  signIn();
  expect(await screen.findByText('Sign in')).toBeInTheDocument();
});
it('discards a pending profile on sign out', async () => {
  start('agent');
  let finish;
  mock.profile.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  signIn();
  await vi.waitFor(() => expect(finish).toBeDefined());
  act(() => mock.change('SIGNED_OUT', null));
  await act(async () => finish({ data: { id: 'example', role: 'agent', is_active: true } }));
  expect(await screen.findByText('Sign in')).toBeInTheDocument();
});
