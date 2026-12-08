import { Router } from 'express';
import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { notify } from '../services/notify.js';

// Day-to-day engagement: My Day, tasks, notifications, "mark contacted", capture & SLA settings.
const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');
const TASK_TYPES = ['call', 'whatsapp', 'email', 'meeting', 'follow_up'];
const isAdmin = (req) => req.user.role === 'admin';

// Employees may act on leads assigned to them or unassigned; the manager on any lead.
const loadLead = async (req, leadId) => {
  const { data: lead } = await supabase.from('leads').select('id, name, assigned_to, first_response_at')
    .eq('id', leadId).eq('account_id', req.user.accountId).maybeSingle();
  if (!lead) throw Object.assign(new Error('Lead not found.'), { status: 404 });
  if (!isAdmin(req) && lead.assigned_to && lead.assigned_to !== req.user._id) {
    throw Object.assign(new Error('This lead is assigned to someone else.'), { status: 403 });
  }
  return lead;
};

export default function engageRoutes({ logLeadActivity }) {
  const router = Router();

  // ─── My Day ────────────────────────────────────────────────────────────────
  router.get('/api/today', auth, async (req, res) => {
    try {
      const me = req.user._id;
      const acc = req.user.accountId;
      const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
      const weekAhead = new Date(Date.now() + 7 * 86400000);
      const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);

      let waiting = supabase.from('leads')
        .select('id, name, phone, email, source, priority, score, assigned_to, sla_due_at, sla_stage, created_at')
        .eq('account_id', acc).is('first_response_at', null).not('sla_due_at', 'is', null)
        .order('sla_due_at', { ascending: true }).limit(50);
      waiting = isAdmin(req) ? waiting : waiting.or(`assigned_to.eq.${me},assigned_to.is.null`);

      let tasks = supabase.from('tasks').select('*, leads(id, name, phone)')
        .eq('account_id', acc).is('done_at', null).lte('due_at', weekAhead.toISOString())
        .order('due_at', { ascending: true }).limit(100);
      tasks = tasks.eq('assigned_to', me);

      let respondedToday = supabase.from('leads').select('created_at, first_response_at')
        .eq('account_id', acc).gte('first_response_at', startOfToday.toISOString()).limit(500);
      if (!isAdmin(req)) respondedToday = respondedToday.eq('assigned_to', me);

      const [w, t, r] = await Promise.all([waiting, tasks, respondedToday]);
      if (w.error) throw w.error;
      if (t.error) throw t.error;

      const now = Date.now();
      const all = t.data || [];
      const mins = (r.data || []).map(x => (new Date(x.first_response_at) - new Date(x.created_at)) / 60000).filter(m => m >= 0);
      res.json({
        respondNow: w.data || [],
        overdue: all.filter(x => new Date(x.due_at).getTime() < now),
        today: all.filter(x => new Date(x.due_at).getTime() >= now && new Date(x.due_at) <= endOfToday),
        upcoming: all.filter(x => new Date(x.due_at) > endOfToday),
        stats: {
          waiting: (w.data || []).length,
          breached: (w.data || []).filter(l => new Date(l.sla_due_at).getTime() < now).length,
          respondedToday: mins.length,
          avgResponseMinutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
        },
      });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Mark contacted (call / in-person / other channel) ─────────────────────
  router.post('/api/leads/:id/contacted', auth, async (req, res) => {
    try {
      const lead = await loadLead(req, req.params.id);
      const { channel = 'call', note, followUpInHours } = req.body;
      const now = new Date().toISOString();
      await supabase.from('leads').update({
        first_response_at: lead.first_response_at || now, last_contacted_at: now,
        ...(lead.assigned_to ? {} : { assigned_to: req.user._id }), // claim unassigned leads
      }).eq('id', lead.id);
      await logLeadActivity(req.user.accountId, lead.id, 'contacted', { channel, note: note?.slice(0, 1000) || null, by: req.user._id });

      let task = null;
      const hrs = Number(followUpInHours);
      if (hrs > 0 && hrs <= 24 * 90) {
        const { data } = await supabase.from('tasks').insert([{
          account_id: req.user.accountId, lead_id: lead.id, assigned_to: lead.assigned_to || req.user._id,
          created_by: req.user._id, type: 'follow_up', title: `Follow up with ${lead.name}`,
          due_at: new Date(Date.now() + hrs * 3600000).toISOString(),
        }]).select().single();
        task = data;
      }
      res.json({ message: 'Marked as contacted.', task });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Tasks ─────────────────────────────────────────────────────────────────
  router.get('/api/tasks', auth, async (req, res) => {
    try {
      const { leadId, status = 'open', scope = 'mine' } = req.query;
      let q = supabase.from('tasks').select('*, leads(id, name, phone)').eq('account_id', req.user.accountId)
        .order('due_at', { ascending: status !== 'done' }).limit(200);
      if (leadId) q = q.eq('lead_id', leadId);
      if (status === 'open') q = q.is('done_at', null); else if (status === 'done') q = q.not('done_at', 'is', null);
      if (!(isAdmin(req) && scope === 'all') && !leadId) q = q.eq('assigned_to', req.user._id);
      const { data, error } = await q;
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/tasks', auth, async (req, res) => {
    try {
      const { leadId, title, type = 'follow_up', dueAt, notes, assignedTo } = req.body;
      if (!title?.trim()) return res.status(400).json({ message: 'Title is required.' });
      if (!dueAt || Number.isNaN(Date.parse(dueAt))) return res.status(400).json({ message: 'A valid due date is required.' });
      if (!TASK_TYPES.includes(type)) return res.status(400).json({ message: 'Invalid task type.' });
      if (leadId) await loadLead(req, leadId);

      // Employees create tasks for themselves; the manager can assign to anyone in the team.
      let owner = req.user._id;
      if (assignedTo && assignedTo !== req.user._id) {
        if (!isAdmin(req)) return res.status(403).json({ message: 'Only the manager can assign tasks to others.' });
        const { data: u } = await supabase.from('users').select('id').eq('id', assignedTo).eq('account_id', req.user.accountId).maybeSingle();
        if (!u) return res.status(400).json({ message: 'Unknown team member.' });
        owner = assignedTo;
      }

      const { data, error } = await supabase.from('tasks').insert([{
        account_id: req.user.accountId, lead_id: leadId || null, assigned_to: owner, created_by: req.user._id,
        type, title: title.trim().slice(0, 200), notes: notes?.slice(0, 2000) || null, due_at: new Date(dueAt).toISOString(),
      }]).select('*, leads(id, name, phone)').single();
      if (error) throw error;
      if (owner !== req.user._id) {
        await notify(req.user.accountId, owner, { type: 'task_assigned', title: `New task: ${data.title}`, leadId: leadId || null, taskId: data.id });
      }
      res.status(201).json(data);
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.patch('/api/tasks/:id', auth, async (req, res) => {
    try {
      const { data: task } = await supabase.from('tasks').select('*').eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle();
      if (!task) return res.status(404).json({ message: 'Task not found.' });
      if (!isAdmin(req) && task.assigned_to !== req.user._id) return res.status(403).json({ message: 'Not your task.' });

      const u = {};
      if (req.body.done !== undefined) u.done_at = req.body.done ? new Date().toISOString() : null;
      if (req.body.title) u.title = String(req.body.title).slice(0, 200);
      if (req.body.notes !== undefined) u.notes = req.body.notes ? String(req.body.notes).slice(0, 2000) : null;
      if (req.body.dueAt) {
        if (Number.isNaN(Date.parse(req.body.dueAt))) return res.status(400).json({ message: 'Invalid date.' });
        u.due_at = new Date(req.body.dueAt).toISOString();
        u.reminded_at = null; // re-arm the reminder when snoozed / rescheduled
      }
      const { data, error } = await supabase.from('tasks').update(u).eq('id', task.id).select('*, leads(id, name, phone)').single();
      if (error) throw error;
      if (u.done_at && task.lead_id) await logLeadActivity(req.user.accountId, task.lead_id, 'task_done', { title: task.title, by: req.user._id });
      res.json(data);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.delete('/api/tasks/:id', auth, async (req, res) => {
    try {
      let q = supabase.from('tasks').delete().eq('id', req.params.id).eq('account_id', req.user.accountId);
      if (!isAdmin(req)) q = q.eq('assigned_to', req.user._id);
      const { data, error } = await q.select('id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ message: 'Task not found.' });
      res.json({ message: 'Task deleted.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Notifications ─────────────────────────────────────────────────────────
  router.get('/api/notifications', auth, async (req, res) => {
    try {
      const [list, unread] = await Promise.all([
        supabase.from('notifications').select('*').eq('user_id', req.user._id).order('created_at', { ascending: false }).limit(30),
        supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', req.user._id).is('read_at', null),
      ]);
      if (list.error) throw list.error;
      res.json({ items: list.data || [], unread: unread.count || 0 });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/notifications/read', auth, async (req, res) => {
    try {
      let q = supabase.from('notifications').update({ read_at: new Date().toISOString() })
        .eq('user_id', req.user._id).is('read_at', null);
      if (Array.isArray(req.body.ids) && req.body.ids.length) q = q.in('id', req.body.ids.slice(0, 100));
      const { error } = await q;
      if (error) throw error;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Lead capture + response-time settings (manager) ───────────────────────
  const newKey = (prefix) => `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;

  router.get('/api/settings/capture', auth, adminOnly, async (req, res) => {
    try {
      let { data: s } = await supabase.from('settings')
        .select('capture_key, google_webhook_key, sla_enabled, sla_minutes, sla_escalate_minutes')
        .eq('account_id', req.user.accountId).single();
      if (!s.capture_key || !s.google_webhook_key) {
        const patch = { capture_key: s.capture_key || newKey('cf'), google_webhook_key: s.google_webhook_key || newKey('gk') };
        await supabase.from('settings').update(patch).eq('account_id', req.user.accountId);
        s = { ...s, ...patch };
      }
      res.json({
        captureKey: s.capture_key, googleKey: s.google_webhook_key,
        sla: { enabled: s.sla_enabled, minutes: s.sla_minutes, escalateMinutes: s.sla_escalate_minutes },
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/capture/rotate', auth, adminOnly, async (req, res) => {
    try {
      const which = req.body.which === 'google' ? 'google_webhook_key' : 'capture_key';
      const value = newKey(which === 'capture_key' ? 'cf' : 'gk');
      await supabase.from('settings').update({ [which]: value }).eq('account_id', req.user.accountId);
      res.json({ key: value });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.patch('/api/settings/sla', auth, adminOnly, async (req, res) => {
    try {
      const { enabled, minutes, escalateMinutes } = req.body;
      const m = Number(minutes), x = Number(escalateMinutes);
      if (!Number.isInteger(m) || m < 1 || m > 1440) return res.status(400).json({ message: 'Response time must be 1–1440 minutes.' });
      if (!Number.isInteger(x) || x < 1 || x > 2880) return res.status(400).json({ message: 'Escalation delay must be 1–2880 minutes.' });
      const { error } = await supabase.from('settings')
        .update({ sla_enabled: !!enabled, sla_minutes: m, sla_escalate_minutes: x }).eq('account_id', req.user.accountId);
      if (error) throw error;
      res.json({ message: 'Response-time rules saved.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  return router;
}
