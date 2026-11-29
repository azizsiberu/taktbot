import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { TaktLogo } from './TaktLogo';

interface AuthGateProps {
  mode: 'setup' | 'login';
  onSetup: (input: { name: string; username: string; password: string }) => Promise<void>;
  onLogin: (input: { username: string; password: string }) => Promise<void>;
}

export function AuthGate({ mode, onSetup, onLogin }: AuthGateProps) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSetup = mode === 'setup';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (name.trim().length < 2) {
        setError('Nama minimal 2 karakter.');
        return;
      }
      if (username.trim().length < 2) {
        setError('Username minimal 2 karakter.');
        return;
      }
      if (password.length < 6) {
        setError('Password minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi password tidak cocok.');
        return;
      }
    } else if (!password.trim()) {
      setError('Masukkan password.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await onSetup({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          password,
        });
      } else {
        await onLogin({
          username: username.trim().toLowerCase(),
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-[#0A0A0A] px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-[380px] rounded-[16px] border border-[rgba(255,255,255,0.1)] bg-[#121212] p-6 shadow-2xl"
      >
        <div className="mb-5">
          <div className="flex items-center justify-between">
            <TaktLogo size={24} />
            {isSetup && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(66,133,244,0.35)] bg-[rgba(66,133,244,0.1)] px-2.5 py-0.5 font-mono-tabular text-[10.5px] text-[#7CC8FF]">
                <ShieldCheck className="h-3 w-3" strokeWidth={1.6} />
                <span>Setup Awal</span>
              </span>
            )}
          </div>
          <h1 className="mt-4 font-display text-[19px] font-semibold text-[#F4F4F4]">
            {isSetup ? 'Buat Akun Owner' : 'Masuk ke Takt'}
          </h1>
          <p className="mt-1 text-[12.5px] leading-[1.5] text-[#8A8A8A]">
            {isSetup
              ? 'Daftar sekali sebagai pemilik workspace ini. Registrasi otomatis ditutup permanen setelah akun dibuat.'
              : 'Registrasi ditutup. Masuk dengan akun owner workspace kamu.'}
          </p>
        </div>

        <div className="space-y-3">
          {isSetup && (
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                Nama Tampilan
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                placeholder="mis. Aziz Developer"
                className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 text-[13.5px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus={!isSetup}
              autoComplete="username"
              placeholder="aziz"
              className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              placeholder={isSetup ? 'Minimal 6 karakter' : 'Masukkan password'}
              className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
            />
          </div>

          {isSetup && (
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                Konfirmasi Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Ulangi password"
                className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-[8px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-4 w-full rounded-[8px] bg-[#4285F4] py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#5390F5] disabled:opacity-40"
        >
          {submitting
            ? isSetup
              ? 'Membuat akun…'
              : 'Memverifikasi…'
            : isSetup
              ? 'Buat Akun & Kunci Registrasi'
              : 'Masuk'}
        </button>
      </form>
    </div>
  );
}
