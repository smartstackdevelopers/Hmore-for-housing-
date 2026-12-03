import { PropertyAuditScreen } from '@/components/staff/SupportAudit';
import { useAuth } from '@/contexts/AuthContext';
import { isSupportShellRole } from '@/lib/hmore/roles';

export default function SupportAuditPropertyScreen() {
  const { hmore, user } = useAuth();
  if (!hmore || !isSupportShellRole(user?.role)) return null;
  return <PropertyAuditScreen />;
}
