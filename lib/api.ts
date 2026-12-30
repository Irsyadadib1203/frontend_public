import type {
  Game,
  Nominal,
  Transaction,
  PaymentMethod,
  User,
  Deposit,
  BalanceMutation,
  StandardResponse,
  CheckNicknameResponse,
  CreateOrderPayload
} from '@/types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

// Safe Token Storage Helper
export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('topup_token');
}

export function setToken(token: string) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('topup_token', token);
  }
}

export function removeToken() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('topup_token');
  }
}

// Input Sanitization for Security (XSS Prevention & clean inputs)
export function sanitizeInput(input: string): string {
  if (!input) return '';
  return input
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .trim();
}

const authSuccess = new Map([
  ['/auth/register', 'Pendaftaran berhasil! Silakan masuk menggunakan akun Anda.'],
  ['/auth/login', 'Berhasil masuk. Selamat datang kembali.'],
  ['/member/email/send', 'Periksa kotak masuk dan folder spam. Kode berlaku selama 10 menit.'],
  ['/member/email/verify', 'Email berhasil diverifikasi.'],
]);

// Never render upstream text, including proxy pages and database or SMTP details.
async function authResponse<T>(endpoint: string, res: Response): Promise<StandardResponse<T>> {
  const body = await res.json().catch(() => null);
  const fail = (message: string) => ({ success: false, message });
  const login = endpoint === '/auth/login';
  const send = endpoint === '/member/email/send';
  const invalid = 'Respons layanan tidak dapat dibaca. Silakan muat ulang halaman dan coba lagi.';

  if (res.status === 429 || body?.code === 'rate_limited') {
    return fail('Terlalu banyak percobaan. Silakan tunggu dan coba kembali.');
  }
  if (res.status === 401) return fail(login ? 'Email atau kata sandi salah.' : 'Sesi berakhir. Silakan masuk kembali.');
  if (body?.code === 'turnstile') {
    const error = fail('Verifikasi keamanan gagal. Silakan coba kembali.');
    return send || endpoint === '/member/email/verify' ? { ...error, field: 'turnstile' } : error;
  }
  if (res.status === 403) return fail('Akses ditolak. Muat ulang halaman dan ulangi verifikasi keamanan.');
  if (res.status >= 500) return fail(send ? 'Kode verifikasi belum dapat dikirim. Silakan coba lagi nanti.'
    : 'Terjadi gangguan sistem. Silakan coba kembali.');
  if (endpoint === '/auth/register') {
    if (res.status === 409 && body?.code === 'email_taken') {
      return { ...fail('Email ini sudah terdaftar. Silakan masuk menggunakan akun Anda.'), field: 'email' };
    }
    if (res.status === 400) {
      switch (body?.code) {
        case 'invalid_email': return { ...fail('Masukkan alamat email yang valid.'), field: 'email' };
        case 'invalid_name': return { ...fail('Masukkan nama lengkap, maksimal 100 byte.'), field: 'name' };
        case 'invalid_phone': return { ...fail('Masukkan nomor telepon yang valid.'), field: 'phone' };
        case 'invalid_password': return { ...fail('Gunakan minimal 8 karakter dan maksimal 72 byte.'), field: 'password' };
      }
    }
    if (res.ok && res.status !== 201) return fail(invalid);
  }
  if (!body || typeof body.success !== 'boolean') return fail(invalid);
  if (!res.ok || !body.success) {
    if (endpoint === '/member/email/verify') {
      return res.status === 400
        ? { ...fail('Kode salah atau kedaluwarsa. Periksa kode dari email atau minta kode baru.'), field: 'otp' }
        : fail(invalid);
    }
    if (send) return fail('Permintaan kode gagal. Silakan coba lagi.');
    return fail(login ? 'Periksa format email dan kata sandi Anda.'
      : 'Periksa nama, alamat email, nomor telepon, dan kata sandi Anda.');
  }
  const message = authSuccess.get(endpoint)!;
  if (!login) return { success: true, message };
  const data = body.data;
  if (typeof data?.token !== 'string' || !data.token.trim() || !Number.isInteger(data.user?.id) || data.user.id < 1) {
    return fail(invalid);
  }
  return { success: true, message, data };
}

