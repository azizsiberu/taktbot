import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, Trash2, X } from 'lucide-react';
import type { Bot, BotSecret, SecretScope, UpsertSecretInput } from '@takt/shared';
import { api } from '../lib/api';

interface SecretsModalProps {
  bots: Bot[];
  onClose: () => void;
}

export function SecretsModal({ bots, onClose }: SecretsModalProps) {
  const [secrets, setSecrets] = useState<BotSecret[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [showValue, setShowValue] = useState(false);
  const [scope, setScope] = useState<SecretScope>('all');
  const [botIds, setBotIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .getSecrets()
      .then((res) => setSecrets(res.secrets))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load secrets');
      });
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setValue('');
    setShowValue(false);
    setScope('all');
    setBotIds([]);
    setError(null);
  };

  const loadIntoForm = (secret: BotSecret) => {
    setEditingId(secret.id);
    setName(secret.name);
    setValue('');
    setShowValue(false);
    setScope(secret.scope);
    setBotIds(secret.botIds);
    setError(null);
  };

  const toggleBot = (botId: string) => {
    setBotIds((prev) => (prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const input: UpsertSecretInput = {
      name: name.trim(),
      value: value,
      scope,
      botIds: scope === 'bots' ? botIds : [],
    };
    setBusy(true);
    try {
      if (editingId) {
        const res = await api.updateSecret(editingId, input);
        setSecrets((prev) => prev.map((item) => (item.id === editingId ? res.secret : item)));
      } else {
        const res = await api.createSecret(input);
        setSecrets((prev) => [...prev, res.secret].sort((a, b) => a.name.localeCompare(b.name)));
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save secret');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteSecret(id);
      setSecrets((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete secret');
    } finally {
      setBusy(false);
    }
  };

  const scopeLabel = (secret: BotSecret) => {
    if (secret.scope === 'all') return 'All bots';
    const names = secret.botIds
      .map((id) => bots.find((bot) => bot.id === id)?.handle ?? id)
      .join(', ');
    return names || 'Specific bots';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 6 }}
        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
        className="max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">Secret Vault</h2>
            <p className="mt-1 text-[12px] leading-[1.45] text-[var(--text-secondary)]">
              Stored encrypted outside workspaces and injected into bot runs. Bots can also request keys inline via <span className="font-mono-tabular text-[var(--text-secondary)]">takt_request_secret</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {secrets.length === 0 ? (
            <p className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2.5 text-[12.5px] text-[var(--text-muted)]">
              No secrets saved yet. Example: <span className="font-mono-tabular text-[var(--text-secondary)]">OPENAI_API_KEY</span>
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)]">
              {secrets.map((secret) => (
                <div key={secret.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => loadIntoForm(secret)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-mono-tabular text-[12.5px] text-[var(--text-primary)]">
                      {secret.name}{' '}
                      <span className="text-[var(--text-muted)]">
                        {secret.hint === '••••' ? '••••' : `••••${secret.hint}`}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-secondary)]">{scopeLabel(secret)}</p>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(secret.id)}
                    title="Delete secret"
                    className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[#E68A87] disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div className="font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              {editingId ? 'Edit Secret' : 'New Secret'}
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ENV_VAR_NAME"
              spellCheck={false}
              className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 font-mono-tabular text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <div className="relative">
              <input
                type={showValue ? 'text' : 'password'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={editingId ? 'Leave blank to keep current value' : 'Secret value'}
                autoComplete="off"
                className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 pr-10 font-mono-tabular text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowValue((v) => !v)}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                title={showValue ? 'Hide' : 'Show'}
              >
                {showValue ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="flex gap-2">
              {(['all', 'bots'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setScope(option)}
                  className={`rounded-full px-3 py-1 text-[12px] ${
                    scope === option
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {option === 'all' ? 'All bots' : 'Specific bots'}
                </button>
              ))}
            </div>

            {scope === 'bots' && (
              <div className="flex flex-wrap gap-1.5">
                {bots.map((bot) => {
                  const selected = botIds.includes(bot.id);
                  return (
                    <button
                      key={bot.id}
                      type="button"
                      onClick={() => toggleBot(bot.id)}
                      className={`rounded-full border px-2.5 py-1 text-[12px] ${
                        selected
                          ? 'border-[rgba(0,153,255,0.45)] bg-[rgba(0,153,255,0.14)] text-[#9FD4FF]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {bot.handle}
                    </button>
                  );
                })}
              </div>
            )}

            {error && <p className="text-[12.5px] text-[#E68A87]">{error}</p>}

            <div className="flex justify-end gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-[6px] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={busy || !name.trim() || (!editingId && !value)}
                className="whitespace-nowrap rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
              >
                {editingId ? 'Save Changes' : 'Save Secret'}
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
