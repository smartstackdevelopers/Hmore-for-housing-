import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FactGrid } from '@/components/dashboard/mobileChrome';
import { Feedback, StaffPage, StatusRow } from '@/components/staff/ui';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { EmptyState, ErrorState, LoadingScreen } from '@/components/ui/States';
import { FONT_MEDIUM, FONT_SEMIBOLD } from '@/constants/fonts';
import { theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { hmoreErrorMessage } from '@/lib/hmore/client';
import {
  formatDate,
  getPropertyAudit,
  getResidentFile,
  isAuditManager,
  ISO_DATE,
  listAuditProperties,
  listForms,
  listMyResidents,
  RATING_TONE,
  SOURCE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  updateResidentDetails,
  type AuditItem,
  type FormDef,
  type Rating,
  type ResidentFile,
} from '@/lib/hmore/services/staff/supportAudit';

export const SUPPORT_AUDIT_KEY = ['hmore', 'support-audit'] as const;

const RATING_TEXT: Record<Rating, string> = { GREEN: 'Green', AMBER: 'Amber', RED: 'Red' };

export function RatingChip({ rating }: { rating: Rating | null }) {
  if (!rating) return <Chip label="No residents" tone="gray" />;
  return <Chip label={RATING_TEXT[rating]} tone={RATING_TONE[rating]} dot />;
}

export function GdprNote() {
  return (
    <Text style={styles.gdpr}>
      Confidential resident records. Keep paper files in the office (UK GDPR): photograph or scan signed forms instead of taking them out.
    </Text>
  );
}

function openResident(tenantId: string) {
  router.push({ pathname: '/(app)/staff/support-audit/resident/[tenantId]', params: { tenantId } });
}

function openRecord(tenantId: string, form: string, id?: string) {
  router.push({ pathname: '/(app)/staff/support-audit/record', params: id ? { tenantId, form, id } : { tenantId, form } });
}

/** Entry screen: managers pick a property, support workers see their caseload's files. */
export function SupportAuditHome() {
  const { user } = useAuth();
  const manager = isAuditManager(user?.role);
  const properties = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'properties', user?.role],
    queryFn: () => listAuditProperties(user?.role),
    enabled: manager,
  });
  const residents = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'my-residents', user?.role],
    queryFn: () => listMyResidents(user?.role),
    enabled: !manager,
  });
  const query = manager ? properties : residents;

  if (query.isLoading) return <LoadingScreen message="Loading support audit..." />;
  if (query.isError) {
    return <ErrorState message={hmoreErrorMessage(query.error, 'Could not load the support audit')} onRetry={query.refetch} />;
  }

  return (
    <StaffPage
      title="Support audit"
      subtitle={
        manager
          ? 'Resident files for the Windrush support audit, by property. A missing file is rated red.'
          : 'Resident files for the people on your caseload. Complete the WR forms the auditor checks.'
      }
      onRefresh={query.refetch}
      refreshing={query.isRefetching}
    >
      {manager ? (
        (properties.data ?? []).length === 0 ? (
          <EmptyState title="No properties yet" message="Add properties and residents on the web first." compact />
        ) : (
          (properties.data ?? []).map((p) => (
            <StatusRow
              key={p.id}
              name={p.name}
              title={p.name}
              subtitle={`${p.address}\n${p.summary.current} current · ${p.summary.former} former (last 6 months)`}
              chip={p.summary.overall ? RATING_TEXT[p.summary.overall] : 'No residents'}
              tone={p.summary.overall ? RATING_TONE[p.summary.overall] : 'gray'}
              onPress={() =>
                router.push({ pathname: '/(app)/staff/support-audit/property/[propertyId]', params: { propertyId: p.id } })
              }
            />
          ))
        )
      ) : (residents.data ?? []).length === 0 ? (
        <EmptyState title="No residents assigned" message="Residents appear here once they are on your caseload." compact />
      ) : (
        (residents.data ?? []).map((r) => (
          <StatusRow
            key={r.tenant_id}
            name={r.name}
            title={r.name}
            subtitle={[r.property?.name, r.room ? `Room ${r.room}` : null, r.current ? null : 'Former resident', r.missing_count ? `${r.missing_count} missing` : 'All on file']
              .filter(Boolean)
              .join(' · ')}
            chip={RATING_TEXT[r.rating]}
            tone={RATING_TONE[r.rating]}
            onPress={() => openResident(r.tenant_id)}
          />
        ))
      )}
      <GdprNote />
    </StaffPage>
  );
}