// Custom Fetch Wrapper
async function fetchAPI<T>(endpoint: string, options: RequestInit = {}): Promise<StandardResponse<T>> {
  const auth = authSuccess.has(endpoint);
  const controller = !options.signal && (auth || endpoint === '/auth/me') ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 15000) : undefined;
  try {
    const token = getToken();
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...options.headers,
    };
    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      signal: controller?.signal ?? options.signal,
      headers,
    });

    if (res.status === 401) {
      // Clear token if unauthorized on auth-required endpoints
      if (token === getToken() && (endpoint.includes('/member') || endpoint.includes('/auth/me'))) {
        removeToken();
      }
    }

    if (auth) return await authResponse<T>(endpoint, res);
    const json = await res.json();
    if (!res.ok) {
      return {
        success: false,
        message: res.status === 429 && res.headers.get('Retry-After') && !json.message?.includes('detik')
          ? (json.message || 'Terlalu banyak permintaan.') + ' Coba lagi dalam ' + res.headers.get('Retry-After') + ' detik.' : json.message || `Error ${res.status}: Failed request`,
        errors: json.errors || json,
      };
    }

    return json;
  } catch {
    return {
      success: false,
      message: auth ? 'Koneksi bermasalah. Periksa koneksi internet Anda.'
        : 'Koneksi terputus. Periksa riwayat dan coba lagi dengan data yang sama.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/* ============================================================================
   PUBLIC ENDPOINTS
   ============================================================================ */

export async function fetchPublicGames(withPrices = false): Promise<Game[]> {
  const res = await fetchAPI<Game[]>(withPrices ? '/games?include=nominals' : '/games');
  if (!res.success || !Array.isArray(res.data)) throw new Error(res.message || "Gagal memuat data");
  return res.data;
}

export async function fetchGameBySlug(slug: string): Promise<Game | null> {
  const sanitizedSlug = encodeURIComponent(slug.trim());
  const res = await fetchAPI<Game>(`/games/${sanitizedSlug}`);
  return res.success && res.data && Number.isInteger(res.data.id) ? res.data : null;
}

export async function fetchNominalsByGame(gameId: number): Promise<Nominal[]> {
  const res = await fetchAPI<Nominal[]>(`/games/id/${gameId}/nominals`);
  if (!res.success || !Array.isArray(res.data)) throw new Error(res.message || "Gagal memuat data");
  return res.data;
}

export async function checkNickname(
  gameCode: string,
  userId: string,
  serverId?: string
): Promise<{ success: boolean; nickname?: string; message?: string }> {
  const payload = {
    game_code: sanitizeInput(gameCode),
    user_id: sanitizeInput(userId),
    server_id: serverId ? sanitizeInput(serverId) : '',
  };

  const res = await fetchAPI<CheckNicknameResponse | { nickname?: string; data?: string }>('/games/check-nickname', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (res.success && res.data) {
    const nick = res.data.nickname || ('data' in res.data && res.data.data) || '';
    return { success: true, nickname: nick };
  }

  return {
    success: false,
    message: res.message || 'ID Game atau Server ID tidak ditemukan.',
  };
}

export async function fetchPaymentMethods(): Promise<PaymentMethod[]> {
  const res = await fetchAPI<PaymentMethod[]>('/payment-methods');
  if (!res.success || !Array.isArray(res.data)) throw new Error(res.message || "Gagal memuat data");
  return res.data;
}

type RecentTransaction = Pick<Transaction, "status" | "customer_id" | "created_at"> & { game_name: string; nominal_name: string };
export async function fetchRecentTransactions(): Promise<RecentTransaction[]> {
  const res = await fetchAPI<RecentTransaction[]>('/transactions/recent?limit=5');
  if (!res.success || !Array.isArray(res.data)) throw new Error(res.message || 'Gagal memuat transaksi terbaru');
  return res.data.filter(item => item?.status === 'success' && typeof item.game_name === 'string' && typeof item.nominal_name === 'string');
}

export async function fetchTransactionByInvoice(invoice: string): Promise<Transaction | null> {
  const sanitizedInvoice = encodeURIComponent(invoice.trim());
  const res = await fetchAPI<Transaction>(`/transactions/${sanitizedInvoice}`);
  return res.success && res.data ? res.data : null;
}

// Persist only a random attempt ID and a hash. Never store the target or contact details.
export async function createTransactionOrder(payload: CreateOrderPayload, owner: number | null, challenge: string): Promise<StandardResponse<Transaction>> {
  const safePayload = {
    ...payload,
    customer_id: sanitizeInput(payload.customer_id),
    server_id: payload.server_id ? sanitizeInput(payload.server_id) : '',
    customer_phone: payload.customer_phone ? sanitizeInput(payload.customer_phone) : '',
    customer_email: payload.customer_email ? sanitizeInput(payload.customer_email) : '',
    nickname: payload.nickname ? sanitizeInput(payload.nickname) : '',
  };

  return submitInvoice<Transaction>('/transactions', 'checkout', owner, safePayload, challenge);
}

async function submitInvoice<T extends {invoice_number: string}>(endpoint: string, operation: string, owner: number | null, safePayload: object, challenge: string): Promise<StandardResponse<T>> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([owner, safePayload])));
  const slot = 'irx:' + operation + ':' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  const getKey = () => {
    const existing = localStorage.getItem(slot);
    if (existing) return existing;
    const key = crypto.randomUUID();
    localStorage.setItem(slot, key);
    return key;
  };
  const requestKey = navigator.locks ? await navigator.locks.request(slot, getKey) : getKey();
  const result = await fetchAPI<T>(endpoint, {
    method: 'POST',
    headers: { 'Idempotency-Key': requestKey, 'X-Turnstile-Token': challenge },
    body: JSON.stringify(safePayload),
    signal: AbortSignal.timeout(30000),
  });
  if (result.success && result.data?.invoice_number && localStorage.getItem(slot) === requestKey) {
    localStorage.removeItem(slot);
  }
  return result;
}

