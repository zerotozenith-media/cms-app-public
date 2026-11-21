import { useSearchParams } from 'react-router-dom';
import { useAdminUsers, useAdminLocations } from '../../api/admin';
import { useMeetingTypes } from '../../api/attendance';
import { useHouseholds } from '../../api/members';
import { StatRow, type StatItem } from '../../components/ui/StatRow';
import { UsersRolesTab } from './UsersRolesTab';
import { MeetingTypesHouseholdsTab } from './MeetingTypesHouseholdsTab';
import { ConfigListsTab } from './ConfigListsTab';
import { AuditLogTab } from './AuditLogTab';
import { MessageBankTab } from './MessageBankTab';
import { AlertsTab } from './AlertsTab';
import { FollowUpRulesTab } from './FollowUpRulesTab';
import { SettingsTab } from './SettingsTab';

type Tab = 'users' | 'meetings' | 'rules' | 'config' | 'bank' | 'audit' | 'alerts' | 'settings';
const TABS: Tab[] = ['users', 'meetings', 'rules', 'config', 'bank', 'audit', 'alerts', 'settings'];

export function AdminPage() {
  // The section comes from the Admin menu (20 November 2026).
  const [params] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'users') as Tab;
  const { data: users } = useAdminUsers();
  const { data: meetingTypes } = useMeetingTypes();
  const { data: households } = useHouseholds();
  const { data: locations } = useAdminLocations();

  const stats: StatItem[] = [
    { icon: 'users', color: 'blue', label: 'Users', value: users?.length ?? 0 },
    { icon: 'check', color: 'blue', label: 'Meeting types', value: meetingTypes?.length ?? 0 },
    { icon: 'user', color: 'amber', label: 'Households', value: households?.length ?? 0 },
    { icon: 'gear', color: 'gray', label: 'Locations', value: locations?.length ?? 0 },
  ];

  return (
    <>
      {tab === 'users' && <StatRow stats={stats} loading={!users || !meetingTypes || !households || !locations} />}
      {tab === 'users' && <UsersRolesTab />}
      {tab === 'meetings' && <MeetingTypesHouseholdsTab />}
      {tab === 'rules' && <FollowUpRulesTab />}
      {tab === 'config' && <ConfigListsTab />}
      {tab === 'bank' && <MessageBankTab />}
      {tab === 'audit' && <AuditLogTab />}
      {tab === 'alerts' && <AlertsTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}
