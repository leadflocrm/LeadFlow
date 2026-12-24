import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, screen, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import Chat from '../src/components/chat/Chat';
import EmployeeDashboard from '../src/components/employee/EmployeeDashboard';

const request = vi.hoisted(() => vi.fn());
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'agent', name: 'Lee' }, authFetch: request, isAdmin: false })
}));
vi.mock('../src/utils/money', () => ({ useMoney: () => String }));
vi.mock('../src/supabaseClient', () => ({
  supabase: { channel: () => ({ on: () => ({ subscribe: vi.fn() }) }), removeChannel: vi.fn() }
}));
const people = [
  { _id: 'a', name: 'Alex', assigned_to: 'agent', status: 'New', email: null },
  { _id: 'b', name: 'Kai', assigned_to: 'agent', status: 'New' },
  { _id: 'c', name: 'Morgan', assigned_to: 'other', status: 'New' }
];
const response = (data, ok = true) => ({ ok, data, json: async () => data });
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  request.mockImplementation(async (url, opts) => {
    if (url.includes('/api/messages')) return response([]);
    if (url.endsWith('/settings/whatsapp')) return response({ connected: true });
    if (url.endsWith('/ai/generate-message')) return response({ fallback: true, variants: [{body: 'Hello {{name}}'}] });
    if (opts?.method) return response({ message: 'Request declined' }, false);
    return response(people);
  });
});
afterEach(() => { cleanup(); request.mockReset(); });
function openChat() {
  render(<MemoryRouter initialEntries={['/app/chat?lead=a']}><Chat /></MemoryRouter>);
  return screen.findByPlaceholderText('Type a message…');
}
it('shows assigned leads only, supports missing emails and keeps the previous stage on failure', async () => {
  render(<MemoryRouter><EmployeeDashboard /></MemoryRouter>);
  const status = await screen.findByLabelText('Status for Alex');
  expect(screen.queryByText('Morgan')).toBeNull();
  fireEvent.change(screen.getByPlaceholderText('Search name, email or phone…'), { target: {value:'alex'} });
  fireEvent.change(status, {target:{value:'Closed'}});
  expect(await screen.findByRole('alert')).toHaveTextContent('Request declined');
  expect(status.value).toBe('New');
});
it('retains the draft after rejection and keeps drafts separate', async () => {
  const input = await openChat();
  fireEvent.change(input, {target:{value:'Ready?'}});
  const send = screen.getByLabelText('Send message');
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  expect(await screen.findByRole('alert')).toHaveTextContent('Request declined');
  expect(input.value).toBe('Ready?');
  fireEvent.click(screen.getByText('Kai'));
  await waitFor(() => expect(input.value).toBe(''));
  fireEvent.click(screen.getAllByText('Alex')[0]);
  await waitFor(() => expect(input.value).toBe('Ready?'));
});
it('labels a fallback draft and fills lead fields without sending', async () => {
  const input = await openChat();
  fireEvent.click(screen.getByTitle('Get AI reply suggestion'));
  expect(await screen.findByText('Saved template')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Use'));
  expect(input.value).toBe('Hello Alex');
  expect(request.mock.calls.some(([url]) => url.endsWith('send-whatsapp'))).toBe(false);
});

it('supports preview drafting and WhatsApp acceptance through POST without contacting a provider', async () => {
  const { previewFetch } = await import('../src/dev/previewApi');
  const draft = await previewFetch('/api/ai/generate-message', { method: 'POST' });
  expect(draft.data.variants[0].body).toContain('{{name}}');
  const sent = await previewFetch('/api/campaigns/send-whatsapp', { method: 'POST' });
  expect(sent.data.waMessageId).toMatch(/^preview-/);
});
