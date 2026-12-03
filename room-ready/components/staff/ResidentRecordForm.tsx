import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';

import { auditStyles, GdprNote, SUPPORT_AUDIT_KEY } from '@/components/staff/SupportAudit';
import { ChoiceRow, Feedback, StaffPage } from '@/components/staff/ui';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { EmptyState, ErrorState, LoadingScreen } from '@/components/ui/States';
import { FONT_SEMIBOLD } from '@/constants/fonts';
import { theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { hmoreErrorMessage } from '@/lib/hmore/client';
import {
  answerText,
  createRecord,
  deleteRecord,
  deleteScan,
  formatDate,
  getResidentFile,
  ISO_DATE,
  listForms,
  todayIso,
  updateRecord,
  uploadScan,
  type FormField,
  type RecordInput,
} from '@/lib/hmore/services/staff/supportAudit';
import { pickDocument, pickImage } from '@/lib/uploads';

const MAX_SCAN_BYTES = 10 * 1024 * 1024;

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    // Alert buttons are not supported by react-native-web.
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

function FieldInput({ field, value, onChange }: { field: FormField; value: string; onChange: (v: string) => void }) {
  const label = field.required ? `${field.label} *` : field.label;
  if (field.type === 'yes_no' || field.type === 'select') {
    const options =
      field.type === 'yes_no'
        ? [
            { id: 'yes', label: 'Yes' },
            { id: 'no', label: 'No' },
          ]
        : (field.options ?? []).map((o) => ({ id: o, label: o }));
    return (
      <View>
        <Text style={styles.label}>{label}</Text>
        <ChoiceRow options={options} value={value} onChange={(id) => onChange(id === value ? '' : id)} />
      </View>
    );
  }
  return (
    <Input
      label={label}
      value={value}
      onChangeText={onChange}
      multiline={field.type === 'long_text'}
      placeholder={field.type === 'date' ? 'YYYY-MM-DD' : undefined}
    />
  );
}

/** Create or edit one WR form for a resident, and attach its signed scan. */
export function ResidentRecordForm() {
  const params = useLocalSearchParams<{ tenantId: string; form: string; id?: string }>();
  const { tenantId, form: formCode } = params;
  const [recordId, setRecordId] = useState<string | undefined>(params.id || undefined);
  const { user } = useAuth();
  const role = user?.role;
  const queryClient = useQueryClient();

  const forms = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'forms', role],
    queryFn: () => listForms(role),
    staleTime: 60 * 60 * 1000,
  });
  const file = useQuery({
    queryKey: [...SUPPORT_AUDIT_KEY, 'resident', tenantId, role],
    queryFn: () => getResidentFile(role, tenantId),
    enabled: !!tenantId,
  });

  const form = forms.data?.find((f) => f.code === formCode && !f.source);
  const record = recordId ? file.data?.records.find((r) => r.id === recordId) : undefined;
  const fields = useMemo(() => [...(form?.fields ?? [])].sort((a, b) => a.order - b.order), [form]);

  const [recordDate, setRecordDate] = useState(todayIso());
  const [reviewDate, setReviewDate] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  // Fill the form once from the saved record (not on every refetch, so edits are kept).
  useEffect(() => {
    if (!form) return;
    const key = record?.id ?? 'new';
    if (loadedFor === key || (recordId && !record)) return;
    setRecordDate(record?.record_date ?? todayIso());
    setReviewDate(record?.review_date ?? '');
    const next: Record<string, string> = {};
    for (const f of form.fields) next[f.key] = answerText(f, record?.answers[f.key]);
    setAnswers(next);
    setLoadedFor(key);
  }, [form, record, recordId, loadedFor]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: SUPPORT_AUDIT_KEY });

  const save = useMutation({
    mutationFn: (status: RecordInput['status']) => {
      const body: RecordInput = { status, record_date: recordDate.trim(), answers: {} };
      for (const f of fields) {
        const v = (answers[f.key] ?? '').trim();
        if (v) body.answers[f.key] = v;
      }
      if (form?.has_review_date) body.review_date = reviewDate.trim() || null;
      return recordId
        ? updateRecord(role, tenantId, recordId, body)
        : createRecord(role, tenantId, { ...body, form_code: formCode });
    },
    onSuccess: async (saved, status) => {
      setRecordId(saved.id);
      setLoadedFor(saved.id);
      setNotice({ text: status === 'completed' ? 'Form completed and saved.' : 'Draft saved.', ok: true });
      await refresh();
    },
    onError: (e) => setNotice({ text: hmoreErrorMessage(e, 'Could not save this form'), ok: false }),
  });

  const scan = useMutation({
    mutationFn: async (kind: 'photo' | 'pdf') => {
      if (!recordId) throw new Error('Save the form first.');
      const picked = kind === 'photo' ? await pickImage() : await pickDocument();
      if (!picked) return null;
      const name = ('name' in picked && picked.name) || ('fileName' in picked && picked.fileName) || (kind === 'photo' ? 'scan.jpg' : 'scan.pdf');
      const mimeType = picked.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'application/pdf');
      const size = picked.file?.size ?? ('fileSize' in picked ? picked.fileSize : 'size' in picked ? picked.size : undefined);
      if (size && size > MAX_SCAN_BYTES) throw new Error('Scans must be 10 MB or smaller.');
      await uploadScan(role, tenantId, recordId, { uri: picked.uri, name, mimeType, file: picked.file ?? null });
      return name;
    },
    onSuccess: async (name) => {
      if (!name) return;
      setNotice({ text: `Signed scan attached: ${name}.`, ok: true });
      await refresh();
    },
    onError: (e) => setNotice({ text: hmoreErrorMessage(e, 'Could not attach the scan'), ok: false }),
  });

  const removeScan = useMutation({
    mutationFn: () => deleteScan(role, tenantId, recordId!),
    onSuccess: async () => {
      setNotice({ text: 'Scan removed.', ok: true });
      await refresh();
    },
    onError: (e) => setNotice({ text: hmoreErrorMessage(e, 'Could not remove the scan'), ok: false }),
  });

  const remove = useMutation({
    mutationFn: () => deleteRecord(role, tenantId, recordId!),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
    onError: (e) => setNotice({ text: hmoreErrorMessage(e, 'Could not delete this form'), ok: false }),
  });

  if (forms.isLoading || file.isLoading) return <LoadingScreen message="Loading form..." />;
  if (forms.isError || file.isError) {
    return <ErrorState message={hmoreErrorMessage(forms.error ?? file.error, 'Could not load this form')} onRetry={() => void refresh()} />;
  }
  if (!form) return <EmptyState title="Unknown form" message="This form cannot be filled in here." />;
  if (recordId && !record && !save.isPending) {
    return <EmptyState title="Form not found" message="It may have been deleted." />;
  }

  function submit(status: RecordInput['status']) {
    setNotice(null);
    if (!ISO_DATE.test(recordDate.trim())) {
      setNotice({ text: 'Date: use the format YYYY-MM-DD.', ok: false });
      return;
    }
    if (form?.has_review_date && reviewDate.trim() && !ISO_DATE.test(reviewDate.trim())) {
      setNotice({ text: 'Review date: use the format YYYY-MM-DD.', ok: false });
      return;
    }
    if (status === 'completed') {
      const missing = fields.filter((f) => f.required && !(answers[f.key] ?? '').trim()).map((f) => f.label);
      if (missing.length) {
        setNotice({ text: `To complete, fill in: ${missing.join(', ')}. Or save as a draft.`, ok: false });
        return;
      }
    }
    save.mutate(status);
  }

  const busy = save.isPending || scan.isPending || removeScan.isPending || remove.isPending;
  const residentName = file.data?.resident.name ?? 'Resident';

  return (
    <StaffPage title={`${form.code} ${form.title}`} subtitle={residentName}>
      <View style={styles.row}>
        {record ? (
          <Chip label={record.status === 'completed' ? 'Completed' : 'Draft'} tone={record.status === 'completed' ? 'green' : 'amber'} />
        ) : (
          <Chip label="New" tone="blue" />
        )}
        {form.staff_only ? <Chip label="Staff eyes only" tone="navy" icon="lock-closed-outline" /> : null}
      </View>
      {notice ? <Feedback text={notice.text} tone={notice.ok ? 'ok' : 'warn'} /> : null}

      <Card style={auditStyles.card}>
        <Input label="Date *" value={recordDate} onChangeText={setRecordDate} placeholder="YYYY-MM-DD" />
        {form.has_review_date ? (
          <Input label="Review by" value={reviewDate} onChangeText={setReviewDate} placeholder="YYYY-MM-DD" />
        ) : null}
        {fields.map((f) => (
          <FieldInput key={f.key} field={f} value={answers[f.key] ?? ''} onChange={(v) => setAnswers((a) => ({ ...a, [f.key]: v }))} />
        ))}
        <View style={styles.buttons}>
          <Button title="Save draft" variant="outline" onPress={() => submit('draft')} disabled={busy} loading={save.isPending && save.variables === 'draft'} />
          <Button title="Mark complete" onPress={() => submit('completed')} disabled={busy} loading={save.isPending && save.variables === 'completed'} />
        </View>
      </Card>

      <Card style={auditStyles.card}>
        <Text style={auditStyles.cardTitle}>Signed scan</Text>
        {!recordId ? (
          <Text style={auditStyles.meta}>Save the form first, then attach a photo or PDF of the signed paper copy.</Text>
        ) : record?.scan ? (
          <>
            <Text style={auditStyles.meta}>
              {record.scan.filename} · {Math.max(1, Math.round(record.scan.size_bytes / 1024))} KB
              {record.completed_at ? ` · completed ${formatDate(record.completed_at)}` : ''}
            </Text>
            <View style={auditStyles.actions}>
              <Button title="Replace with photo" size="sm" variant="soft" onPress={() => scan.mutate('photo')} disabled={busy} />
              <Button title="Replace with PDF" size="sm" variant="soft" onPress={() => scan.mutate('pdf')} disabled={busy} />
              <Button
                title="Remove scan"
                size="sm"
                variant="ghost"
                onPress={() => confirmAction('Remove scan?', 'The signed scan will be removed from this form.', () => removeScan.mutate())}
                disabled={busy}
              />
            </View>
          </>
        ) : (
          <>
            <Text style={auditStyles.meta}>No scan yet. Photograph the signed form in the office, or attach a PDF (10 MB max).</Text>
            <View style={auditStyles.actions}>
              <Button title="Attach photo" size="sm" variant="soft" onPress={() => scan.mutate('photo')} disabled={busy} loading={scan.isPending && scan.variables === 'photo'} />
              <Button title="Attach PDF" size="sm" variant="soft" onPress={() => scan.mutate('pdf')} disabled={busy} loading={scan.isPending && scan.variables === 'pdf'} />
            </View>
          </>
        )}
      </Card>

      {recordId ? (
        <Button
          title="Delete this form"
          variant="danger"
          onPress={() => confirmAction('Delete this form?', `${form.code} for ${residentName} will be deleted.`, () => remove.mutate())}
          disabled={busy}
          fullWidth
        />
      ) : null}
      <GdprNote />
    </StaffPage>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: theme.spacing.sm },
  label: { fontFamily: FONT_SEMIBOLD, fontSize: 13, color: theme.colors.text, marginBottom: 6 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
});
