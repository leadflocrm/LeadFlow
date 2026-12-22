// Same shape the lead list uses, so a saved lead updates the list in place.
export const toListLead = (r) => ({
  _id: r.id || r._id, id: r.id || r._id, name: r.name, email: r.email, phone: r.phone, source: r.source, status: r.status,
  dealValue: r.deal_value ?? r.dealValue, companyName: r.company_name ?? r.companyName, notes: r.notes,
  assigned_to: r.assigned_to, crmCampaignId: r.crm_campaign_id ?? r.crmCampaignId ?? null,
  ...(r.assigned_to_name !== undefined ? { assigned_to_name: r.assigned_to_name } : {}),
});
