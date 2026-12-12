import {
  LayoutGrid, Sun, Users, BarChart3, PieChart, Megaphone, Repeat, MessageSquare, CreditCard, Settings,
  MessageCircle, Palette, Mail, ClipboardList, Shield, Download, Globe, Inbox, Blocks, LifeBuoy,
} from 'lucide-react';

// Single source of truth for navigation (desktop rail + panel, and the phone bottom bar / "More" sheet).
// `admin: true` items are only shown to the manager.
export const NAV = [
  { id: 'home', label: 'Dashboard', icon: LayoutGrid, path: '/app', exact: true },
  { id: 'today', label: 'My Day', icon: Sun, path: '/app/today' },
  {
    id: 'crm', label: 'CRM', icon: Users, children: [
      { label: 'Leads', path: '/app/leads', icon: Users },
      { label: 'Analytics', path: '/app/analytics', icon: BarChart3, admin: true },
      { label: 'Marketing ROI', path: '/app/roi', icon: PieChart, admin: true },
    ],
  },
  {
    id: 'marketing', label: 'Marketing', icon: Megaphone, children: [
      { label: 'Facebook & Instagram', path: '/app/ads', icon: Globe, admin: true },
      { label: 'Campaigns', path: '/app/campaign', icon: Megaphone },
      { label: 'Sequences', path: '/app/sequences', icon: Repeat, admin: true },
    ],
  },
  { id: 'chat', label: 'Chat', icon: MessageSquare, path: '/app/chat' },
  { id: 'subscription', label: 'Subscription', icon: CreditCard, path: '/app/subscription', admin: true },
  {
    id: 'settings', label: 'Settings', icon: Settings, admin: true, children: [
      { label: 'Team', path: '/app/settings/team', icon: Users },
      { label: 'Lead Capture', path: '/app/settings/capture', icon: Inbox },
      { label: 'WhatsApp', path: '/app/settings/whatsapp', icon: MessageCircle },
      { label: 'Meta Connection', path: '/app/settings/meta-ads', icon: Globe },
      { label: 'Email / SMTP', path: '/app/settings/email', icon: Mail },
      { label: 'Calling & Portals', path: '/app/settings/integrations', icon: Blocks },
      { label: 'Lead Rules', path: '/app/settings/rules', icon: ClipboardList },
      { label: 'Branding', path: '/app/settings/branding', icon: Palette },
      { label: 'Privacy & Security', path: '/app/settings/security', icon: Shield },
      { label: 'Data Export', path: '/app/settings/export', icon: Download },
    ],
  },
];

export const HELP = { id: 'help', label: 'Help & Support', icon: LifeBuoy, path: '/app/help' };

export const visibleNav = (isAdmin) => NAV
  .filter(s => !s.admin || isAdmin)
  .map(s => (s.children ? { ...s, children: s.children.filter(c => !c.admin || isAdmin) } : s))
  .filter(s => !s.children || s.children.length);

export const matches = (pathname, path, exact) => (exact ? pathname === path || pathname === `${path}/` : pathname === path || pathname.startsWith(`${path}/`));

// Which top-level section owns the current URL.
export const sectionFor = (pathname, nav) => {
  for (const s of nav) {
    if (s.children?.some(c => matches(pathname, c.path))) return s.id;
    if (s.path && matches(pathname, s.path, s.exact)) return s.id;
  }
  if (pathname.startsWith('/app/settings')) return 'settings';
  if (pathname.startsWith('/app/help')) return 'help';
  return 'home';
};

// Title of the page at this URL, for the header (child label wins over its section).
export const titleFor = (pathname, nav) => {
  for (const s of nav) {
    const child = s.children?.find(c => matches(pathname, c.path));
    if (child) return { section: s.label, page: child.label };
    if (s.path && matches(pathname, s.path, s.exact)) return { section: null, page: s.label };
  }
  if (pathname.startsWith('/app/help')) return { section: null, page: 'Help & Support' };
  if (pathname.startsWith('/app/campaign/')) return { section: 'Marketing', page: 'Campaign' };
  return { section: null, page: 'Dashboard' };
};