/* ============================================================================
   AUTH ENDPOINTS
   ============================================================================ */

export async function registerUser(name: string, email: string, password: string, phoneNumber: string, challenge: string): Promise<StandardResponse> {
  return fetchAPI('/auth/register', {
    headers: { 'X-Turnstile-Token': challenge },
    method: 'POST',
    body: JSON.stringify({
      name: sanitizeInput(name),
      email: email.trim(),
      password,
      phone_number: phoneNumber ? sanitizeInput(phoneNumber) : '',
    }),
  });
}

export async function loginUser(email: string, password: string, challenge: string): Promise<StandardResponse<{ user: User; token: string }>> {
  return fetchAPI<{ user: User; token: string }>('/auth/login', {
    headers: { 'X-Turnstile-Token': challenge },
    method: 'POST',
    body: JSON.stringify({
      email: email.trim(),
      password,
    }),
  });
}

export async function fetchUserProfile(): Promise<User | null> {
  const res = await fetchAPI<User>('/auth/me', { cache: 'no-store' });
  return res.success && res.data ? res.data : null;
}

export async function generateAPIKey(webhookUrl: string, challenge: string): Promise<StandardResponse<{key:string;secret:string}>> {
  return fetchAPI<{key:string;secret:string}>('/auth/api-key', {
    headers: { 'X-Turnstile-Token': challenge },
    method: 'POST',
    body: JSON.stringify({ webhook_url: webhookUrl ? sanitizeInput(webhookUrl) : '' }),
  });
}

/* ============================================================================
   MEMBER AUTHENTICATED ENDPOINTS
   ============================================================================ */

export async function fetchUserTransactions(page = 1, limit = 20): Promise<{ items: Transaction[]; total: number }> {
  const res = await fetchAPI<Transaction[]>(`/member/transactions?page=${page}&limit=${limit}`);
  if (res.success && Array.isArray(res.data)) {
    const total = res.meta?.total || res.data.length;
    return { items: res.data, total };
  }
  throw new Error(res.message || "Riwayat tidak dapat dimuat");
}

export async function createMemberDeposit(owner: number, amount: number, paymentMethod: string, challenge: string) {
  return submitInvoice<Deposit>('/member/deposits', 'deposit', owner,
    { amount, currency: 'IDR', payment_method: paymentMethod }, challenge);
}

export async function verifyEmail(challenge: string, code?: string) {
  return fetchAPI(code === undefined ? '/member/email/send' : '/member/email/verify', {
    method: 'POST',
    headers: { 'X-Turnstile-Token': challenge },
    body: JSON.stringify({code}),
  });
}

export async function fetchUserDeposits(page = 1, limit = 20): Promise<{ items: Deposit[]; total: number }> {
  const res = await fetchAPI<Deposit[]>(`/member/deposits?page=${page}&limit=${limit}`);
  if (res.success && Array.isArray(res.data)) {
    const total = res.meta?.total || res.data.length;
    return { items: res.data, total };
  }
  throw new Error(res.message || "Riwayat tidak dapat dimuat");
}

export async function fetchUserMutations(page = 1, limit = 20): Promise<{ items: BalanceMutation[]; total: number }> {
  const res = await fetchAPI<BalanceMutation[]>(`/member/mutations?page=${page}&limit=${limit}`);
  if (res.success && Array.isArray(res.data)) {
    const total = res.meta?.total || res.data.length;
    return { items: res.data, total };
  }
  throw new Error(res.message || "Riwayat tidak dapat dimuat");
}
