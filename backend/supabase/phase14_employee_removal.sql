-- Removing an employee deletes their Supabase login. chat_messages.user_id pointed at
-- auth.users with no ON DELETE rule, so once an employee had sent a message the login
-- could not be deleted: the email stayed taken and could not be given to a new employee.
-- Keep the messages and clear the sender instead.
ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_user_id_fkey;
ALTER TABLE public.chat_messages
  ADD CONSTRAINT chat_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
