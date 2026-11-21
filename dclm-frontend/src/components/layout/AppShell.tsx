import { TopProgress } from './TopProgress';
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { NAV_ITEMS, childLabel } from '../../lib/nav';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { clearViewingLocation } from '../../api/viewing';
import { useAuth } from '../../context/AuthContext';

interface AppShellProps {
  pageTitle: string;
  children: ReactNode;
}

export function AppShell({ pageTitle, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  // The section in the title, for example Finance · Expenses.
  const group = NAV_ITEMS.find((i) => i.children && i.path === loc.pathname);
  const title = group ? `${pageTitle} · ${childLabel(group, new URLSearchParams(loc.search).get('tab'))}` : pageTitle;

  async function handleLogout() {
    clearViewingLocation();
    await logout();
    navigate('/login', { replace: true });
  }


  return (
    <div className="shell">
      <TopProgress />
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="main">
        <Topbar
          pageTitle={title}
          onMenuClick={() => setSidebarOpen(true)}
          onLogout={handleLogout}
        />
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
