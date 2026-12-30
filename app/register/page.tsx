"use client";

import { useChallenge } from '@/components/Turnstile';
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { User, Mail, Lock, Phone, UserPlus, ArrowRight, RefreshCw } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useAuth } from '@/context/AuthContext';


export default function RegisterPage() {
  const router = useRouter();
  const { register, loading: authLoading } = useAuth();

  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmation, setConfirmation] = useState('');
  const [field, setField] = useState('');
  const challenge = useChallenge('register');
  const [created, setCreated] = useState(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [error, setError] = useState('');
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (created || submitting || authLoading || !challenge.ready) return;
    const invalid = (key: string, message: string) => {
      setField(key);
      setError(message);
      document.getElementById(key)?.focus();
      challenge.reset();
    };
    if (!name.trim() || new TextEncoder().encode(name.trim()).length > 100) return invalid('name', 'Masukkan nama lengkap, maksimal 100 byte.');
    if (!email.trim() || !e.currentTarget.querySelector<HTMLInputElement>('#email')?.validity.valid || email.trim().length > 100) return invalid('email', 'Masukkan alamat email yang valid.');
    if (phone.trim() && !/^\+?[0-9]{8,15}$/.test(phone.trim())) return invalid('phone', 'Masukkan nomor telepon yang valid.');
    if (Array.from(password).length < 8) return invalid('password', 'Kata sandi minimal 8 karakter.');
    if (new TextEncoder().encode(password).length > 72) return invalid('password', 'Kata sandi terlalu panjang. Gunakan maksimal 72 byte.');
    if (password !== confirmation) return invalid('confirmation', 'Konfirmasi kata sandi tidak cocok.');

    setField('');
    setError('');
    setSubmitting(true);
    try {
      const res = await challenge.submit(token => register(name, email, password, phone, token));
      if (!res) return;
      if (res.success) {
        setCreated(true);
        router.push('/login');
      } else {
        setField(res.field ?? '');
        if (res.field) document.getElementById(res.field)?.focus();
        setError(res.message);
      }
    } catch {
      setError('Periksa koneksi dan izin penyimpanan browser Anda.');
    } finally { setSubmitting(false); }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary selection:text-primary-foreground">
      <Navbar />

      <main className="flex-1 pt-28 pb-16 flex items-center justify-center">
        <div className="container mx-auto px-4 max-w-md">
          
          <div className="bg-card/90 border border-border/80 rounded-3xl p-8 shadow-2xl space-y-6 relative overflow-hidden">
            
            <div className="text-center space-y-2">
              <div className="h-12 w-12 rounded-2xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center mx-auto shadow-md">
                <UserPlus className="h-6 w-6" />
              </div>
              <h1 className="font-gaming text-2xl font-extrabold text-foreground">
                Buat Akun Member
              </h1>
              <p className="text-xs text-muted-foreground">
                Daftar sekarang gratis untuk mendapatkan akses harga reseller & member.
              </p>
            </div>

            <form noValidate onSubmit={handleSubmit} className="space-y-4 pt-2">
              {[
                { key: 'name', label: 'Nama Lengkap', type: 'text', hint: 'Nama Anda', icon: User, value: name, update: setName },
                { key: 'email', label: 'Alamat Email', type: 'email', hint: 'nama@email.com', icon: Mail, value: email, update: setEmail },
                { key: 'phone', label: 'Nomor WhatsApp (opsional)', type: 'tel', hint: '08123456789', icon: Phone, value: phone, update: setPhone },
                { key: 'password', label: 'Kata sandi', type: 'password', hint: 'Minimal 8 karakter', icon: Lock, value: password, update: setPassword },
                { key: 'confirmation', label: 'Konfirmasi kata sandi', type: 'password', hint: 'Ulangi kata sandi', icon: Lock, value: confirmation, update: setConfirmation },
              ].map(({ key, label, type, hint, icon: Icon, value, update }) => (
                <div key={key}>
                  <label htmlFor={key} className="block text-xs font-bold mb-1.5">{label}</label>
                  <div className="relative">
                    <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input id={key} type={type} autoComplete={type === 'password' ? 'new-password' : type === 'tel' ? 'tel' : key}
                      placeholder={hint} required={key !== 'phone'} value={value} readOnly={submitting}
                      aria-invalid={field === key} aria-describedby={field === key ? 'field-error' : undefined}
                      onChange={e => { update(e.target.value); if (field === key) { setField(''); setError(''); } }}
                      className="w-full bg-muted/50 border border-border/60 aria-invalid:border-destructive rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
                  </div>
                  {field === key && <p id="field-error" role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
                </div>
              ))}
              {!field && error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm">{error}</p>}
              {challenge.widget}
              <button
                type="submit"
                disabled={created || !challenge.ready || submitting || authLoading}
                className="w-full py-3.5 bg-gradient-to-r from-primary to-cyan-400 hover:shadow-lg hover:shadow-primary/30 text-primary-foreground font-extrabold rounded-xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Memproses...
                  </>
                ) : (
                  <>
                    <span>Daftar Member Sekarang</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-border/50 text-center text-xs text-muted-foreground">
              Sudah memiliki akun?{' '}
              <Link href="/login" className="font-bold text-primary hover:underline">
                Masuk Di Sini
              </Link>
            </div>

          </div>

        </div>
      </main>

      <Footer />
    </div>
  );
}
