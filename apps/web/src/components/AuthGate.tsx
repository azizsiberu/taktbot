import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Laptop,
  PlugZap,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { AgyConnectionStatus, UpdateAgyConnectionInput } from '@takt/shared';
import { api } from '../lib/api';
import { BotAvatar } from './BotAvatar';
import { TaktLogo } from './TaktLogo';

interface AuthGateProps {
  mode: 'setup' | 'login';
  onSetup: (input: {
    name: string;
    username: string;
    password: string;
    connection?: UpdateAgyConnectionInput;
    composioApiKey?: string;
  }) => Promise<void>;
  onLogin: (input: { username: string; password: string }) => Promise<void>;
}

type EnvChoice = 'pc-windows' | 'pc-unix' | 'vps-linux' | 'docker' | 'remote-ssh';

const STEP_LABELS = ['Akun Owner', 'Pilih Mesin', 'Setup agy CLI', 'Selesai'] as const;

function CopyCommandBox({
  stepNumber,
  title,
  command,
  hint,
}: {
  stepNumber: number;
  title: string;
  command: string;
  hint?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(command).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="rounded-[10px] border border-[rgba(255,255,255,0.08)] bg-[#0A0A0A] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#E6E6E6]">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1F1F1F] font-mono-tabular text-[10.5px] text-[#7CC8FF]">
            {stepNumber}
          </span>
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#BDBDBD] transition-colors hover:border-[rgba(255,255,255,0.22)] hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[#8BE0A4]" strokeWidth={1.8} />
              <span className="text-[#8BE0A4]">Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" strokeWidth={1.6} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="mt-2 overflow-x-auto rounded-[6px] bg-[#141414] px-2.5 py-2 font-mono-tabular text-[11.5px] text-[#D8E8FF] select-all">
        <code>{command}</code>
      </pre>
      {hint && <p className="mt-1.5 text-[11px] leading-[1.45] text-[#7A7A7A]">{hint}</p>}
    </div>
  );
}

export function AuthGate({ mode, onSetup, onLogin }: AuthGateProps) {
  // Account state
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Onboarding wizard state
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [envChoice, setEnvChoice] = useState<EnvChoice>(() => {
    if (typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent)) {
      return 'pc-windows';
    }
    return 'pc-unix';
  });
  const [localAgyBin, setLocalAgyBin] = useState('agy');
  const [sshHost, setSshHost] = useState('');
  const [sshPort, setSshPort] = useState('22');
  const [sshUser, setSshUser] = useState('');
  const [sshKey, setSshKey] = useState('');
  const [remoteAgyBin, setRemoteAgyBin] = useState('agy');
  const [remoteBotsDir, setRemoteBotsDir] = useState('~/takt-bots');
  const [composioApiKey, setComposioApiKey] = useState('');

  // Probe & submit state
  const [testing, setTesting] = useState(false);
  const [probeStatus, setProbeStatus] = useState<AgyConnectionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSetup = mode === 'setup';
  const isSsh = envChoice === 'remote-ssh';

  const buildConnectionPayload = (forceAutoFallback = false): UpdateAgyConnectionInput => {
    if (isSsh) {
      return {
        transport: 'ssh',
        requestedMode: forceAutoFallback ? 'auto' : 'cli',
        ssh: {
          host: sshHost.trim(),
          port: Number(sshPort) || 22,
          username: sshUser.trim(),
          identityFile: sshKey.trim(),
          remoteAgyBin: remoteAgyBin.trim() || 'agy',
          remoteBotsDir: remoteBotsDir.trim() || '~/takt-bots',
        },
      };
    }

    return {
      transport: 'local',
      requestedMode: probeStatus?.available && !forceAutoFallback ? 'cli' : 'auto',
      localAgyBin: localAgyBin.trim() || 'agy',
    };
  };

  const handleTestConnection = async () => {
    setError(null);
    if (isSsh && !sshHost.trim()) {
      setError('Isi Host / IP / SSH Alias terlebih dahulu sebelum mengetes koneksi.');
      return;
    }

    setTesting(true);
    try {
      const payload = buildConnectionPayload(false);
      // Always test with 'cli' so we know whether real agy binary is reachable
      const res = await api.testConnection({ ...payload, requestedMode: 'cli' });
      setProbeStatus(res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengecek koneksi agy CLI');
    } finally {
      setTesting(false);
    }
  };

  const validateStep1 = (): boolean => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Nama tampilan minimal 2 karakter.');
      return false;
    }
    if (username.trim().length < 2) {
      setError('Username minimal 2 karakter.');
      return false;
    }
    if (password.length < 6) {
      setError('Password minimal 6 karakter.');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return false;
    }
    return true;
  };

  const goNextFromStep1 = () => {
    if (!validateStep1()) return;
    setStep(2);
  };

  const goNextFromStep2 = () => {
    setError(null);
    setProbeStatus(null);
    setStep(3);
  };

  const goNextFromStep3 = () => {
    setError(null);
    if (isSsh && !sshHost.trim()) {
      setError('Isi Host / IP server SSH dulu, atau kembali untuk pilih PC/VPS lokal.');
      return;
    }
    setStep(4);
  };

  const finishSetup = async () => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSetup({
        name: name.trim(),
        username: username.trim().toLowerCase(),
        password,
        connection: buildConnectionPayload(!probeStatus?.available),
        ...(composioApiKey.trim() ? { composioApiKey: composioApiKey.trim() } : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan setup awal');
    } finally {
      setSubmitting(false);
    }
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password.trim()) {
      setError('Masukkan password.');
      return;
    }
    setSubmitting(true);
    try {
      await onLogin({
        username: username.trim().toLowerCase(),
        password,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal');
    } finally {
      setSubmitting(false);
    }
  };

  // Locked Sign-In Screen (after Owner already exists)
  if (!isSetup) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0A0A0A] px-4">
        <form
          onSubmit={(e) => void submitLogin(e)}
          className="w-full max-w-[380px] rounded-[16px] border border-[rgba(255,255,255,0.1)] bg-[#121212] p-6 shadow-2xl"
        >
          <div className="mb-5">
            <TaktLogo size={24} />
            <h1 className="mt-4 font-display text-[19px] font-semibold text-[#F4F4F4]">
              Masuk ke Takt
            </h1>
            <p className="mt-1 text-[12.5px] leading-[1.5] text-[#8A8A8A]">
              Registrasi ditutup (Single-Owner). Masuk dengan akun owner workspace kamu.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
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
                autoComplete="current-password"
                placeholder="Masukkan password"
                className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
              />
            </div>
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
            {submitting ? 'Memverifikasi…' : 'Masuk'}
          </button>
        </form>
      </div>
    );
  }

  const envLabel =
    envChoice === 'pc-windows'
      ? 'PC Ini (Windows)'
      : envChoice === 'pc-unix'
        ? 'PC Ini (macOS / Linux)'
        : envChoice === 'vps-linux'
          ? 'VPS / Server Linux (Host yang Sama)'
          : envChoice === 'docker'
            ? 'Docker Compose (All-in-One)'
            : `Server Remote SSH (${sshUser ? `${sshUser}@` : ''}${sshHost || 'belum diisi'})`;

  // Interactive 4-Step First-Run Onboarding Wizard
  return (
    <div className="flex h-full w-full items-center justify-center overflow-y-auto bg-[#0A0A0A] px-4 py-6">
      <div className="w-full max-w-[560px] overflow-hidden rounded-[18px] border border-[rgba(255,255,255,0.11)] bg-[#121212] shadow-2xl">
        {/* Top Bar + Stepper */}
        <div className="border-b border-[rgba(255,255,255,0.07)] px-6 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <TaktLogo size={24} />
            <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(66,133,244,0.35)] bg-[rgba(66,133,244,0.1)] px-2.5 py-0.5 font-mono-tabular text-[10.5px] text-[#7CC8FF]">
              <ShieldCheck className="h-3 w-3" strokeWidth={1.6} />
              <span>Onboarding · Langkah {step}/4</span>
            </span>
          </div>

          {/* Stepper Pills */}
          <div className="mt-4 grid grid-cols-4 gap-2">
            {STEP_LABELS.map((label, idx) => {
              const num = (idx + 1) as 1 | 2 | 3 | 4;
              const isDone = step > num;
              const isActive = step === num;
              return (
                <div key={label} className="min-w-0">
                  <div
                    className={`h-1.5 w-full rounded-full transition-colors ${
                      isDone
                        ? 'bg-[#34A853]'
                        : isActive
                          ? 'bg-[#4285F4]'
                          : 'bg-[rgba(255,255,255,0.08)]'
                    }`}
                  />
                  <div
                    className={`mt-1.5 truncate font-mono-tabular text-[10.5px] ${
                      isActive
                        ? 'font-medium text-[#F4F4F4]'
                        : isDone
                          ? 'text-[#8BE0A4]'
                          : 'text-[#666666]'
                    }`}
                  >
                    {num}. {label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="p-6">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
              >
                <h1 className="font-display text-[19px] font-semibold text-[#F4F4F4]">
                  Buat Akun Owner
                </h1>
                <p className="mt-1 text-[12.5px] leading-[1.55] text-[#8A8A8A]">
                  Takt bersifat <strong className="text-[#D4D4D4]">Single-Owner</strong>. Daftar
                  sekali sebagai pemilik workspace ini — setelah selesai, halaman registrasi
                  otomatis terkunci permanen.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    goNextFromStep1();
                  }}
                  className="mt-4 space-y-3"
                >
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                      Nama Tampilan
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoFocus
                      placeholder="mis. Aziz"
                      className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 text-[13.5px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                      Username
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      placeholder="aziz"
                      className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
                        Password
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Min. 6 karakter"
                        className="w-full rounded-[8px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                      />
                    </div>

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
                  </div>

                  {error && (
                    <div className="rounded-[8px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
                      {error}
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#4285F4] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#5390F5]"
                    >
                      <span>Lanjut</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.7} />
                    </button>
                  </div>
                </form>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
              >
                <h1 className="font-display text-[19px] font-semibold text-[#F4F4F4]">
                  Di Mana Takt &amp; `agy` CLI Dijalankan?
                </h1>
                <p className="mt-1 text-[12.5px] leading-[1.55] text-[#8A8A8A]">
                  Pilih perangkatmu supaya kami tampilkan panduan install &amp; login yang paling pas.
                  Cara paling bersih adalah menjalankan Takt di <strong className="text-[#D4D4D4]">mesin yang sama</strong> dengan `agy` CLI.
                </p>

                <div className="mt-4 space-y-2.5">
                  {(
                    [
                      {
                        id: 'pc-windows',
                        icon: Laptop,
                        badge: 'Rekomendasi PC',
                        title: 'PC Ini — Windows',
                        desc: 'Install agy CLI lewat PowerShell & login akun Google langsung di komputer Windows ini.',
                      },
                      {
                        id: 'pc-unix',
                        icon: Laptop,
                        title: 'PC Ini — macOS / Linux',
                        desc: 'Install agy CLI lewat curl di terminal macOS atau Linux lokal ini.',
                      },
                      {
                        id: 'vps-linux',
                        icon: Server,
                        badge: 'Rekomendasi Server',
                        title: 'VPS / Server Linux (Host yang Sama)',
                        desc: 'Takt berjalan langsung di VPS Linux yang sama dengan agy CLI (login headless via URL + kode).',
                      },
                      {
                        id: 'docker',
                        icon: Server,
                        badge: 'All-in-One',
                        title: 'Docker Compose (Takt + agy CLI)',
                        desc: 'agy CLI sudah terpasang otomatis di dalam container — cukup login sekali lewat docker compose exec.',
                      },
                      {
                        id: 'remote-ssh',
                        icon: PlugZap,
                        title: 'Server Remote via SSH (Opsional)',
                        desc: 'Takt berjalan di PC ini, namun mengeksekusi binary agy di server Linux lain lewat SSH.',
                      },
                    ] as Array<{
                      id: EnvChoice;
                      icon: typeof Laptop;
                      badge?: string;
                      title: string;
                      desc: string;
                    }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = envChoice === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEnvChoice(opt.id)}
                        className={`flex w-full items-start gap-3 rounded-[11px] border p-3.5 text-left transition-all ${
                          active
                            ? 'border-[rgba(66,133,244,0.65)] bg-[rgba(66,133,244,0.1)]'
                            : 'border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] hover:border-[rgba(255,255,255,0.18)]'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
                            active
                              ? 'bg-[#4285F4]/20 text-[#7CC8FF]'
                              : 'bg-[#1D1D1D] text-[#8E8E8E]'
                          }`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.6} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-semibold text-[#F4F4F4]">
                              {opt.title}
                            </span>
                            {opt.badge && (
                              <span className="rounded-full bg-[rgba(52,168,83,0.14)] px-2 py-0.5 font-mono-tabular text-[10px] text-[#8BE0A4]">
                                {opt.badge}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[12px] leading-[1.45] text-[#8A8A8A]">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12.5px] text-[#9A9A9A] transition-colors hover:bg-[#1C1C1C] hover:text-[#F4F4F4]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="button"
                    onClick={goNextFromStep2}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#4285F4] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#5390F5]"
                  >
                    <span>Lanjut ke Tutorial</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.7} />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h1 className="font-display text-[19px] font-semibold text-[#F4F4F4]">
                    {isSsh ? 'Hubungkan Server Remote (SSH)' : 'Tutorial Install & Login agy CLI'}
                  </h1>
                  <span className="shrink-0 rounded-full bg-[#1C1C1C] px-2.5 py-0.5 font-mono-tabular text-[10.5px] text-[#A8A8A8]">
                    {envChoice === 'pc-windows'
                      ? 'Windows'
                      : envChoice === 'pc-unix'
                        ? 'macOS / Linux'
                        : envChoice === 'vps-linux'
                          ? 'Linux VPS'
                          : envChoice === 'docker'
                            ? 'Docker'
                            : 'SSH'}
                  </span>
                </div>

                {!isSsh ? (
                  <div className="mt-3 space-y-2.5">
                    {envChoice === 'docker' ? (
                      <>
                        <CopyCommandBox
                          stepNumber={1}
                          title="Build & jalankan container (sudah termasuk agy CLI)"
                          command="docker compose up -d --build"
                          hint="Dockerfile otomatis menginstall agy CLI di /home/takt/.local/bin/agy dan menyimpan sesi login di volume takt_gemini."
                        />
                        <CopyCommandBox
                          stepNumber={2}
                          title="Login akun Google di dalam container"
                          command="docker compose exec -it takt agy"
                          hint="Buka URL + masukkan one-time code yang muncul di terminal lewat browser HP/laptop, lalu ketik /exit."
                        />
                        <CopyCommandBox
                          stepNumber={3}
                          title="Tes mode headless di dalam container (opsional)"
                          command='docker compose exec takt agy -p "ping" --output-format stream-json'
                        />
                      </>
                    ) : envChoice === 'pc-windows' ? (
                      <>
                        <CopyCommandBox
                          stepNumber={1}
                          title="Install agy CLI di PowerShell"
                          command="irm https://antigravity.google/cli/install.ps1 | iex"
                          hint="Binary otomatis terpasang di %LOCALAPPDATA%\agy\bin\agy.exe."
                        />
                        <CopyCommandBox
                          stepNumber={2}
                          title="Buka terminal baru & login akun Google"
                          command="agy"
                          hint="Ikuti login OAuth di browser (atau otomatis jika sudah login di Antigravity App), lalu ketik /exit."
                        />
                        <CopyCommandBox
                          stepNumber={3}
                          title="Tes mode headless (opsional)"
                          command='agy -p "ping" --output-format stream-json'
                        />
                      </>
                    ) : (
                      <>
                        <CopyCommandBox
                          stepNumber={1}
                          title="Install agy CLI di terminal"
                          command="curl -fsSL https://antigravity.google/cli/install.sh | bash"
                          hint="Binary otomatis terpasang di ~/.local/bin/agy."
                        />
                        <CopyCommandBox
                          stepNumber={2}
                          title={
                            envChoice === 'vps-linux'
                              ? 'Login akun Google di VPS (URL + one-time code)'
                              : 'Login akun Google sekali'
                          }
                          command='export PATH="$HOME/.local/bin:$PATH" && agy'
                          hint={
                            envChoice === 'vps-linux'
                              ? 'Di VPS tanpa browser, agy akan mencetak URL + kode satu kali — buka URL itu di browser HP/laptop kamu, lalu ketik /exit.'
                              : 'Ikuti login akun Google di browser, lalu ketik /exit.'
                          }
                        />
                        <CopyCommandBox
                          stepNumber={3}
                          title="Tes mode headless (opsional)"
                          command='agy -p "ping" --output-format stream-json'
                        />
                      </>
                    )}

                    {/* Optional custom local binary path */}
                    <div className="rounded-[10px] border border-[rgba(255,255,255,0.06)] bg-[#0E0E0E] px-3 py-2.5">
                      <label className="mb-1 flex items-center gap-1.5 font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                        <Terminal className="h-3 w-3" strokeWidth={1.6} />
                        <span>Path Binary agy (biarkan default jika pakai installer di atas)</span>
                      </label>
                      <input
                        type="text"
                        value={localAgyBin}
                        onChange={(e) => setLocalAgyBin(e.target.value)}
                        placeholder="agy"
                        className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5 rounded-[10px] border border-[rgba(255,255,255,0.08)] bg-[#0A0A0A] p-3.5">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="col-span-2">
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Host / IP / SSH Alias *
                        </label>
                        <input
                          type="text"
                          value={sshHost}
                          onChange={(e) => setSshHost(e.target.value)}
                          placeholder="mis. 192.168.1.50 atau vps-agy"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Port
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={sshPort}
                          onChange={(e) => setSshPort(e.target.value)}
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Username SSH
                        </label>
                        <input
                          type="text"
                          value={sshUser}
                          onChange={(e) => setSshUser(e.target.value)}
                          placeholder="ubuntu / root"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Path Private Key (opsional)
                        </label>
                        <input
                          type="text"
                          value={sshKey}
                          onChange={(e) => setSshKey(e.target.value)}
                          placeholder="~/.ssh/id_ed25519"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Binary agy di Server
                        </label>
                        <input
                          type="text"
                          value={remoteAgyBin}
                          onChange={(e) => setRemoteAgyBin(e.target.value)}
                          placeholder="agy"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono-tabular text-[10.5px] text-[#7A7A7A]">
                          Folder Workspace Remote
                        </label>
                        <input
                          type="text"
                          value={remoteBotsDir}
                          onChange={(e) => setRemoteBotsDir(e.target.value)}
                          placeholder="~/takt-bots"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Probe Box */}
                <div className="mt-3.5 rounded-[10px] border border-[rgba(255,255,255,0.09)] bg-[#161616] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-[#F4F4F4]">
                        Verifikasi Koneksi agy CLI
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8A8A8A]">
                        Sudah selesai install &amp; login? Klik tombol di kanan untuk cek langsung.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={testing}
                      onClick={() => void handleTestConnection()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[rgba(255,255,255,0.14)] bg-[#202020] px-3 py-1.5 text-[12px] font-medium text-[#F4F4F4] transition-colors hover:bg-[#2A2A2A] disabled:opacity-40"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`}
                        strokeWidth={1.7}
                      />
                      <span>{testing ? 'Mengecek…' : 'Cek Koneksi'}</span>
                    </button>
                  </div>

                  {probeStatus && (
                    <div
                      className={`mt-2.5 flex items-start gap-2 rounded-[8px] border px-3 py-2 text-[11.5px] ${
                        probeStatus.available
                          ? 'border-[rgba(52,168,83,0.35)] bg-[rgba(52,168,83,0.1)] text-[#8BE0A4]'
                          : 'border-[rgba(251,188,4,0.34)] bg-[rgba(251,188,4,0.08)] text-[#FDE69E]'
                      }`}
                    >
                      {probeStatus.available ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium">
                          {probeStatus.available
                            ? `Terhubung! agy CLI siap dipakai (${probeStatus.version ?? 'installed'})`
                            : 'agy CLI belum terdeteksi — kamu tetap bisa lanjut pakai Mode Simulator dulu.'}
                        </div>
                        {!probeStatus.available && probeStatus.error && (
                          <div className="mt-0.5 font-mono-tabular text-[10.5px] opacity-85 break-all">
                            {probeStatus.error}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="mt-3 rounded-[8px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
                    {error}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(2);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12.5px] text-[#9A9A9A] transition-colors hover:bg-[#1C1C1C] hover:text-[#F4F4F4]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Kembali</span>
                  </button>

                  <button
                    type="button"
                    onClick={goNextFromStep3}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#4285F4] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#5390F5]"
                  >
                    <span>
                      {probeStatus?.available ? 'Lanjut' : 'Lanjut (Bisa Atur Nanti)'}
                    </span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.7} />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="step-4"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
              >
                <div className="flex items-center gap-3.5">
                  <BotAvatar id="bot_chief" isChief size={52} />
                  <div>
                    <h1 className="font-display text-[19px] font-semibold text-[#F4F4F4]">
                      Siap Masuk ke Workspace!
                    </h1>
                    <p className="mt-0.5 text-[12.5px] text-[#8A8A8A]">
                      <strong className="text-[#D4D4D4]">Chief of Staff (`@chief`)</strong> sudah
                      menunggu di <code className="text-[#C8BFF4]">#hq</code> untuk membantu rekrut
                      bot pertamamu.
                    </p>
                  </div>
                </div>

                {/* Summary Box */}
                <div className="mt-4 space-y-2 rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[#0A0A0A] p-4 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A7A7A]">Owner</span>
                    <span className="font-medium text-[#F4F4F4]">
                      {name.trim()} <span className="font-mono-tabular text-[#8A8A8A]">(@{username.trim().toLowerCase()})</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A7A7A]">Lingkungan</span>
                    <span className="font-mono-tabular text-[12px] text-[#D4D4D4]">{envLabel}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A7A7A]">Status agy CLI</span>
                    {probeStatus?.available ? (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[11.5px] text-[#8BE0A4]">
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>Terhubung ({probeStatus.version ?? 'live'})</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[11.5px] text-[#FDE69E]">
                        <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>Mode Simulator dulu (bisa diubah nanti)</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A7A7A]">Tim Awal</span>
                    <span className="text-[#C8BFF4]">Hanya @chief (kosong tanpa bot bawaan)</span>
                  </div>
                </div>

                {/* Optional Composio MCP Catalog API Key */}
                <div className="mt-3.5 rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#EFEFEF]">
                      <PlugZap className="h-3.5 w-3.5 text-[#7CC8FF]" strokeWidth={1.7} />
                      <span>Composio MCP Catalog</span>
                      <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8E8E8E]">
                        Opsional
                      </span>
                    </div>
                    <a
                      href="https://app.composio.dev/settings"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11.5px] text-[#7CC8FF] hover:underline"
                    >
                      Ambil API Key →
                    </a>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-[1.45] text-[#8A8A8A]">
                    Aktifkan katalog 1-klik OAuth untuk Figma, Slack, GitHub, Linear, Jira, dll di
                    Extensions Studio (gratis 20k–100k calls/bln). Kosongkan saja jika ingin diatur
                    nanti.
                  </p>
                  <input
                    type="password"
                    value={composioApiKey}
                    onChange={(e) => setComposioApiKey(e.target.value)}
                    placeholder="Tempel Composio API Key (misal ak_...)"
                    autoComplete="off"
                    className="mt-2.5 w-full rounded-[8px] border border-[rgba(255,255,255,0.12)] bg-[#080808] px-3 py-2 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#525252] outline-none focus:border-[#0099FF]"
                  />
                </div>

                {/* Quick next-steps hint */}
                <div className="mt-3.5 rounded-[10px] border border-[rgba(66,133,244,0.22)] bg-[rgba(66,133,244,0.06)] p-3.5 text-[12px] leading-[1.55] text-[#B8D4F8]">
                  <div className="flex items-center gap-1.5 font-medium text-[#DDECFD]">
                    <Sparkles className="h-3.5 w-3.5 text-[#7CC8FF]" strokeWidth={1.7} />
                    <span>Langkah pertama di dalam Takt:</span>
                  </div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#A9C4E8]">
                    <li>
                      Balas sapaan <strong>Chief of Staff</strong> di <code>#hq</code> dan sebutkan
                      bot apa saja yang kamu butuhkan.
                    </li>
                    <li>
                      Jika <code>agy</code> belum terpasang, banner peringatan di atas chat siap
                      memandu kapan saja.
                    </li>
                  </ul>
                </div>

                {error && (
                  <div className="mt-3 rounded-[8px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
                    {error}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setError(null);
                      setStep(3);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12.5px] text-[#9A9A9A] transition-colors hover:bg-[#1C1C1C] hover:text-[#F4F4F4] disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Kembali</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void finishSetup()}
                    className="inline-flex items-center gap-2 rounded-[8px] bg-[#34A853] px-5 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#3EB860] disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" strokeWidth={2} />
                    <span>{submitting ? 'Menyiapkan Workspace…' : 'Done & Mulai Takt'}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
