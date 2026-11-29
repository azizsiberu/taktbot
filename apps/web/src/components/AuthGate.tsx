import { useState } from 'react';
import { TaktLogo } from './TaktLogo';

interface AuthGateProps {
  onLogin: (password: string) => Promise<void>;
}

export function AuthGate({ onLogin }: AuthGateProps) {
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await onLogin(secret);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-[#0A0A0A] px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-[360px] rounded-[10px] border border-[rgba(255,255,255,0.12)] bg-[#111111] p-6"
      >
        <div className="mb-5">
          <TaktLogo size={24} />
          <p className="mt-1.5 font-mono-tabular text-[11px] text-[#666666]">
            Protected multi-bot workspace
          </p>
        </div>

        <label className="mb-1.5 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#7A7A7A]">
          Access Password / Token
        </label>
        <input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoFocus
          placeholder="Enter server secret"
          className="mb-3 w-full rounded-[6px] border border-[rgba(255,255,255,0.12)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[13px] text-[#F4F4F4] placeholder-[#525252] focus:border-[rgba(255,255,255,0.28)] focus:outline-none"
        />

        {error && (
          <div className="mb-3 rounded-[5px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#E68A87]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !secret.trim()}
          className="w-full rounded-[6px] bg-[#0099FF] py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
        >
          {submitting ? 'Verifying…' : 'Unlock Workspace'}
        </button>
      </form>
    </div>
  );
}
