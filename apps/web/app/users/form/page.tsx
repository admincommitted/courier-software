'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import PermissionMatrix, { Catalog } from '@/components/PermissionMatrix';
import Shell from '@/components/Shell';
import UsersTabs from '@/components/UsersTabs';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, useAction, useApi } from '@/components/ui';
import { api, can, openFile, upload } from '@/lib/api';

const KYC = [['AADHAAR', 'Aadhaar'], ['PAN', 'PAN'], ['PASSPORT', 'Passport'], ['DL', 'Driving licence'], ['VOTER', 'Voter ID']];
const MODES = ['AIR', 'SURFACE', 'OCEAN'];
const blank = { name: '', email: '', phone: '', password: '', confirm: '', roleId: '', companyId: '', hubIds: [] as string[], validTill: '', birthDate: '', joiningDate: '', kycType: '', kycNo: '', active: true, onLeave: false, awbServiceTypes: [] as string[], extraPermissions: [] as string[], deniedPermissions: [] as string[] };
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : '');

/** ITD Users > New User: details, KYC, login rules, hubs, service types and the permission matrix. */
export default function UserForm() {
  const router = useRouter();
  const [id, setId] = useState('');
  useEffect(() => { setId(new URLSearchParams(window.location.search).get('id') ?? ''); }, []);
  const user = useApi<any>(id ? `/users/${id}` : null);
  const roles = useApi<any[]>('/roles');
  const hubs = useApi<any[]>('/hubs');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const catalog = useApi<Catalog>('/auth/permissions');
  const act = useAction();
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const u = user.data;
    if (!u) return;
    setF({ ...blank, name: u.name, email: u.email, phone: u.phone ?? '', roleId: u.role.id, companyId: u.companyId ?? '', hubIds: u.hubs.map((h: any) => h.hubId), validTill: d10(u.validTill), birthDate: d10(u.birthDate), joiningDate: d10(u.joiningDate), kycType: u.kycType ?? '', kycNo: u.kycNo ?? '', active: u.active, onLeave: u.onLeave, awbServiceTypes: u.awbServiceTypes, extraPermissions: u.extraPermissions, deniedPermissions: u.deniedPermissions });
  }, [user.data]);
  const role = roles.data?.find((r) => r.id === f.roleId);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const editable = id ? can('users:update') : can('users:create');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    if (f.password && f.password !== f.confirm) { act.setError('Passwords do not match'); return; }
    const { confirm: _c, password, ...rest } = f;
    const body = { ...rest, phone: f.phone || null, companyId: f.companyId || null, validTill: f.validTill || null, birthDate: f.birthDate || null, joiningDate: f.joiningDate || null, kycType: f.kycType || null, kycNo: f.kycNo || null, ...(password ? { password } : {}) };
    const r = await act.run(() => api<any>(id ? `/users/${id}` : '/users', { method: id ? 'PATCH' : 'POST', body }));
    if (r) {
      setMsg('Saved');
      if (!id) { setId(r.id); router.replace(`/users/form?id=${r.id}`); } else user.setData(r);
    }
  };
  const send = async (kind: 'kyc' | 'photo', file?: File) => {
    if (!file || !id) return;
    const r = await act.run(() => upload(`/users/${id}/files/${kind}`, file));
    if (r) user.setData(r);
  };

  return (
    <Shell title={id ? 'Edit user' : 'New user'}>
      <h1>Users & roles</h1>
      <UsersTabs />
      <ErrorBox error={act.error || user.error} />
      <form onSubmit={save}>
        <Card>
          <div className="row" style={{ alignItems: 'center', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>{id ? f.name || 'User' : 'New user'}</h2>
            {msg && <span className="ok">{msg}</span>}
            <div className="spacer" />
            <Label className="check-inline"><Input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} disabled={!editable} />Active</Label>
            <Label className="check-inline" title="Cannot log in while on leave"><Input type="checkbox" checked={f.onLeave} onChange={(e) => setF({ ...f, onLeave: e.target.checked })} disabled={!editable} />On leave</Label>
          </div>
          <div className="form-grid">
            <Label>Company<NativeSelect value={f.companyId} onChange={set('companyId')}><option value="">–</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</NativeSelect></Label>
            <Label>Name<Input value={f.name} onChange={set('name')} required /></Label>
            <Label>Email ID<Input type="email" value={f.email} onChange={set('email')} required /></Label>
            <Label>Contact no.<Input value={f.phone} onChange={set('phone')} maxLength={20} /></Label>
            <Label>Role<NativeSelect value={f.roleId} onChange={set('roleId')} required><option value="">Select…</option>{roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect></Label>
            <Label>Birth date<Input type="date" value={f.birthDate} onChange={set('birthDate')} /></Label>
            <Label>Joining date<Input type="date" value={f.joiningDate} onChange={set('joiningDate')} /></Label>
            <Label>Login valid till<Input type="date" value={f.validTill} onChange={set('validTill')} /></Label>
            <Label>KYC type<NativeSelect value={f.kycType} onChange={set('kycType')}><option value="">–</option>{KYC.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
            <Label>KYC no.<Input value={f.kycNo} onChange={(e) => setF({ ...f, kycNo: e.target.value.toUpperCase() })} maxLength={30} /></Label>
            <Label>{id ? 'New password (leave blank to keep)' : 'Password (10+ chars)'}<Input type="password" autoComplete="new-password" minLength={10} value={f.password} onChange={set('password')} required={!id} /></Label>
            <Label>Confirm password<Input type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} required={!id || !!f.password} /></Label>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div>
              <div className="muted" style={{ fontSize: 12 }}>User assigned hub (none = all)</div>
              <div className="row" style={{ gap: 8 }}>{hubs.data?.map((h) => <Label key={h.id} className="check-inline"><Input type="checkbox" checked={f.hubIds.includes(h.id)} onChange={(e) => setF({ ...f, hubIds: e.target.checked ? [...f.hubIds, h.id] : f.hubIds.filter((x) => x !== h.id) })} />{h.code}</Label>)}</div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: 12 }}>AWB service type (none = all)</div>
              <div className="row" style={{ gap: 8 }}>{MODES.map((m) => <Label key={m} className="check-inline"><Input type="checkbox" checked={f.awbServiceTypes.includes(m)} onChange={(e) => setF({ ...f, awbServiceTypes: e.target.checked ? [...f.awbServiceTypes, m] : f.awbServiceTypes.filter((x) => x !== m) })} />{m}</Label>)}</div>
            </div>
            {id && user.data && (
              <>
                <div>
                  <div className="muted" style={{ fontSize: 12 }}>KYC document</div>
                  <div className="row" style={{ gap: 6 }}>{user.data.hasKycDoc && <Button type="button" variant="link" onClick={() => act.run(() => openFile(`/users/${id}/files/kyc`))}>View</Button>}{editable && <Input type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => send('kyc', e.target.files?.[0])} />}</div>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 12 }}>Profile photo</div>
                  <div className="row" style={{ gap: 6 }}>{user.data.hasPhoto && <Button type="button" variant="link" onClick={() => act.run(() => openFile(`/users/${id}/files/photo`))}>View</Button>}{editable && <Input type="file" accept=".jpg,.jpeg,.png" onChange={(e) => send('photo', e.target.files?.[0])} />}</div>
                </div>
              </>
            )}
            {!id && <span className="muted" style={{ fontSize: 12, alignSelf: 'center' }}>KYC document and photo can be added after saving.</span>}
          </div>
        </Card>
        <Card>
          <h2>Permissions {role && <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>· from role {role.name}</span>}</h2>
          {!role && <span className="muted">Pick a role first.</span>}
          {role && catalog.data && (
            <PermissionMatrix catalog={catalog.data} base={role.permissions} extra={f.extraPermissions} denied={f.deniedPermissions} mode="user" disabled={!editable || !can('roles:view')}
              onChange={(v) => setF({ ...f, extraPermissions: v.extra ?? f.extraPermissions, deniedPermissions: v.denied ?? f.deniedPermissions })} />
          )}
        </Card>
        {editable && <div className="row"><Button type="submit" variant="primary" disabled={act.busy}>Save</Button><Button type="button" onClick={() => router.push('/users')}>Back</Button></div>}
      </form>
    </Shell>
  );
}
