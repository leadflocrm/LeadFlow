import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('⚠️ Supabase credentials not found in environment variables.');
}

// In standard Node.js server environments, the service_role key is used
// because the server operates securely on the backend, ensuring backend-level
// operations can bypass RLS, like Admin creation, Webhooks, etc.
const supabase = createClient(supabaseUrl || '', serviceRoleKey || '', {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// signInWithPassword / refreshSession STORE the user's session on the client that called them,
// which would silently downgrade every later query on a shared client from service-role to
// that user (RLS then hides rows). Those calls must use their own short-lived client.
export const createAuthClient = () => createClient(supabaseUrl || '', serviceRoleKey || '', {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

export default supabase;
