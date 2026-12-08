// Single place for public-facing company details used by the landing and legal pages.
// Set these in frontend/.env (or your host's env settings) before launch.
export const BRAND = {
  name: 'LeadFlow',
  legalEntity: import.meta.env.VITE_LEGAL_ENTITY || 'LeadFlow',
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'support@example.com',
  jurisdiction: import.meta.env.VITE_LEGAL_JURISDICTION || 'India',
  legalUpdated: '8 December 2026',
};
