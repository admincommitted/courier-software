'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Button, ErrorBox, Input, Label, useAction } from '@/components/ui';
import { api, session } from '@/lib/api';
import { isFieldUser } from '@/lib/field';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await run(() => api('/auth/login', { body: { email, password } }));
    if (r) {
      session.set(r.accessToken, r.user);
      router.replace(r.user.permissions?.includes('portal:use') ? '/portal' : isFieldUser(r.user.permissions ?? []) ? '/field' : '/');
    }
  }

  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
      <form className="panel" onSubmit={submit} style={{ width: 340 }}>
        <h1>Sign in</h1>
        <ErrorBox error={error} />
        <Label>Email<Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus /></Label>
        <div style={{ height: 10 }} />
        <Label>Password<Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Label>
        <div style={{ height: 16 }} />
        <Button variant="primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </div>
  );
}
