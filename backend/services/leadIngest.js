import supabase from '../config/supabaseClient.js';
import { notifyManager } from './notify.js';
import { attributionColumns } from './attribution.js';
import { autoEnrollNewLead } from './sequences.js';
import { liftSuppression, recordConsent } from './privacy.js';
import { resolveLeadCampaign } from './campaigns.js';

// One entry point for every lead source (website form, API, Google Ads, Meta, WhatsApp).
// Dedupes on Meta lead id, then email, then the last 10 phone digits. A duplicate is merged
// (missing fields filled in) instead of creating a second record.

const clean = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : v ?? null) || null;
export const phoneKey = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-10) : null;
};

export function createLeadIngestor({ calculateLeadScore, autoAssignLead, logLeadActivity }) {
  const findExisting = async (accountId, { metaLeadId, email, phone }) => {
    if (metaLeadId) {
      const { data } = await supabase.from('leads').select('*').eq('account_id', accountId).eq('meta_lead_id', metaLeadId).maybeSingle();
      if (data) return data;
    }
    if (email) {
      const { data } = await supabase.from('leads').select('*').eq('account_id', accountId).eq('email', email).limit(1);
      if (data?.[0]) return data[0];
    }
    const key = phoneKey(phone);
    if (key) {
      const { data } = await supabase.from('leads').select('*').eq('account_id', accountId).eq('phone_normalized', key)
        .order('created_at', { ascending: true }).limit(1);
      if (data?.[0]) return data[0];
    }
    return null;
  };

  return async function ingestLead(accountId, input) {
    const email = clean(input.email, 254)?.toLowerCase() || null;
    const phone = clean(input.phone, 40);
    const name = clean(input.name, 200) || email || phone || 'Unknown lead';
    const source = clean(input.source, 80) || 'Website';
    const message = clean(input.message, 2000);

    if (!email && !phoneKey(phone)) {
      throw Object.assign(new Error('A lead needs an email or a phone number.'), { status: 400 });
    }

    // Every caller of ingestLead is person-initiated (form, ad form, inbound message):
    // someone who was erased but reached out again is allowed back in.
    await liftSuppression(accountId, { email, phone });

    const existing = await findExisting(accountId, { metaLeadId: input.metaLeadId, email, phone });

    if (existing) {
      // Merge: fill gaps only, never overwrite what the team already has.
      const patch = {};
      if (!existing.email && email) patch.email = email;
      if (!existing.phone && phone) patch.phone = phone;
      if (!existing.company_name && input.company) patch.company_name = clean(input.company, 200);
      if (!existing.meta_lead_id && input.metaLeadId) patch.meta_lead_id = input.metaLeadId;
      if (!existing.ad_platform) {
        for (const [k, v] of Object.entries(attributionColumns(input))) if (v && !existing[k]) patch[k] = v;
      }
      if (Object.keys(patch).length) await supabase.from('leads').update(patch).eq('id', existing.id);

      await logLeadActivity(accountId, existing.id, 'duplicate_merged', { source, message, utm: input.utm || {} });
      if (input.consent) {
        await supabase.from('leads').update({ consent_at: new Date().toISOString(), consent_source: input.consent.source, consent_text: input.consent.text, email_opt_out: false, whatsapp_opt_out: false }).eq('id', existing.id);
        await recordConsent(accountId, existing.id, { action: 'granted', ...input.consent });
      }
      return { lead: { ...existing, ...patch }, created: false };
    }

    const scoring = calculateLeadScore({ source, phone });
    const { data: lead, error } = await supabase.from('leads').insert([{
      account_id: accountId,
      name, email, phone,
      company_name: clean(input.company, 200),
      notes: message,
      source,
      status: input.status || 'New',
      pipeline_id: input.pipelineId || null,
      stage_id: input.stageId || null,
      meta_lead_id: input.metaLeadId || null,
      form_id: input.formId || null,
      campaign_id: input.campaignId || null,
      crm_campaign_id: await resolveLeadCampaign(accountId, { campaignId: input.crmCampaignId, source }),
      utm: input.utm || {},
      ...attributionColumns(input),
      landing_page: clean(input.landingPage, 500),
      ...(input.consent ? { consent_at: new Date().toISOString(), consent_source: input.consent.source, consent_text: input.consent.text } : {}),
      assigned_to: input.assignedTo || null,
      score: scoring.score,
      priority: scoring.priority,
      next_follow_up_at: scoring.next_follow_up_at,
      follow_up_status: scoring.follow_up_status,
      ...(input.createdAt ? { created_at: input.createdAt } : {}),
    }]).select().single();

    if (error) {
      // Lost a race with a concurrent insert of the same email: treat as duplicate.
      if (error.code === '23505') {
        const again = await findExisting(accountId, { metaLeadId: input.metaLeadId, email, phone });
        if (again) return { lead: again, created: false };
      }
      throw error;
    }

    await logLeadActivity(accountId, lead.id, 'created', { source, message, utm: input.utm || {} });
    if (input.consent) await recordConsent(accountId, lead.id, { action: 'granted', ...input.consent });

    const assignee = lead.assigned_to || (scoring.priority !== 'low' ? await autoAssignLead(accountId, lead.id, scoring.priority) : null);
    if (!assignee) {
      await notifyManager(accountId, { type: 'new_lead', title: `New lead: ${name}`, body: `From ${source}. Not assigned yet.`, leadId: lead.id });
    }

    await autoEnrollNewLead(accountId, lead);

    return { lead: { ...lead, assigned_to: assignee || lead.assigned_to }, created: true };
  };
}
