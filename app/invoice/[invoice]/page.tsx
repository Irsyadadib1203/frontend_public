"use client";

import { supportUrl } from '@/lib/support';
import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  QrCode,
  ShieldCheck,
  ArrowLeft,
  Headphones,
  ExternalLink,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { fetchTransactionByInvoice } from '@/lib/api';
import { Transaction } from '@/types';
import { toast } from 'sonner';

export default function InvoicePage() {
  const params = useParams();
  const router = useRouter();
  const invoiceNumber = params?.invoice as string;

  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedInvoice, setCopiedInvoice] = useState<boolean>(false);
  const [copiedRef, setCopiedRef] = useState<boolean>(false);
  const [copiedSN, setCopiedSN] = useState<boolean>(false);
  const [openInstruction, setOpenInstruction] = useState<number | null>(0);

  const instructions: { title: string; steps: string[] }[] = React.useMemo(() => {
    if (!transaction?.payment_instructions) return [];
    try {
      const rows: unknown = JSON.parse(transaction.payment_instructions);
      return Array.isArray(rows) ? rows.filter(row => row && typeof row.title === 'string'
        && Array.isArray(row.steps) && row.steps.every((step: unknown) => typeof step === 'string')) : [];
    } catch {
      return [];
    }
  }, [transaction?.payment_instructions]);

  const loadInvoice = React.useCallback(async () => {
    if (!invoiceNumber) return;
    try {
      const data = await fetchTransactionByInvoice(invoiceNumber);
      if (data) {
        setTransaction(data);
      }
    } catch (err) {
      console.error('Error loading invoice:', err);
    } finally {
      setLoading(false);
    }
  }, [invoiceNumber]);

  useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  // SSE: Real-time status stream — ganti polling 8s dengan push server langsung
  useEffect(() => {
    if (!invoiceNumber || !transaction?.invoice_number || ["success","failed","refunded"].includes(transaction.status)) return;

    const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
    const sseUrl = `${API_BASE}/transactions/${invoiceNumber}/stream`;

    let es: EventSource | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    const FINAL_STATUSES = ['success', 'failed', 'refunded'];

    const isFinal = (status?: string) => status ? FINAL_STATUSES.includes(status) : false;

    const connectSSE = () => {
      if (typeof window === 'undefined' || !window.EventSource || !/^INV-\d{8}-[A-F0-9]{32}$/.test(invoiceNumber)) {
        // Fallback: browser tidak support SSE, pakai polling biasa
        fallbackInterval = setInterval(loadInvoice, 8000);
        return;
      }

      es = new EventSource(sseUrl);

      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'status_update' && msg.payload?.status) {
            setTransaction(prev => {
              if (!prev) return prev;
              return {
                ...prev,
                status: msg.payload.status,
                completed_at: msg.payload.completed_at ?? prev.completed_at,
                sn: msg.payload.sn ?? prev.sn,
              };
            });
            // Tutup koneksi SSE jika sudah final
            if (isFinal(msg.payload.status)) {
              es?.close();
              void loadInvoice();
            }
          } else if (msg.type === 'timeout') {
            // Keep EventSource open so the browser reconnects after the server closes.
            return;
          }
        } catch {
          // Ignore parse errors (heartbeat comments, dsb)
        }
      };

      es.onerror = () => {
        // EventSource akan otomatis reconnect — tidak perlu fallback
        // Tapi jika status sudah final, tutup untuk hemat resource
        setTransaction(prev => {
          if (prev && isFinal(prev.status)) es?.close();
          return prev;
        });
      };
    };

    connectSSE();

    return () => {
      es?.close();
      if (fallbackInterval) clearInterval(fallbackInterval);
    };
  }, [invoiceNumber, loadInvoice, transaction?.invoice_number, transaction?.status]);

  const copyToClipboard = (text: string, type: 'invoice' | 'ref' | 'sn') => {
    navigator.clipboard.writeText(text);
    if (type === 'invoice') {
      setCopiedInvoice(true);
      setTimeout(() => setCopiedInvoice(false), 2000);
    } else if (type === 'ref') {
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } else {
      setCopiedSN(true);
      setTimeout(() => setCopiedSN(false), 2000);
    }
    toast.success('Disalin ke papan klip!');
  };

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'success':
        return (
          <div className="inline-flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/30 px-4 py-2 rounded-full text-emerald-400 font-extrabold text-xs">
            <CheckCircle2 className="h-4 w-4" /> TRANSAKSI SUKSES
          </div>
        );
      case 'processing':
        return (
          <div className="inline-flex items-center gap-2 bg-sky-500/15 border border-sky-500/30 px-4 py-2 rounded-full text-sky-400 font-extrabold text-xs">
            <RefreshCw className="h-4 w-4 animate-spin" /> SEDANG DIPROSES PROVIDER
          </div>
        );
      case 'failed':
        return (
          <div className="inline-flex items-center gap-2 bg-rose-500/15 border border-rose-500/30 px-4 py-2 rounded-full text-rose-400 font-extrabold text-xs">
            <AlertCircle className="h-4 w-4" /> TRANSAKSI GAGAL
          </div>
        );
      case 'refunded':
        return (
          <div className="inline-flex items-center gap-2 bg-purple-500/15 border border-purple-500/30 px-4 py-2 rounded-full text-purple-400 font-extrabold text-xs">
            <RefreshCw className="h-4 w-4" /> DANA DIKEMBALIKAN (REFUNDED)
          </div>
        );
      default:
        return (
          <div className="inline-flex items-center gap-2 bg-amber-500/15 border border-amber-500/30 px-4 py-2 rounded-full text-amber-400 font-extrabold text-xs animate-pulse">
            <Clock className="h-4 w-4" /> MENUNGGU PEMBAYARAN
          </div>
        );
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center">
        <RefreshCw className="h-10 w-10 text-primary animate-spin mb-4" />
        <p className="font-gaming text-sm text-muted-foreground">Memuat invoice transaksi...</p>
      </div>
    );
  }

  if (!transaction) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
        <Navbar />
        <div className="container mx-auto px-4 py-20 text-center space-y-4">
          <AlertCircle className="h-16 w-16 text-rose-500 mx-auto" />
          <h2 className="font-gaming text-2xl font-bold">Invoice Tidak Ditemukan</h2>
          <p className="text-xs text-muted-foreground">Periksa nomor invoice atau masuk ke akun pemesan. Untuk invoice tamu lama, hubungi bantuan IRX dengan bukti pembayaran.</p>
          <button
            onClick={() => router.push('/')}
            className="px-6 py-2.5 bg-primary text-primary-foreground font-bold rounded-xl text-xs"
          >
            Kembali ke Beranda
          </button>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary selection:text-primary-foreground">
      <Navbar />

      <main className="flex-1 pt-24 pb-16">
        <div className="container mx-auto px-4 max-w-3xl">
          
          {/* Navigation back */}
          <div className="flex items-center justify-between mb-6">
            <button
              onClick={() => router.push('/')}
              className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" /> Kembali ke Katalog Game
            </button>

            <button
              onClick={loadInvoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-xl border border-border/50 transition-all"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
            </button>
          </div>

          {/* Invoice Card */}
          <div className="bg-card/90 border border-border/80 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
            
            {/* Header */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 pb-6 border-b border-border/60 text-center md:text-left">
              <div>
                <span className="text-xs text-muted-foreground block font-mono">NOMOR INVOICE</span>
                <div className="flex items-center justify-center md:justify-start gap-2 mt-1">
                  <h1 className="font-mono text-xl md:text-2xl font-extrabold text-foreground tracking-wider">
                    {transaction.invoice_number}
                  </h1>
                  <button
                    onClick={() => copyToClipboard(transaction.invoice_number, 'invoice')}
                    className="p-1.5 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground transition-colors"
                    title="Salin Invoice"
                  >
                    {copiedInvoice ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>{renderStatusBadge(transaction.status)}</div>
            </div>

            {/* Payment Instruction (If Pending) */}
            {transaction.status === 'pending' && transaction.payment_review && (
              <p role="status" className="rounded-xl bg-amber-500/10 p-4 text-sm text-amber-400">
                Konfirmasi gateway belum diterima. Simpan nomor invoice dan hubungi dukungan sebelum membuat pesanan lain.
              </p>
            )}
            {transaction.status === 'pending' && !transaction.payment_review && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <QrCode className="h-4 w-4" /> Instruksi Pembayaran ({transaction.payment_method})
                  </span>
                  <span className="text-[11px] text-amber-400 font-mono">Bayar Sebelum 24 Jam</span>
                </div>

                <div className="pt-2 border-t border-amber-500/20 flex flex-col md:flex-row items-center justify-between gap-4">
                  <div>
                    <span className="text-xs text-muted-foreground block">Jumlah Yang Harus Dibayar</span>
                    <span className="font-mono text-2xl font-extrabold text-amber-400">
                      {formatRupiah(transaction.total_amount)}
                    </span>
                  </div>

                  {transaction.payment_reference && (
                    <div className="bg-background/80 px-4 py-2.5 rounded-xl border border-border/60 text-center">
                      <span className="text-[10px] text-muted-foreground block font-mono">KODE / NOMOR VA</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-foreground">
                          {transaction.payment_reference}
                        </span>
                        <button
                          onClick={() => copyToClipboard(transaction.payment_reference || '', 'ref')}
                          className="p-1 rounded bg-muted text-muted-foreground"
                        >
                          {copiedRef ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* QRIS Display */}
                {transaction.qr_url && (
                  <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-border shadow-sm text-center">
                    <p className="text-xs text-gray-800 font-bold mb-2">Scan QRIS Untuk Membayar</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={transaction.qr_url}
                      alt="QRIS Code"
                      className="w-48 h-48 md:w-56 md:h-56 object-contain rounded-lg border border-gray-200"
                    />
                    <p className="text-[10px] text-gray-500 mt-2">Dukungan: GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, BRI, BNI & Seluruh Bank QRIS</p>
                  </div>
                )}

                {/* Checkout Link Button */}
                {transaction.checkout_url && /^https?:\/\//i.test(transaction.checkout_url) && (
                  <div className="pt-1">
                    <a
                      href={transaction.checkout_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold py-2.5 px-4 rounded-xl text-xs shadow-md transition-all"
                    >
                      Buka Halaman Pembayaran Tripay <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}

                {/* Step-by-Step Payment Instructions */}
                {instructions.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-amber-500/20">
                    <span className="text-[11px] font-semibold text-muted-foreground block">Panduan Pembayaran:</span>
                    {instructions.map((instr, idx) => (
                      <div key={idx} className="bg-background/60 rounded-xl border border-border/50 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setOpenInstruction(openInstruction === idx ? null : idx)}
                          className="w-full px-3 py-2 text-left flex items-center justify-between text-xs font-semibold text-foreground hover:bg-muted/40 transition-colors"
                        >
                          <span>{instr.title}</span>
                          {openInstruction === idx ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                        {openInstruction === idx && (
                          <div className="px-3 pb-3 pt-1 text-[11px] text-muted-foreground space-y-1.5 bg-muted/10 border-t border-border/30">
                            {instr.steps.map((step, sIdx) => (
                              <div key={sIdx} className="flex items-start gap-1.5"><span className="font-bold text-foreground">{sIdx + 1}.</span><span>{step.replace(/<[^>]*>/g, "")}</span></div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Lakukan pembayaran persis sesuai nominal di atas. Setelah transfer berhasil, sistem akan mendeteksi otomatis dan memproses item top up Anda dalam 1 detik.
                </p>
              </div>
            )}

            {/* Serial Number / Bukti Pengisian (If Available or Success) */}
            {(transaction.sn || (transaction.status === 'success' && transaction.payment_reference)) && (
              <div className="bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-teal-500/15 border border-emerald-500/30 rounded-2xl p-5 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-emerald-400 font-extrabold flex items-center gap-1.5 uppercase tracking-wide">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Serial Number (SN) / Bukti Pengisian:
                  </span>
                  <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/30">
                    TERVERIFIKASI
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 bg-background/90 px-4 py-3 rounded-xl border border-border/60">
                  <span className="font-mono text-sm md:text-base font-extrabold text-foreground select-all break-all">
                    {transaction.sn || transaction.payment_reference}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(transaction.sn || transaction.payment_reference || '', 'sn')}
                    className="p-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 hover:text-emerald-300 font-bold text-xs inline-flex items-center gap-1 shrink-0 transition-colors"
                    title="Salin Serial Number"
                  >
                    {copiedSN ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin SN</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Item Details */}
            <div className="space-y-3">
              <h3 className="font-gaming text-xs font-bold text-foreground uppercase tracking-wider text-muted-foreground">
                Rincian Item Top Up
              </h3>

              <div className="bg-muted/20 border border-border/40 rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Kategori Game</span>
                  <span className="font-bold text-foreground">{transaction.game?.name || 'Game Top Up'}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-muted-foreground">User ID</span>
                  <span className="font-mono font-bold text-foreground">
                    {transaction.customer_id} {transaction.server_id ? `(${transaction.server_id})` : ''}
                  </span>
                </div>

                {transaction.nickname && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Nickname</span>
                    <span className="font-bold text-emerald-400">{transaction.nickname}</span>
                  </div>
                )}

                <div className="flex justify-between pt-2 border-t border-border/30">
                  <span className="text-muted-foreground">Item Produk</span>
                  <span className="font-bold text-foreground">{transaction.nominal?.name || 'Item Nominal'}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-muted-foreground">Metode Pembayaran</span>
                  <span className="font-bold text-primary">{transaction.payment_method}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-muted-foreground">Waktu Pemesanan</span>
                  <span className="font-mono text-muted-foreground">
                    {new Date(transaction.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="space-y-2 text-xs pt-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Harga Produk</span>
                <span className="font-mono text-foreground">{formatRupiah(transaction.selling_price)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Biaya Penanganan / Admin</span>
                <span className="font-mono text-foreground">{formatRupiah(transaction.admin_fee)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-border/60 text-sm font-extrabold">
                <span className="text-foreground">Total Pembayaran</span>
                <span className="font-mono text-primary">{formatRupiah(transaction.total_amount)}</span>
              </div>
            </div>

            {/* Help / CS Footer */}
            <div className="pt-4 border-t border-border/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Butuh bantuan transaksi ini?
              </span>
              {supportUrl && <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-bold bg-emerald-500/10 px-3.5 py-2 rounded-xl border border-emerald-500/30 transition-all"
              >
                <Headphones className="h-3.5 w-3.5" /> Chat CS WhatsApp
              </a>}
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
