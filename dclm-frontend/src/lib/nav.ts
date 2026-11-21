import type { IconName } from '../components/ui/Icon';

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  path: string;
  module: string | null; // null = always visible to any authenticated user (Dashboard has no ViewSet/module of its own)
  /** Shown by follow-up role rather than module: 'mine' for anyone who
   *  shepherds or holds tasks, 'review' for coordinators and administrators. */
  followup?: 'mine' | 'review';
  /** Sections opened from the menu (20 November 2026). Each is the same
   *  page with ?tab=key; the first is shown when there is no tab. */
  children?: { key: string; label: string }[];
}

export function childLabel(item: NavItem | undefined, tab: string | null) {
  if (!item?.children) return '';
  return (item.children.find((c) => c.key === tab) ?? item.children[0]).label;
}

// Ported exactly from the demo's NAV_ITEMS, now with each item mapped to
// its real backend module (Batch 0.6's permission system) for genuine
// role-based filtering in Batch 3.2, replacing the demo's role.nav array.
export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', path: '/', module: null },
  { key: 'my-followup', label: 'My follow-up', icon: 'user', path: '/follow-up', module: null, followup: 'mine' },
  { key: 'followup-review', label: 'Follow-up Review', icon: 'target', path: '/followup-review', module: null, followup: 'review',
    children: [{ key: 'review', label: 'Review list' }, { key: 'weekly', label: 'Weekly Review' },
      { key: 'lapsed', label: 'Lapsed' }, { key: 'overview', label: 'Overview' }] },
  { key: 'attendance', label: 'Attendance', icon: 'check', path: '/attendance', module: 'attendance' },
  { key: 'members', label: 'Members', icon: 'users', path: '/members', module: 'members' },
  { key: 'newcomers', label: 'Newcomers & Follow-up', icon: 'userplus', path: '/newcomers', module: 'newcomers' },
  // Under the newcomers module: the same people do both jobs, and a
  // separate permission would mean one more thing to configure for no gain.
  { key: 'enquiries', label: 'Online Enquiries', icon: 'userplus', path: '/enquiries', module: 'newcomers' },
  { key: 'finance', label: 'Finance', icon: 'coin', path: '/finance', module: 'finance',
    children: [{ key: 'overview', label: 'Overview' }, { key: 'income', label: 'Income (giving)' },
      { key: 'expenses', label: 'Expenses' }, { key: 'projects', label: 'Projects' },
      { key: 'remittance', label: 'Remittance' }, { key: 'monthend', label: 'Month-end balance' }] },
  { key: 'goals', label: 'Goals', icon: 'target', path: '/goals', module: 'goals' },
  { key: 'reports', label: 'Reports', icon: 'doc', path: '/reports', module: 'reports' },
  { key: 'admin', label: 'Admin', icon: 'gear', path: '/admin', module: 'admin',
    children: [{ key: 'users', label: 'Users & Roles' }, { key: 'meetings', label: 'Meeting Types & Households' },
      { key: 'rules', label: 'Follow-up Rules' }, { key: 'config', label: 'Config Lists' },
      { key: 'bank', label: 'Message Bank' }, { key: 'audit', label: 'Audit Log' },
      { key: 'alerts', label: 'Alerts' }, { key: 'settings', label: 'Settings' }] },
  // module: null so the guide shows for every role. Someone with the
  // narrowest permissions is exactly who needs it most.
  { key: 'help', label: 'Help & Guide', icon: 'doc', path: '/help', module: null },
];
