'use client';

import { useEffect, useRef, useState } from 'react';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import { toast } from 'sonner';
import { useChallenge } from '@/components/Turnstile';
import { verifyEmail } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

export default function VerifyEmail() {
  const { user, refreshUser } = useAuth();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const send = useChallenge('email_send');
  const verify = useChallenge('email_verify');

  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining(remaining - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  const confirm = sent && !resending;
  const challenge = confirm ? verify : send;
  const syncProfile = async () => {
    const profile = await refreshUser();
    if (profile?.id === user?.id && profile?.email_verified_at) {
      toast.success('Email berhasil diverifikasi.');
    } else {
      setSyncPending(true);
      setMessage('Status verifikasi belum dapat dikonfirmasi. Periksa kembali tanpa mengirim kode lagi.');
    }
  };

  const request = async () => {
    if (pending.current || (!syncPending && (!challenge.ready || (!confirm && remaining)))) return;
    if (syncPending) {
      pending.current = true;
      setBusy(true);
      try { await syncProfile(); } finally { pending.current = false; setBusy(false); }
      return;
    }
    if (confirm && !/^[0-9]{6}$/.test(code)) {
      setMessage('Masukkan enam digit kode dari email Anda.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      const res = await challenge.submit(token => verifyEmail(token, confirm ? code : undefined));
      if (!res) return;
      if (res.success && confirm) {
        await syncProfile();
        return;
      }
      if (res.success) {
        setResending(false);
        verify.reset();
        setSent(true);
        setRemaining(60);
        setCode('');
      }
      if (res.field === 'otp') setCode('');
      if (res.field === 'turnstile') toast.error(res.message);
      else setMessage(res.message);
    } finally { pending.current = false; setBusy(false); }
  };

  return <form noValidate className="bg-card border border-border rounded-2xl p-5 mb-6 space-y-4" onSubmit={e => {
    e.preventDefault();
    void request();
  }}>
    <h2 className="font-gaming font-bold">Verifikasi email</h2>
    <p className="text-sm text-muted-foreground">Verifikasi email untuk deposit, belanja sebagai member, dan pembuatan kunci API.</p>
    {confirm && !syncPending && <>
      <label htmlFor="email-otp" className="block text-sm font-medium">Kode dari email</label>
      <OTPInput id="email-otp" aria-describedby="verification-status" autoComplete="one-time-code"
        inputMode="numeric" pasteTransformer={value => value.trim()} pattern={REGEXP_ONLY_DIGITS} maxLength={6} value={code}
        onChange={setCode} disabled={busy} containerClassName="flex w-full max-w-xs gap-1.5"
        render={({ slots }) => <>{slots.map(({ char, isActive }, i) => (
          <span key={i} aria-hidden="true" className={`grid flex-1 place-items-center h-12 min-w-0 rounded-lg border bg-background text-xl font-semibold tabular-nums ${isActive ? 'border-primary ring-2 ring-primary/50' : 'border-border'}`}>
            {char || <span className="text-muted-foreground/60">–</span>}
          </span>
        ))}</>} />
    </>}
    {!syncPending && challenge.widget}
    <p id="verification-status" role="status" className="text-sm">{message}</p>
    <div className="flex items-center gap-3 flex-wrap">
      <button type="submit" disabled={busy || (!syncPending && !challenge.ready)}
        className="rounded-xl bg-primary text-primary-foreground font-bold p-3 disabled:opacity-50">
        {busy ? 'Memproses…' : syncPending ? 'Periksa status' : confirm ? 'Verifikasi kode' : 'Kirim kode verifikasi'}
      </button>
      {sent && <button type="button" disabled={busy || !!remaining} className="text-sm font-medium underline disabled:no-underline disabled:text-muted-foreground" onClick={() => {
        verify.reset();
        send.reset();
        setSyncPending(false);
        setResending(!resending);
        setMessage('');
      }}>
        {remaining ? `Kirim ulang dalam ${remaining} dtk` : resending ? 'Kembali ke kode sebelumnya' : 'Kirim ulang kode'}
      </button>}
    </div>
  </form>;
}
