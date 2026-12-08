// Convert legacy Workflow definitions into Sequence definitions.
// Pure function (no DB) so it can be unit-tested; scripts/migrate-workflows.js applies it.

const TRIGGER_NOTES = {
  lead_status_change: 'when a lead changes status',
  follow_up_overdue: 'when a follow-up is overdue',
  lead_replied: 'when a lead replies',
  lead_score_drop: 'when a lead score drops',
  campaign_sent: 'after a campaign message',
};

export function convertWorkflow(wf) {
  const steps = [];
  const skipped = [];
  let pendingDelay = 0;
  const push = (step) => { steps.push({ id: `m${steps.length + 1}`, delayMinutes: pendingDelay, ...step }); pendingDelay = 0; };

  for (const st of Array.isArray(wf.steps) ? wf.steps : []) {
    const t = st.type;
    if (t === 'wait') { pendingDelay += Math.max(0, Number(st.delay) || 0); continue; }
    if (t === 'send_whatsapp' || t === 'whatsapp') {
      if (st.templateName) push({ channel: 'whatsapp', templateName: st.templateName, language: st.language || 'en' });
      else push({ channel: 'whatsapp', text: st.message || st.template || 'Hi {{first_name}}!' });
    } else if (t === 'send_email' || t === 'email') {
      push({ channel: 'email', subject: st.subject || `A note for you, {{first_name}}`, body: st.message || st.template || 'Hi {{first_name}},' });
    } else if (t === 'move_status' || t === 'move_stage') {
      if (st.stage) push({ channel: 'status', status: st.stage }); else skipped.push('Move to stage (no stage chosen)');
    } else if (t === 'notify_admin') {
      push({ channel: 'notify', title: st.notifyMsg || 'A lead needs attention: {{name}}', notifyWho: 'manager' });
    } else if (t === 'assign_agent' || t === 'assign') {
      push({ channel: 'notify', title: `Assign {{name}} to someone${st.agentNote ? ` — ${st.agentNote}` : ''}`, notifyWho: 'manager' });
    } else if (t === 'send_sms') {
      push({ channel: 'task', title: `Send SMS to {{name}}: ${(st.message || '').slice(0, 120)}`, taskType: 'follow_up' });
    } else if (t === 'add_note') {
      push({ channel: 'task', title: `Note: ${(st.note || '').slice(0, 150)}`, taskType: 'follow_up' });
    } else {
      skipped.push(t === 'add_tag' ? `Add tag "${st.tag || ''}" (tags are not supported)` : `Unknown step "${t}"`);
    }
  }

  const auto = wf.trigger === 'lead_created';
  const note = auto ? '' : TRIGGER_NOTES[wf.trigger] ? ` (was: ${TRIGGER_NOTES[wf.trigger]})` : '';
  return {
    sequence: {
      name: `${wf.name || 'Workflow'}${note}`.slice(0, 120),
      trigger: auto ? 'lead_created' : 'manual',
      is_active: false, // always paused: the manager reviews before anything is sent
      stop_on_reply: true, quiet_start: 21, quiet_end: 9, skip_weekends: false,
      steps,
    },
    skipped,
    empty: steps.length === 0,
  };
}
