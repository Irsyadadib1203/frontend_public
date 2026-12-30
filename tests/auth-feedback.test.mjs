import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchUserProfile, loginUser, registerUser, verifyEmail } from '../lib/api.ts';

const register = () => registerUser('Member', 'member@example.test', 'fixture-pass', '', 'fixture');
const login = () => loginUser('member@example.test', 'fixture-pass', 'fixture');
const send = () => verifyEmail('fixture');
const confirm = () => verifyEmail('fixture', '004281');
const privateText = 'private SQL Error 1062 SMTP password token stack';

test('only a confirmed creation may redirect to login', async t => {
  const responses = [
    Response.json({ success: true }, {status:201}),
    Response.json({ success: false, code:'email_taken',message:privateText }, {status:409}),
    Response.json({ success: true }),
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  assert.deepEqual(await register(), {success:true,message:'Pendaftaran berhasil! Silakan masuk menggunakan akun Anda.'});
  assert.deepEqual(await register(), {success:false,field:'email',message:'Email ini sudah terdaftar. Silakan masuk menggunakan akun Anda.'});
  assert.equal((await register()).success,false);
});

for (const [request, status, expected, code] of [
  [register, 400, /Periksa nama/],
  [register, 400, /alamat email yang valid/, 'invalid_email'],
  [register, 400, /nomor telepon yang valid/, 'invalid_phone'],
  [register, 400, /8 karakter/, 'invalid_password'],
  [login, 401, /Email atau kata sandi salah/],
  [confirm, 401, /Sesi berakhir/],
  [register, 403, /Akses ditolak/],
  [login, 429, /Silakan tunggu/],
  [register, 500, /gangguan/],
  [login, 503, /gangguan/],
  [login, 400, /Verifikasi keamanan gagal/, 'turnstile'],
  [register, 503, /Verifikasi keamanan gagal/, 'turnstile'],
  [send, 503, /belum dapat dikirim/],
  [confirm, 400, /Kode salah/],
  [confirm, 400, /Verifikasi keamanan gagal/, 'turnstile'],
  [confirm, 503, /gangguan/],
]) {
  test(`${request.name} ${status} ${code || ''} uses safe feedback`, async t => {
    t.mock.method(globalThis, 'fetch', async () => Response.json(
      { success: false, message: privateText, errors: [privateText], code },
      { status, headers: { 'Retry-After': '60' } }));
    const result = await request();
    assert.equal(result.success, false);
    assert.match(result.message, expected);
    assert.doesNotMatch(JSON.stringify(result), /private/);
  });
}

test('HTML from Cloudflare and malformed login cannot be accepted', async t => {
  const responses = [
    new Response('<html>private Cloudflare</html>', { status: 403 }),
    new Response('<html>private Cloudflare</html>'),
    Response.json({ success: true, data: {}, message: privateText }),
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  for (const request of [login, register, login]) {
    const result = await request();
    assert.equal(result.success, false);
    assert.match(result.message, /Akses ditolak|tidak dapat dibaca/);
    assert.doesNotMatch(result.message, /private/);
  }
});

test('a stalled login finishes with safe feedback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error(privateText)), { once: true });
  }));
  const pending = login();
  t.mock.timers.tick(15000);
  const result = await pending;
  assert.equal(result.success, false);
  assert.match(result.message, /Koneksi bermasalah/);
  assert.doesNotMatch(result.message, /private/);
});

test('network errors are recoverable with a fresh Turnstile token', async t => {
  const tokens = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    tokens.push(options.headers['X-Turnstile-Token']);
    if (tokens.length === 1) throw new Error(privateText);
    return Response.json({ success: true, message: privateText });
  });
  const failed = await send();
  assert.equal(failed.success, false);
  assert.match(failed.message, /Koneksi bermasalah/);
  assert.doesNotMatch(failed.message, /private/);
  const retry = await verifyEmail('fresh');
  assert.match(retry.message, /10 menit/);
  assert.deepEqual(tokens, ['fixture', 'fresh']);
});

test('profile revalidates verified state without cached responses', async t => {
  const responses = [null, '2026-12-30T00:00:00Z'];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.cache, 'no-store');
    return Response.json({success:true,data:{id:1,email_verified_at:responses.shift()}});
  });
  assert.equal((await fetchUserProfile()).email_verified_at, null);
  assert.equal((await fetchUserProfile()).email_verified_at, '2026-12-30T00:00:00Z');
});

test('only a rejected email code clears the OTP input', async t => {
  const responses = ['turnstile', null, 'turnstile'];
  t.mock.method(globalThis, 'fetch', async () => Response.json({success:false,code:responses.shift()}, {status:400}));
  assert.equal((await confirm()).field, 'turnstile');
  assert.equal((await confirm()).field, 'otp');
  assert.equal((await register()).field, undefined);
});
