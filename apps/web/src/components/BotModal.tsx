import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Trash2, X } from 'lucide-react';
import {
  EDITORIAL_BOT_COLORS,
  type AgyModelOption,
  type Bot,
  type CreateBotInput,
  type PermissionMode,
  type UpdateBotInput,
} from '@takt/shared';
import { BotAvatar } from './BotAvatar';

interface BotModalProps {
  bot?: Bot | null;
  models: AgyModelOption[];
  onClose: () => void;
  onCreate: (input: CreateBotInput) => Promise<void>;
  onUpdate: (botId: string, input: UpdateBotInput) => Promise<void>;
  onDelete?: (botId: string) => Promise<void>;
}

export function BotModal({ bot, models, onClose, onCreate, onUpdate, onDelete }: BotModalProps) {
  const isEdit = Boolean(bot);
  const groupedModels = useMemo(() => {
    const groups = new Map<string, AgyModelOption[]>();
    for (const m of models) {
      const list = groups.get(m.group) ?? [];
      list.push(m);
      groups.set(m.group, list);
    }
    return Array.from(groups.entries());
  }, [models]);
  const [handle, setHandle] = useState(bot?.handle ?? '@');
  const [name, setName] = useState(bot?.name ?? '');
  const [tagline, setTagline] = useState(bot?.tagline ?? '');
  const [color, setColor] = useState(bot?.color ?? EDITORIAL_BOT_COLORS[0].hex);
  const [model, setModel] = useState(bot?.model ?? '');
  const [agentName, setAgentName] = useState(bot?.agentName ?? '');
  const [permissionMode, setPermissionMode] = useState<PermissionMode>(
    bot?.permissionMode ?? 'workspace'
  );
  const [systemRules, setSystemRules] = useState(bot?.systemRules ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || (!isEdit && handle.replace(/^@+/, '').trim().length === 0)) {
      setError('Handle and name are required.');
      return;
    }

    setSaving(true);
    try {
      if (bot) {
        await onUpdate(bot.id, {
          name: name.trim(),
          tagline: tagline.trim(),
          color,
          model: model.trim() || null,
          agentName: agentName.trim() || null,
          permissionMode,
          systemRules: systemRules.trim(),
        });
      } else {
        await onCreate({
          handle: handle.trim(),
          name: name.trim(),
          tagline: tagline.trim(),
          color,
          model: model.trim() || null,
          agentName: agentName.trim() || null,
          permissionMode,
          systemRules: systemRules.trim(),
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bot');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!bot || !onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(bot.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bot');
    } finally {
      setSaving(false);
    }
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
        className="max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">
              {isEdit ? `Edit ${bot?.handle}` : 'Create New Bot'}
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
              {isEdit
                ? 'Updates persona rules in .agents/rules/persona.md and CLI flags.'
                : 'Auto-scaffolds an isolated bot directory under bots/<handle>.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Centered Live Avatar Preview (L06) */}
          <div className="flex flex-col items-center gap-2 py-1">
            <BotAvatar
              id={bot?.id ?? (handle.replace(/^@+/, '') || 'new-bot')}
              name={name.trim() || 'New Bot'}
              color={color}
              isChief={bot?.id === 'bot_chief'}
              size={64}
            />
            <span className="font-mono-tabular text-[11.5px] text-[var(--text-muted)]">
              {name.trim() || 'New Bot'} · {handle.startsWith('@') ? handle : `@${handle}`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Handle
              </label>
              <input
                type="text"
                value={handle}
                disabled={isEdit}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@architect"
                className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 font-mono-tabular text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none disabled:opacity-50"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Architect"
                className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Tagline
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Systems design, schemas, and API boundaries"
              className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Identity Dot
            </label>
            <div className="flex items-center gap-2">
              {EDITORIAL_BOT_COLORS.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  onClick={() => setColor(swatch.hex)}
                  className={`flex h-7 w-7 items-center justify-center rounded-[5px] border transition-colors ${
                    color === swatch.hex
                      ? 'border-[#F4F4F4] bg-[var(--bg-hover)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: swatch.hex }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Model Override
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="">Default (CLI setting)</option>
                {groupedModels.map(([group, opts]) => (
                  <optgroup key={group} label={group}>
                    {opts.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {model && !models.some((m) => m.id === model) && (
                  <option value={model}>{model}</option>
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Permission Policy
              </label>
              <select
                value={permissionMode}
                onChange={(e) => setPermissionMode(e.target.value as PermissionMode)}
                className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="read-only">read-only</option>
                <option value="workspace">workspace</option>
                <option value="sandbox">sandbox</option>
                <option value="full">full</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Custom agy Agent (Optional)
            </label>
            <input
              type="text"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Passed as --agent <name>"
              className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Persona Rules (.agents/rules/persona.md)
            </label>
            <textarea
              rows={3}
              value={systemRules}
              onChange={(e) => setSystemRules(e.target.value)}
              placeholder="Define tone, constraints, and domain expertise for this bot…"
              className="w-full resize-none rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-[13px] leading-[1.5] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-[6px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {isEdit && onDelete ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[rgba(217,83,79,0.3)] px-3 py-1.5 font-mono-tabular text-[12px] text-[#E68A87] transition-colors hover:bg-[rgba(217,83,79,0.12)]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Delete</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[var(--border-hairline)] px-4 py-2 text-[13px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create'}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
