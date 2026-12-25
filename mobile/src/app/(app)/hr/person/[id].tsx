// An employee's file, native (the website's HrPerson): personal and contract details, pay, logins, documents, the team,
// phones, the final settlement and the history. HR and the administrator edit it; only HR changes pay and checks documents.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, STAY, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { CustodyCard, custodyWarning } from '@/components/HrCustody';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { pickPhoto } from '@/lib/pick-file';
import { sarIn } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DEVICE_ST, firstOfMonth, isHrM, LEAVE_REASONS, profileValues, ROLE_LABEL, workDays, type People, type PersonFile, type Settlement } from '@/lib/hr-core';
import { openAttachment } from '@/lib/mail-file';
import { DOC_KIND, hrStatus, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const hrm = isHrM(user?.role);
  const r = useQuery({ queryKey: ['hr', 'person', id], queryFn: () => api<PersonFile>('GET', `/api/hr/people/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  // A manager who opens a team member's file sees their attendance instead (as on the website).
  useEffect(() => { if (r.data?.team_view) router.replace({ pathname: '/me/attendance', params: { staff: id } }); }, [r.data?.team_view, id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const yesNo = [{ value: '0', label: t('No') }, { value: '1', label: t('Yes') }];
  const top = <TopBar title={r.data?.staff.name ?? t('Employee')} icon="person" onBack={back} />;
  if (r.isPending || r.data?.team_view) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const x = r.data, s = x.staff, p = x.profile ?? {}, can = x.can, sal = x.salaries?.[0];
  const active = s.status === 'ACTIVE';
  const fail = (e: unknown) => Alert.alert(t((e as Error).message));

  const edit = async () => {
    try {
      const people = (await api<People>('GET', '/api/hr/people')).employees.filter((o) => o.id !== s.id && (o.status ?? 'ACTIVE') === 'ACTIVE');
      const v = profileValues(x.profile);
      const f = (name: keyof typeof v, label: string, kind: SheetField['kind'] = 'text', more: Partial<SheetField> = {}): SheetField => ({ name, label: t(label), kind, value: v[name], ...more });
      setSheet({
        title: t('Edit file'), ok: t('Save'), done: 'Saved',
        fields: [
          f('name_ar', 'Name in Arabic'), f('nationality', 'Nationality'), f('saudi', 'Saudi', 'choose', { options: yesNo }),
          f('gender', 'Gender', 'choose', { options: [{ value: '', label: '—' }, { value: 'M', label: t('Male') }, { value: 'F', label: t('Female') }] }), f('birth_date', 'Date of birth', 'date'),
          f('mobile', 'Mobile'), f('emergency_name', 'Emergency contact'), f('emergency_phone', 'Emergency phone'),
          f('id_number', 'ID / Iqama number'), f('passport_no', 'Passport number'), f('border_no', 'Border number'),
          f('manager_staff_id', 'Direct manager', 'choose', { options: [{ value: '', label: '—' }, ...people.map((o) => ({ value: String(o.id), label: `${o.staff_no} · ${o.name}` }))] }),
          f('start_date', 'Start date', 'date'), f('probation_end', 'Probation ends', 'date'),
          f('contract_type', 'Contract type', 'choose', { options: [{ value: '', label: '—' }, { value: 'FIXED', label: t('Fixed term') }, { value: 'OPEN', label: t('Open-ended') }] }),
          f('contract_start', 'Contract start', 'date'), f('contract_end', 'Contract end', 'date'),
          f('work_start', 'Usual start (if not on a schedule)', 'time'), f('work_end', 'Usual end', 'time'),
          f('work_days', 'Working days (0 = Sunday … 6 = Saturday)', 'text', { placeholder: '0,1,2,3,4,6' }),
          f('geo_free', 'Can clock in away from the workplace', 'choose', { options: [{ value: '0', label: t('No') }, { value: '1', label: t('Yes (drivers, sales)') }] }),
          ...(hrm ? [f('bank_name', 'Bank'), f('iban', 'IBAN', 'text', { placeholder: 'SA…' }), f('gosi_no', 'GOSI number'), f('gosi_date', 'GOSI registration date', 'date')] : []),
        ],
        save: async (vals) => { await api('PUT', `/api/hr/people/${s.id}`, vals); },
      });
    } catch (e) { fail(e); }
  };
  // the reference photo: HR adds, replaces or removes it; the old picture is not kept
  const photo = async (camera: boolean) => {
    try {
      const p = await pickPhoto(camera);
      if (!p) return;
      await api('PUT', `/api/hr/people/${s.id}/photo`, { photo: p.data });
      await r.refetch();
    } catch (e) { fail(e); }
  };
  const removePhoto = () => Alert.alert(t('Remove the reference photo?'), t('Managers will no longer see it beside the clock-in selfies.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { api('DELETE', `/api/hr/people/${s.id}/photo`).then(() => r.refetch()).catch(fail); } },
  ]);
  const pay = () => setSheet({
    title: t('Change pay'), ok: t('Save'), done: 'Saved', intro: t('The old pay stays on record. The new pay starts on the date you give.'),
    fields: [
      { name: 'effective_from', label: t('Starts from'), kind: 'date', required: true, value: firstOfMonth(user?.today ?? '') },
      { name: 'basic', label: t('Basic (SAR)'), kind: 'decimal', required: true, value: sal ? sarIn(sal.basic_h) : '' },
      { name: 'housing', label: t('Housing (SAR)'), kind: 'decimal', value: sal ? sarIn(sal.housing_h) : '' },
      { name: 'transport', label: t('Transport (SAR)'), kind: 'decimal', value: sal ? sarIn(sal.transport_h) : '' },
      { name: 'food', label: t('Food (SAR)'), kind: 'decimal', value: sal ? sarIn(sal.food_h) : '' },
      { name: 'other', label: t('Other allowances (SAR)'), kind: 'decimal', value: sal ? sarIn(sal.other_h) : '' },
      { name: 'reason', label: t('Reason'), kind: 'long', required: true },
    ],
    save: async (v) => { await api('POST', `/api/hr/people/${s.id}/salary`, v); },
  });
  const newLogin = () => setSheet({
    title: t('Make an employee login'), ok: t('Make login'), done: 'Login made',
    intro: t('The person signs in with it to clock in, ask for leave and see their payslips. They choose their own password at the first sign-in.'),
    fields: [{ name: 'username', label: t('Username (optional)'), placeholder: `e${String(s.staff_no).toLowerCase()}` }],
    save: async (v) => {
      const out = await api<{ username: string; temporary_password: string }>('POST', `/api/hr/people/${s.id}/login`, v);
      // shown once: the person who made it passes it on
      return `${t('Username')}: ${out.username}\n${t('Temporary password')}: ${out.temporary_password}\n\n${t('Give these to the person. This password is shown only now.')}`;
    },
  });
  const link = async () => {
    try {
      const list = await api<{ id: number; name: string; username: string; role: string }[]>('GET', '/api/hr/logins');
      setSheet({
        title: t('Link an existing login'), ok: t('Link'), done: 'Linked',
        intro: t('For a manager or office person who already signs in: they can then clock in and approve for their team with the same login.'),
        fields: [{ name: 'user_id', label: t('Login'), kind: 'choose', required: true, options: list.map((u) => ({ value: String(u.id), label: `${u.name} · ${u.username} · ${t(ROLE_LABEL[u.role] ?? u.role)}` })) }],
        save: async (v) => { await api('POST', `/api/hr/people/${s.id}/login`, v); },
      });
    } catch (e) { fail(e); }
  };
  const unlink = (uid: number) => Alert.alert(t('Unlink this login?'), t('An employee login is also switched off.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Unlink'), style: 'destructive', onPress: () => { api('DELETE', `/api/hr/people/${s.id}/login/${uid}`).then(() => r.refetch()).catch(fail); } },
  ]);
  const addDoc = () => setSheet({
    title: t('Add a document'), ok: t('Add'), done: 'Added', intro: t('A new document of the same kind replaces the old one, which stays on record.'),
    fields: [
      { name: 'kind', label: t('Document'), kind: 'choose', required: true, options: Object.entries(DOC_KIND).map(([k, l]) => ({ value: k, label: t(l) })) },
      { name: 'number', label: t('Number') }, { name: 'issue_date', label: t('Issued'), kind: 'date' }, { name: 'expiry_date', label: t('Expires'), kind: 'date' },
      { name: 'file', label: t('File (PDF, JPEG or PNG)'), kind: 'file' }, { name: 'note', label: t('Note'), kind: 'long' },
    ],
    save: async (v, files) => { await api('POST', `/api/hr/people/${s.id}/documents`, { ...v, data: files.file?.data, file_name: files.file?.name }); },
  });
  const decideDoc = (docId: number, act: 'accept' | 'refuse' | 'remove') => setSheet({
    title: t(act === 'accept' ? 'Accept document' : act === 'refuse' ? 'Refuse document' : 'Remove document'), ok: t('Save'), done: 'Saved', danger: act !== 'accept',
    fields: act === 'accept'
      ? [{ name: 'expiry_date', label: t('Expires (check it on the document)'), kind: 'date' }, { name: 'number', label: t('Number') }]
      : [{ name: 'note', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/hr/documents/${docId}`, { ...v, action: act }); },
  });
  const settle = () => setSheet({
    title: t('Final settlement'), ok: t('Work it out'), done: 'Sent to the CFO',
    fields: [
      { name: 'last_day', label: t('Last day'), kind: 'date', required: true, value: user?.today },
      { name: 'reason', label: t('Why they are leaving'), kind: 'choose', required: true, options: LEAVE_REASONS.map(([k, l]) => ({ value: k, label: t(l) })) },
    ],
    save: async (v) => {
      const pv = await api<Settlement>('POST', `/api/hr/people/${s.id}/settlement-preview`, v);
      const lines = [
        `${t('Service')}: ${pv.gratuity.years} ${t('years')}`, `${t('Monthly wage')}: SAR ${sar(pv.wage_h)}`,
        `${t('End-of-service gratuity')}: SAR ${sar(pv.gratuity.amount_h)}${pv.gratuity.share < 1 ? ` (${Math.round(pv.gratuity.share * 100)}% / ${sar(pv.gratuity.full_h)})` : ''}`,
        `${t('Unused leave')}: ${pv.leave_days} ${t('days')} · SAR ${sar(pv.leave_pay_h)}`, `${t('Advances still owed')}: SAR ${sar(pv.advances_h)}`,
        `${t('To pay')}: SAR ${sar(pv.total_h)}`, custodyWarning(t, pv.custody_h), '', pv.note,
      ].join('\n');
      const ok = await new Promise<boolean>((res) => Alert.alert(t('Final settlement'), lines, [
        { text: t('Cancel'), style: 'cancel', onPress: () => res(false) }, { text: t('Send to the CFO'), onPress: () => res(true) },
      ]));
      if (!ok) throw new Error(STAY);
      await api('POST', `/api/hr/people/${s.id}/settlement`, v);
    },
  });

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={s.name} sub={[s.staff_no, s.job_title, s.place].filter(Boolean).join(' · ')} icon="person" />
        {s.status === 'LEFT' ? <Badge label={t('Has left')} tone="plain" /> : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Button small kind="plain" icon="calendar-outline" label={t('Attendance')} onPress={() => router.push({ pathname: '/me/attendance', params: { staff: String(s.id) } })} />
          <Button small kind="plain" icon="airplane-outline" label={t('Leave')} onPress={() => router.push({ pathname: '/me/leave', params: { staff: String(s.id) } })} />
          {can.edit ? <Button small icon="create-outline" label={t('Edit file')} onPress={() => { void edit(); }} /> : null}
        </View>

        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Name in Arabic')}>{p.name_ar}</Info>
          <Info k={t('Nationality')}>{p.nationality ? `${p.nationality}${p.saudi ? ` · ${t('Saudi')}` : ''}` : null}</Info>
          <Info k={t('Date of birth')}>{p.birth_date ? fmtDate(p.birth_date) : null}</Info>
          <Info k={t('Gender')}>{p.gender === 'M' ? t('Male') : p.gender === 'F' ? t('Female') : null}</Info>
          <Info k={t('Mobile')}>{p.mobile}</Info>
          <Info k={t('Emergency contact')}>{p.emergency_name ? `${p.emergency_name} ${p.emergency_phone ?? ''}` : null}</Info>
          <Info k={t('ID / Iqama number')}>{p.id_number}</Info>
          <Info k={t('Passport number')}>{p.passport_no}</Info>
          <Info k={t('Direct manager')}>{p.manager_name}</Info>
          <Info k={t('Start date')}>{p.start_date ? fmtDate(p.start_date) : null}</Info>
          <Info k={t('Probation ends')}>{p.probation_end ? fmtDate(p.probation_end) : null}</Info>
          <Info k={t('Contract')}>{p.contract_type ? `${t(p.contract_type === 'FIXED' ? 'Fixed term' : 'Open-ended')}${p.contract_end ? ` → ${fmtDate(p.contract_end)}` : ''}` : null}</Info>
          <Info k={t('Usual hours')}>{p.work_start ? `${p.work_start}–${p.work_end ?? ''} · ${workDays(p.work_days).map((d) => t(d)).join(', ')}` : t('From the schedule')}</Info>
          <Info k={t('Bank')}>{p.iban ? `${p.bank_name ?? ''} ${p.iban}` : null}</Info>
          <Info k={t('GOSI number')}>{p.gosi_no}</Info>
          <Info k={t('Clock in')}>{t(p.geo_free ? 'Anywhere (location recorded)' : 'At the workplace only')}</Info>
        </Card>

        {x.photo_at !== undefined ? (
          <Card title={t('Reference photo')} bodyStyle={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' }}>
            {x.photo_at ? <Image source={authSource(`/api/hr/people/${s.id}/photo?v=${encodeURIComponent(x.photo_at)}`)} style={{ width: 96, height: 96, borderRadius: 12 }} accessibilityLabel={t('Reference photo')} />
              : <T muted style={{ flex: 1 }}>{t('No photo yet. Add one so managers can compare it with the clock-in selfies.')}</T>}
            {can.photo ? (
              <View style={{ gap: 6 }}>
                <Button small kind="plain" icon="camera-outline" label={t(x.photo_at ? 'Replace photo' : 'Add photo')} onPress={() => { void photo(true); }} />
                <Button small kind="plain" icon="images-outline" label={t('Choose from photos')} onPress={() => { void photo(false); }} />
                {x.photo_at ? <Button small kind="plain" label={t('Remove')} onPress={removePhoto} /> : null}
              </View>
            ) : null}
          </Card>
        ) : null}
        {x.salaries ? (
          <Card title={t('Pay')} right={can.pay ? <Button small kind="plain" label={t('Change pay')} onPress={pay} /> : undefined}>
            {sal ? (
              <>
                {([['Basic', sal.basic_h], ['Housing', sal.housing_h], ['Transport', sal.transport_h], ['Food', sal.food_h], ['Other', sal.other_h]] as [string, number][]).map(([k, h]) => (
                  <View key={k} style={os.line}><T muted style={{ flex: 1 }}>{t(k)}</T><T>SAR {sar(h)}</T></View>
                ))}
                <View style={os.line}><T weight="700" style={{ flex: 1 }}>{t('Total a month')}</T><T weight="700">SAR {sar(sal.total_h)}</T></View>
                {x.salaries.length > 1 ? x.salaries.map((o, i) => (
                  <Line key={i} title={`${fmtDate(o.effective_from)} · SAR ${sar(o.total_h)}`} sub={`${o.reason} · ${o.by_name}`} />
                )) : null}
              </>
            ) : <T muted>{t('No pay recorded yet.')}</T>}
          </Card>
        ) : null}

        <CustodyCard c={x.custody} edit={hrm ? { person: s, startDate: p.start_date, open: setSheet } : undefined} />
        <Card title={t('Logins')}>
          {x.logins.length ? x.logins.map((u) => (
            <Line key={u.id} title={u.name} sub={`${u.username} · ${t(ROLE_LABEL[u.role] ?? u.role)}`}
              right={can.edit ? <Button small kind="plain" label={t('Unlink')} onPress={() => unlink(u.id)} /> : null} />
          )) : <T muted>{t('No login yet: this person cannot clock in.')}</T>}
          {can.edit && active ? (
            <View style={[os.row, { flexWrap: 'wrap', marginTop: space.sm }]}>
              <Button small kind="plain" label={t('Link an existing login')} onPress={() => { void link(); }} />
              <Button small label={t('Make an employee login')} onPress={newLogin} />
            </View>
          ) : null}
        </Card>

        <Card title={t('Documents')} right={hrm ? <Button small kind="plain" icon="add" label={t('Add a document')} onPress={addDoc} /> : undefined}>
          {x.documents.length ? x.documents.map((d) => {
            const [w, tone] = hrStatus(d.status);
            return (
              <View key={d.id} style={{ gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderColor: color.line }}>
                <View style={os.row}>
                  <T weight="600" style={{ flex: 1 }}>{t(d.label)}{d.number ? <T size="sm" muted>  {d.number}</T> : null}</T>
                  <Badge label={t(w)} tone={tone} />
                </View>
                <View style={os.row}>
                  <T size="sm" muted style={{ flex: 1 }}>{d.expiry_date ? `${t('Expires')} ${fmtDate(d.expiry_date)}` : '—'}</T>
                  {d.alert === 'EXPIRED' ? <Badge label={t('Expired')} tone="bad" /> : d.alert === 'SOON' ? <Badge label={t('Soon')} tone="warn" /> : null}
                </View>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  {d.has_file ? <Button small kind="plain" icon="document-outline" label={t('Open##link')} onPress={() => { openAttachment(`/api/hr/documents/${d.id}`, `${d.label}-${d.id}`, '').catch(fail); }} /> : null}
                  {hrm && d.status === 'PENDING' ? (
                    <>
                      <Button small kind="plain" label={t('Refuse')} onPress={() => decideDoc(d.id, 'refuse')} />
                      <Button small label={t('Accept')} onPress={() => decideDoc(d.id, 'accept')} />
                    </>
                  ) : hrm && d.status === 'ACTIVE' ? <Button small kind="plain" label={t('Remove')} onPress={() => decideDoc(d.id, 'remove')} /> : null}
                </View>
              </View>
            );
          }) : <T muted>{t('No documents yet.')}</T>}
        </Card>

        {x.team.length ? (
          <Card title={t('Reports to this person')}>
            {x.team.map((m) => <Line key={m.id} title={m.name} onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(m.id) } })} />)}
          </Card>
        ) : null}

        {x.devices?.length ? (
          <Card title={t('Phones')}>
            {x.devices.map((d, i) => <Line key={i} title={d.label || t('Phone')} sub={fmtDateTime(d.decided_at || d.created_at)} right={<T size="sm">{t(DEVICE_ST[d.status] ?? d.status)}</T>} />)}
          </Card>
        ) : null}

        {hrm && active ? (
          <Card title={t('Leaving')} right={<Button small kind="plain" label={t('Final settlement')} onPress={settle} />}>
            <T size="sm" muted>{t('Work out the final settlement: end-of-service gratuity, unused leave and open advances. The CFO approves it.')}</T>
          </Card>
        ) : null}

        <Card title={t('History')}>
          {x.history.length ? x.history.map((h, i) => <Line key={i} title={t(h.summary)} sub={`${fmtDateTime(h.at)} · ${h.by_name ?? ''}`} />) : <T muted>{t('No changes yet.')}</T>}
        </Card>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, extra) => {
        setSheet(null); void r.refetch();
        if (msg === 'Login made') Alert.alert(t(msg), extra);
        else Alert.alert(t(msg), extra ? t(extra) : undefined);
      }} />
    </Screen>
  );
}