/** Property audit for managers: residents list (current and recent former) with each file's rating. */
export function PropertyAuditScreen() {
  const { propertyId } = useLocalSearchParams<{ propertyId: string }>();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'property', propertyId, user?.role],
    queryFn: () => getPropertyAudit(user?.role, propertyId),
    enabled: !!propertyId && isAuditManager(user?.role),
  });

  if (!isAuditManager(user?.role)) {
    return <EmptyState title="Property audit is for managers" message="Ask an organisation admin to run it." />;
  }
  if (query.isLoading) return <LoadingScreen message="Loading property audit..." />;
  if (query.isError || !query.data) {
    return <ErrorState message={hmoreErrorMessage(query.error, 'Could not load this property audit')} onRetry={query.refetch} />;
  }

  const { property, summary, residents, as_of } = query.data;
  const current = residents.filter((r) => r.current);
  const former = residents.filter((r) => !r.current);

  return (
    <StaffPage title={property.name} subtitle={property.address} onRefresh={query.refetch} refreshing={query.isRefetching}>
      <View style={styles.row}>
        <RatingChip rating={summary.overall} />
        <Text style={styles.meta}>As of {formatDate(as_of)}</Text>
      </View>
      <FactGrid
        items={[
          { label: 'Current residents', value: String(summary.current) },
          { label: 'Former (6 months)', value: String(summary.former) },
          { label: 'Green', value: String(summary.counts.GREEN ?? 0) },
          { label: 'Amber / Red', value: `${summary.counts.AMBER ?? 0} / ${summary.counts.RED ?? 0}` },
        ]}
      />
      {[
        { title: 'Residents list', items: current },
        { title: 'Former residents', items: former },
      ].map((group) =>
        group.items.length ? (
          <View key={group.title}>
            <Text style={styles.section}>{group.title}</Text>
            {group.items.map((r) => (
              <StatusRow
                key={r.tenant_id}
                name={r.name}
                title={r.name}
                subtitle={[
                  r.room ? `Room ${r.room}` : null,
                  r.phone ?? 'Phone missing',
                  r.current ? `In ${formatDate(r.move_in_date)}` : `Left ${formatDate(r.move_out_date)}`,
                  r.missing_count ? `${r.missing_count} missing` : 'All on file',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                chip={RATING_TEXT[r.rating]}
                tone={RATING_TONE[r.rating]}
                onPress={() => openResident(r.tenant_id)}
              />
            ))}
          </View>
        ) : null,
      )}
      {residents.length === 0 ? <EmptyState title="No residents" message="No current or recent residents at this property." compact /> : null}
      <Text style={styles.note}>The printable audit pack and the signed scans ZIP are on the web, under Support audit.</Text>
      <GdprNote />
    </StaffPage>
  );
}

function ChecklistItem({
  item,
  form,
  latestId,
  tenantId,
}: {
  item: AuditItem;
  form: FormDef | undefined;
  latestId: string | undefined;
  tenantId: string;
}) {
  const label = item.code === 'CONTACT' ? 'Phone' : item.code === 'REFERRAL' ? 'Referral' : item.code;
  const source = form?.source ? SOURCE_LABEL[form.source] : undefined;
  const canWrite = !!form && !form.source && item.status !== 'not_required';
  return (
    <Card style={styles.item}>
      <View style={styles.itemHead}>
        <View style={styles.itemCopy}>
          <Text style={styles.itemTitle}>
            {label} <Text style={styles.itemSub}>{item.title}</Text>
          </Text>
          {item.detail ? <Text style={styles.meta}>{item.detail}</Text> : null}
          <Text style={styles.meta}>
            {item.latest_date ? `Latest ${formatDate(item.latest_date)}` : 'Nothing dated yet'}
            {item.count > 1 ? ` · ${item.count} on file` : ''}
          </Text>
          {source ? <Text style={styles.meta}>{source}</Text> : null}
        </View>
        <Chip label={STATUS_LABEL[item.status]} tone={STATUS_TONE[item.status]} />
      </View>
      {canWrite ? (
        <View style={styles.actions}>
          {latestId && !form.repeatable ? (
            <Button title="Open" size="sm" variant="soft" onPress={() => openRecord(tenantId, form.code, latestId)} />
          ) : null}
          {!latestId || form.repeatable ? (
            <Button title="Add" size="sm" variant="outline" onPress={() => openRecord(tenantId, form.code)} />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function DetailsCard({ file, onSaved }: { file: ResidentFile; onSaved: () => void }) {
  const { user } = useAuth();
  const { resident } = file;
  const [phone, setPhone] = useState(resident.phone ?? '');
  const [referral, setReferral] = useState(resident.referral_agency ?? '');
  const [moveIn, setMoveIn] = useState(resident.move_in_date ?? '');
  const [moveOut, setMoveOut] = useState(resident.move_out_date ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPhone(resident.phone ?? '');
    setReferral(resident.referral_agency ?? '');
    setMoveIn(resident.move_in_date ?? '');
    setMoveOut(resident.move_out_date ?? '');
  }, [resident.phone, resident.referral_agency, resident.move_in_date, resident.move_out_date]);

  const save = useMutation({
    mutationFn: () =>
      updateResidentDetails(user?.role, resident.id, {
        phone: phone.trim() || null,
        referral_agency: referral.trim() || null,
        move_in_date: moveIn.trim() || null,
        move_out_date: moveOut.trim() || null,
      }),
    onSuccess: () => {
      setSaved(true);
      onSaved();
    },
    onError: (e) => setError(hmoreErrorMessage(e, 'Could not save the details')),
  });

  function submit() {
    setSaved(false);
    setError(null);
    for (const [label, value] of [
      ['Moved in', moveIn],
      ['Moved out', moveOut],
    ] as const) {
      if (value.trim() && !ISO_DATE.test(value.trim())) {
        setError(`${label}: use the date format YYYY-MM-DD.`);
        return;
      }
    }
    save.mutate();
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.cardTitle}>Resident details</Text>
      {saved ? <Feedback text="Details saved." tone="ok" /> : null}
      {error ? <Feedback text={error} /> : null}
      <Input label="Contact phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Input
        label="Referral agency"
        value={referral}
        onChangeText={setReferral}
        hint="Leave blank for a direct referral. If an agency referred them, add their referral form too."
      />
      <Input label="Moved in" value={moveIn} onChangeText={setMoveIn} placeholder="YYYY-MM-DD" />
      <Input label="Moved out" value={moveOut} onChangeText={setMoveOut} placeholder="YYYY-MM-DD" hint="Only when the resident has left (needs WR-20)." />
      <Button title="Save details" onPress={submit} loading={save.isPending} fullWidth />
    </Card>
  );
}

/** One resident's file: audit checklist, details and the WR forms on file. */
export function ResidentFileScreen() {
  const { tenantId } = useLocalSearchParams<{ tenantId: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const file = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'resident', tenantId, user?.role],
    queryFn: () => getResidentFile(user?.role, tenantId),
    enabled: !!tenantId,
  });
  const forms = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'forms', user?.role],
    queryFn: () => listForms(user?.role),
    staleTime: 60 * 60 * 1000,
  });

  if (file.isLoading || forms.isLoading) return <LoadingScreen message="Loading resident file..." />;
  if (file.isError || forms.isError || !file.data) {
    return (
      <ErrorState
        message={hmoreErrorMessage(file.error ?? forms.error, 'Could not load this resident file')}
        onRetry={() => {
          void file.refetch();
          void forms.refetch();
        }}
      />
    );
  }

  const { resident, audit, records } = file.data;
  const formByCode = new Map((forms.data ?? []).map((f) => [f.code, f]));
  const latestByCode = new Map<string, string>();
  for (const r of records) if (!latestByCode.has(r.form_code)) latestByCode.set(r.form_code, r.id);
  const checklistCodes = new Set(audit.items.map((i) => i.code));
  const extraForms = (forms.data ?? []).filter((f) => !f.source && f.audit === 'pack' && !checklistCodes.has(f.code));
  const done = audit.items.filter((i) => i.status === 'complete' || i.status === 'on_file' || i.status === 'not_required').length;

  return (
    <StaffPage
      title={resident.name}
      subtitle={[resident.property?.name, resident.room ? `Room ${resident.room}` : null, audit.current ? 'Current resident' : `Left ${formatDate(resident.move_out_date)}`]
        .filter(Boolean)
        .join(' · ')}
      onRefresh={file.refetch}
      refreshing={file.isRefetching}
    >
      <View style={styles.row}>
        <RatingChip rating={audit.rating} />
        <Text style={styles.meta}>
          {done} of {audit.items.length} checks met
        </Text>
      </View>
      {audit.missing_count ? (
        <Feedback text={`${audit.missing_count} item(s) missing: the file is rated red until they are on file.`} />
      ) : (
        <Feedback text="Everything the auditor checks is on file." tone="ok" />
      )}

      <Text style={styles.section}>Audit checklist</Text>
      {audit.items.map((item) => (
        <ChecklistItem
          key={item.code}
          item={item}
          form={formByCode.get(item.code)}
          latestId={latestByCode.get(item.code)}
          tenantId={resident.id}
        />
      ))}

      {extraForms.length ? (
        <>
          <Text style={styles.section}>Other forms</Text>
          <Card style={styles.card}>
            <View style={styles.actions}>
              {extraForms.map((f) => (
                <Button key={f.code} title={`${f.code} ${f.title}`} size="sm" variant="outline" onPress={() => openRecord(resident.id, f.code)} />
              ))}
            </View>
          </Card>
        </>
      ) : null}

      <DetailsCard file={file.data} onSaved={() => void queryClient.invalidateQueries({ queryKey: SUPPORT_AUDIT_KEY })} />

      <Text style={styles.section}>Forms on file</Text>
      {records.length === 0 ? (
        <EmptyState title="No forms yet" message="Add forms from the checklist above." compact />
      ) : (
        records.map((r) => (
          <StatusRow
            key={r.id}
            name={r.form_code}
            title={`${r.form_code} ${r.form_title}`}
            subtitle={[formatDate(r.record_date), r.review_date ? `Review by ${formatDate(r.review_date)}` : null, r.scan ? 'Signed scan attached' : 'No signed scan']
              .filter(Boolean)
              .join(' · ')}
            chip={r.status === 'completed' ? 'Completed' : 'Draft'}
            tone={r.status === 'completed' ? 'green' : 'amber'}
            onPress={() => openRecord(resident.id, r.form_code, r.id)}
          />
        ))
      )}
      <GdprNote />
    </StaffPage>
  );
}

export const auditStyles = StyleSheet.create({
  section: {
    fontFamily: FONT_SEMIBOLD,
    fontSize: 13,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: theme.colors.textMuted,
    marginTop: theme.spacing.sm,
    marginBottom: 8,
  },
  meta: { fontFamily: FONT_MEDIUM, fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, lineHeight: 17 },
  card: { marginBottom: theme.spacing.md },
  cardTitle: { fontFamily: FONT_SEMIBOLD, fontSize: 16, color: theme.colors.text, marginBottom: theme.spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  gdpr: { fontFamily: FONT_MEDIUM, fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginTop: theme.spacing.md },
});

const styles = StyleSheet.create({
  ...auditStyles,
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: theme.spacing.sm },
  note: { fontFamily: FONT_MEDIUM, fontSize: 13, color: theme.colors.textSecondary, marginTop: theme.spacing.sm, lineHeight: 19 },
  item: { marginBottom: 10 },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemCopy: { flex: 1, minWidth: 0 },
  itemTitle: { fontFamily: FONT_SEMIBOLD, fontSize: 15, color: theme.colors.text },
  itemSub: { fontFamily: FONT_MEDIUM, color: theme.colors.textSecondary },
});
