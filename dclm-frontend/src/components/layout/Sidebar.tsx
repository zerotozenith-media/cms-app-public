import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { NAV_ITEMS, type NavItem } from '../../lib/nav';
import { useAuth } from '../../context/AuthContext';
import { useFollowUpAccess } from '../../api/accountability';
import logoBadge from '../../assets/logo-badge.png';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const { hasPermission } = useAuth();
  const { data: access } = useFollowUpAccess();
  // Real role-based filtering, replacing the demo's role.nav array ,
  // an item shows only if the user's role has can_view on its module,
  // or it has no module at all (Dashboard, visible to any authenticated user).
  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.followup === 'mine') return !!access && (access.can_shepherd || access.has_tasks || access.can_review);
    if (item.followup === 'review') return !!access?.can_review;
    return item.module === null || hasPermission(item.module, 'view');
  });

  return (
    <>
      <div className={`backdrop${open ? ' show' : ''}`} onClick={onClose} />
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="side-brand">
          <img src={logoBadge} alt="DCLM Bahrain logo" />
          <span>
            <b>DCLM Bahrain</b>
            <span>Church Management</span>
          </span>
          <button
            className="side-close"
            aria-label="Close menu"
            style={{ position: 'absolute', right: 12, top: 16 }}
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <nav className="side-nav">
          {visibleItems.map((item) => item.children ? <NavGroup key={item.key} item={item} onClose={onClose} /> : (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={onClose}
            >
              <Icon name={item.icon} size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">DCLM Bahrain · version 11</div>
      </aside>
    </>
  );
}

const Chevron = () => (
  <svg className="nav-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

/**
 * A menu heading with its sections under it (20 November 2026): Finance,
 * Admin and Follow-up Review. The arrow points right when closed and down
 * when open, and a faint line joins the sections to their heading. The
 * group on the current page opens by itself.
 */
function NavGroup({ item, onClose }: { item: NavItem; onClose: () => void }) {
  const loc = useLocation();
  const here = loc.pathname === item.path;
  const tab = new URLSearchParams(loc.search).get('tab');
  const current = here ? (item.children!.find((c) => c.key === tab) ?? item.children![0]).key : '';
  const [open, setOpen] = useState(here);
  useEffect(() => { if (here) setOpen(true); }, [here]);
  const id = `nav-${item.key}`;
  return (
    <div className={`nav-group${open ? ' open' : ''}`}>
      <button type="button" className={`nav-item nav-group-btn${here ? ' here' : ''}`} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>
        <Icon name={item.icon} size={18} />
        {item.label}
        <Chevron />
      </button>
      {open && (
        <div className="nav-sub" id={id}>
          {item.children!.map((c, i) => (
            <Link key={c.key} to={i === 0 ? item.path : `${item.path}?tab=${c.key}`} onClick={onClose}
              className={c.key === current ? 'active' : ''} aria-current={c.key === current ? 'page' : undefined}>{c.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
