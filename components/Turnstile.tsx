'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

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

function Turnstile({ action, onToken, reset }: { action: Action; reset: () => void; onToken: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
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
        'expired-callback': () => fail('Verifikasi keamanan kedaluwarsa. Silakan ulangi.'),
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
  }, [action, onToken]);

  if (!sitekey) return <p role="alert" className="text-sm text-amber-500">Verifikasi belum tersedia. Silakan kembali nanti.</p>;
  return <div className="min-w-0 space-y-2 text-sm" aria-label="Verifikasi keamanan">
    {loading && <p role="status">Memuat verifikasi keamanan…</p>}
    <div ref={ref} hidden={!!error} />
    {error && <p role="alert" className="text-amber-500">{error}{' '}
      <button type="button" className="underline font-bold" onClick={reset}>Coba lagi</button>
    </p>}
  </div>;
}

// Consume synchronously, even before React commits a disabled button.
export function useChallenge(action: Action) {
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = useRef({ attempt: 0, token: '', busy: false });
  const onToken = useCallback((token: string) => {
    const state = current.current;
    if (attempt !== state.attempt || state.busy) return;
    state.token = token;
    setReady(Boolean(token));
  }, [attempt]);
  const reset = () => {
    if (current.current.busy) return;
    current.current.token = '';
    setReady(false);
    setAttempt(++current.current.attempt);
  };
  const submit = async <T,>(operation: (token: string) => Promise<T>) => {
    const state = current.current;
    if (attempt !== state.attempt || !state.token || state.busy) return;
    const token = state.token;
    state.token = '';
    state.busy = true;
    setReady(false);
    try { return await operation(token); }
    finally {
      state.busy = false;
      if (state.attempt === attempt) reset();
    }
  };
  return { ready, reset, submit,
    widget: <Turnstile key={action + attempt} action={action} onToken={onToken} reset={reset} /> };
}
