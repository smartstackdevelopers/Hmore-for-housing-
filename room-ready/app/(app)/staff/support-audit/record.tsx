import { ResidentRecordForm } from '@/components/staff/ResidentRecordForm';
import { useAuth } from '@/contexts/AuthContext';
import { isSupportShellRole } from '@/lib/hmore/roles';

export default function SupportAuditRecordScreen() {
  const { hmore, user } = useAuth();
  if (!hmore || !isSupportShellRole(user?.role)) return null;
  return <ResidentRecordForm />;
}
