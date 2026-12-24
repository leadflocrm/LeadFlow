// Single place for public-facing company details used by the landing and legal pages.
// Set the VITE_ values in frontend/.env (or your host's env settings) before launch.
// Anything left empty is simply not shown on the legal pages: fill in real details, never placeholders.
export const BRAND = {
  name: 'LeadFlow',
  // Registered legal name of the business that operates LeadFlow (e.g. "Acme Software Pvt Ltd").
  legalEntity: import.meta.env.VITE_LEGAL_ENTITY || 'LeadFlow',
  // Contact for privacy, data deletion and legal requests (also used for Meta App Review).
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'leadflocrm@gmail.com',
  jurisdiction: import.meta.env.VITE_LEGAL_JURISDICTION || 'India',
  // Registered postal address, shown under "Contact" when set.
  legalAddress: import.meta.env.VITE_LEGAL_ADDRESS || '',
  legalUpdated: '22 December 2026',
};
