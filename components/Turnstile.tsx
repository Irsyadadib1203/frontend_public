'use client';

import { useEffect, useRef, useState } from 'react';

type Action = 'register' | 'login' | 'checkout' | 'deposit' | 'api_key' | 'email_send' | 'email_verify';
interface Widget {
  render(target: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Widget } }

let script: Promise<Widget> | undefined;
function loadWidget() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!script) {
    script = new Promise<Widget>((resolve, reject) => {
      const el = document.createElement('script');
      const fail = () => { el.remove(); script = undefined; reject(new Error('widget')); };
      const timer = window.setTimeout(fail, 15000);
      el.async = true;
      el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      el.onload = () => {
        clearTimeout(timer);
        if (window.turnstile) resolve(window.turnstile);
        else fail();
      };
      el.onerror = () => { clearTimeout(timer); fail(); };
      document.head.appendChild(el);
    });
  }
  return script;
}

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

function Turnstile({ action, onToken }: { action: Action; onToken: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!sitekey) return;
    let active = true;
    let id: string | undefined;
    let timer: number | undefined;
    const fail = (message = 'Verifikasi gagal dimuat. Periksa koneksi Anda.') => {
      if (!active) return;
      clearTimeout(timer);
      onToken('');
      setLoading(false);
      setError(message);
    };
    loadWidget().then(widget => {
      if (!active || !ref.current) return;
      timer = window.setTimeout(() => fail('Waktu verifikasi habis.'), 60000);
      id = widget.render(ref.current, {
        sitekey, action, theme: 'auto', language: 'id',
        size: ref.current.clientWidth < 300 ? 'compact' : 'flexible',
        retry: 'never', 'refresh-expired': 'never',
        callback: (value: string) => { if (active) { clearTimeout(timer); setError(''); onToken(value); } },
        'before-interactive-callback': () => clearTimeout(timer),
        'expired-callback': () => fail('Verifikasi kedaluwarsa. Silakan ulangi.'),
        'timeout-callback': () => fail('Waktu verifikasi habis.'),
        'error-callback': () => fail(),
      });
      setLoading(false);
    }).catch(() => fail());
    return () => {
      active = false;
      clearTimeout(timer);
      if (id !== undefined) window.turnstile?.remove(id);
    };
  }, [action, onToken, retry]);

  if (!sitekey) return <p role="alert" className="text-sm text-amber-500">Verifikasi belum tersedia. Silakan kembali nanti.</p>;
  return <div className="min-w-0 space-y-2 text-sm" aria-label="Verifikasi keamanan">
    {loading && <p role="status">Memuat verifikasi keamanan…</p>}
    <div ref={ref} />
    {error && <p role="alert" className="text-amber-500">{error}{' '}
      <button type="button" className="underline font-bold" onClick={() => {
        setError(''); setLoading(true); setRetry(n => n + 1);
      }}>Coba lagi</button>
    </p>}
  </div>;
}

// Consume synchronously, even before React commits a disabled button.
export function useChallenge(action: Action) {
  const [value, setValue] = useState('');
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  const reset = () => { setValue(''); setAttempt(n => n + 1); };
  const submit = async <T,>(operation: (token: string) => Promise<T>) => {
    if (!value || busy.current) return;
    busy.current = true;
    try { return await operation(value); }
    finally { reset(); busy.current = false; }
  };
  return { ready: Boolean(value), reset, submit,
    widget: <Turnstile key={action + attempt} action={action} onToken={setValue} /> };
}
