import { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Eye, EyeOff, KeyRound, Lock, X } from 'lucide-react';
import type { Bot, SecretRequest, SecretScope } from '@takt/shared';

interface SecretRequestCardProps {
  request: SecretRequest;
  bot?: Bot;
  onSubmit: (requestId: string, value: string, scope: SecretScope) => Promise<void>;
  onSkip: (requestId: string) => Promise<void>;
}

export function SecretRequestCard({
  request,
  bot,
  onSubmit,
  onSkip,
}: SecretRequestCardProps) {
  const [value, setValue] = useState('');
  const [showValue, setShowValue] = useState(false);
  const [scope, setScope] = useState<SecretScope>(request.scope);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (request.status === 'saved') {
    const hintText = request.hint
      ? request.hint === '••••'
        ? '••••'
        : `••••${request.hint}`
      : null;
    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center gap-2.5 rounded-[12px] border border-[rgba(52,168,83,0.24)] bg-[rgba(52,168,83,0.08)] px-3.5 py-2.5 text-[12.5px] text-[#B7E4C3]"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[rgba(52,168,83,0.2)] text-[#6FD48B]">
          <Check className="h-3 w-3" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <span className="font-mono-tabular font-semibold text-[#E8F8EC]">{request.name}</span>{' '}
          {hintText && <span className="font-mono-tabular text-[#8BC99D]">({hintText})</span>}{' '}
          <span>tersimpan aman di vault — bot tidak melihat nilainya.</span>
        </div>
      </motion.div>
    );
  }

  if (request.status === 'skipped' || request.status === 'expired') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center gap-2.5 rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[#141414] px-3.5 py-2.5 text-[12.5px] text-[#8A8A8A]"
      >
        <X className="h-3.5 w-3.5 shrink-0 text-[#666666]" strokeWidth={1.8} />
        <span>
          <span className="font-mono-tabular text-[#BDBDBD]">{request.name}</span>{' '}
          {request.status === 'expired' ? 'kedaluwarsa.' : 'dilewati.'}
        </span>
      </motion.div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      await onSubmit(request.id, value, scope);
      setValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan secret');
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await onSkip(request.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan permintaan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className="rounded-[14px] border border-[rgba(212,163,89,0.3)] bg-[#151515] p-4 shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(212,163,89,0.14)] text-[#E2B872]">
            <KeyRound className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13.5px] font-semibold text-[#F4F4F4]">{request.title}</span>
              <span className="rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0D0D0D] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[#E2B872]">
                {request.name}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-[1.45] text-[#8E8E8E]">
              {request.description ||
                `${bot ? `${bot.name} (${bot.handle})` : 'Bot'} membutuhkan secret ini.`}
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-3.5 space-y-2.5">
        <div className="relative">
          <input
            type={showValue ? 'text' : 'password'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={request.placeholder || `Masukkan nilai ${request.name}…`}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            disabled={busy}
            className="w-full rounded-[9px] border border-[rgba(255,255,255,0.12)] bg-[#0B0B0B] px-3 py-2.5 pr-10 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] transition-colors focus:border-[#0099FF] focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setShowValue((v) => !v)}
            title={showValue ? 'Sembunyikan' : 'Tampilkan'}
            aria-label={showValue ? 'Sembunyikan nilai' : 'Tampilkan nilai'}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#7A7A7A] transition-colors hover:text-[#F4F4F4]"
          >
            {showValue ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#7A7A7A]">
            <Lock className="h-3 w-3 shrink-0 text-[#8BE0A4]" strokeWidth={1.8} />
            <span>Disimpan di luar workspace · tidak masuk chat · bot tidak lihat nilainya</span>
          </div>

          {request.botId && (
            <div className="flex items-center gap-1 rounded-full bg-[#1C1C1C] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setScope('bots')}
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  scope === 'bots'
                    ? 'bg-[#2C2C2C] font-medium text-[#F4F4F4]'
                    : 'text-[#8A8A8A] hover:text-[#D4D4D4]'
                }`}
              >
                {bot?.handle ?? 'Bot ini'}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  scope === 'all'
                    ? 'bg-[#2C2C2C] font-medium text-[#F4F4F4]'
                    : 'text-[#8A8A8A] hover:text-[#D4D4D4]'
                }`}
              >
                Semua bot
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-[12px] text-[#E68A87]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSkip()}
            className="rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium text-[#A6A6A6] transition-colors hover:bg-[#222222] hover:text-[#F4F4F4] disabled:opacity-40"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="rounded-[8px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
          >
            {busy ? 'Menyimpan…' : 'Simpan ke Vault'}
          </button>
        </div>
      </form>
    </motion.div>
  );
}
