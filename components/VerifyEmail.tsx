'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useChallenge } from '@/components/Turnstile';
import { verifyEmail } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

export default function VerifyEmail() {
  const { refreshUser } = useAuth();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const challenge = useChallenge(sent ? 'email_verify' : 'email_send');
  return <form noValidate className="bg-card border border-border rounded-2xl p-5 mb-6 space-y-3" onSubmit={async e => {
    e.preventDefault();
    if (!challenge.ready || busy) return;
    if (sent && !/^[a-fA-F0-9]{32}$/.test(code.trim())) {
      setMessage('Masukkan 32 karakter kode dari email Anda.');
      challenge.reset();
      return;
    }
    setMessage('');
    setBusy(true);
    try {
      const res = await challenge.submit(token => verifyEmail(token, sent ? code.trim() : undefined));
      if (!res) return;
      setMessage(res.message);
      if (res.success && sent) {
        toast.success(res.message);
        await refreshUser();
      } else if (res.success) setSent(true);
    } catch {
      setMessage('Verifikasi belum dapat diproses. Silakan coba lagi.');
    } finally { setBusy(false); }
  }}>
    <h2 className="font-gaming font-bold">Verifikasi email</h2>
    <p className="text-sm">Verifikasi email untuk deposit, belanja sebagai member, dan pembuatan kunci API.</p>
    {sent && <label className="block text-sm">Kode dari email
      <input required autoComplete="one-time-code" pattern="[a-fA-F0-9]{32}" value={code}
        onChange={e => setCode(e.target.value)} className="block mt-2 bg-background border border-border rounded-xl p-3 w-full max-w-md"/>
    </label>}
    {challenge.widget}
    <div role="status">{message}</div>
    <button type="submit" disabled={busy || !challenge.ready} className="rounded-xl bg-primary text-primary-foreground font-bold p-3 disabled:opacity-50">
      {busy ? 'Memproses…' : sent ? 'Verifikasi kode' : 'Kirim kode verifikasi'}
    </button>
    {sent && <button type="button" disabled={busy} className="underline ml-3" onClick={() => {
      challenge.reset(); setCode(''); setSent(false); setMessage('Tunggu 60 detik sebelum mengirim ulang.');
    }}>Minta kode baru</button>}
  </form>;
}
