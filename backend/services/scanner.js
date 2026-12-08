import supabase from '../config/supabaseClient.js';
import { notify, getManagerId } from './notify.js';
import { sendCapiBatch, syncDueSpend } from './metaAds.js';
import { runSequences } from './sequences.js';

// Runs every minute. Claims are atomic (FOR UPDATE SKIP LOCKED in SQL), so several
// server instances never send the same alert twice.

const minutesLate = (due) => Math.max(0, Math.round((Date.now() - new Date(due).getTime()) / 60000));

export async function runSlaScan() {
  const { data: rows, error } = await supabase.rpc('claim_sla_breaches', { batch: 100 });
  if (error) { console.error('[SLA scan]', error.message); return; }

  for (const r of rows || []) {
    const manager = await getManagerId(r.account_id);
    const late = minutesLate(r.due_at);

    if (r.new_stage === 1) {
      // First breach: tell the owner. Unassigned leads go straight to the manager.
      const to = r.assigned_to || manager;
      await notify(r.account_id, to, {
        type: 'sla_breach', leadId: r.lead_id,
        title: `Respond now: ${r.name}`,
        body: r.assigned_to ? `Response deadline passed ${late} min ago.` : `Unassigned lead waiting ${late} min. Assign or respond.`,
      });
    } else {
      // Escalation: manager is told, owner gets a second nudge.
      await notify(r.account_id, manager, {
        type: 'sla_escalation', leadId: r.lead_id,
        title: `Escalation: ${r.name} still not contacted`,
        body: `No response ${late} min after the deadline.`,
      });
      if (r.assigned_to && r.assigned_to !== manager) {
        await notify(r.account_id, r.assigned_to, {
          type: 'sla_escalation', leadId: r.lead_id,
          title: `Escalated to your manager: ${r.name}`, body: 'Please contact this lead now.',
        });
      }
    }
    await supabase.from('lead_activities').insert([{
      account_id: r.account_id, lead_id: r.lead_id,
      type: r.new_stage === 1 ? 'sla_breached' : 'sla_escalated', metadata: { minutes_late: late },
    }]);
  }
}

export async function runTaskScan() {
  const { data: rows, error } = await supabase.rpc('claim_due_tasks', { batch: 100 });
  if (error) { console.error('[Task scan]', error.message); return; }
  for (const t of rows || []) {
    await notify(t.account_id, t.assigned_to, {
      type: 'task_due', leadId: t.lead_id, taskId: t.task_id,
      title: `Due now: ${t.title}`,
      body: `Scheduled for ${new Date(t.due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
    });
  }
}

let running = false;
export async function runScanners() {
  if (running) return;
  running = true;
  try { await runSlaScan(); await runTaskScan(); await runSequences(); await sendCapiBatch(); await syncDueSpend(); }
  catch (e) { console.error('[Scanners]', e.message); }
  finally { running = false; }
}
