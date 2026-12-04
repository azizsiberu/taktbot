import { useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import type { Bot, CreateRoomInput, RoomType } from '@takt/shared';

interface RoomModalProps {
  bots: Bot[];
  onClose: () => void;
  onCreate: (input: CreateRoomInput) => Promise<void>;
}

export function RoomModal({ bots, onClose, onCreate }: RoomModalProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<RoomType>('group');
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>(
    bots.slice(0, 2).map((b) => b.id)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleBot = (botId: string) => {
    if (type === 'direct') {
      setSelectedBotIds([botId]);
      return;
    }
    setSelectedBotIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Room name is required.');
      return;
    }
    setSaving(true);
    try {
      await onCreate({
        title: title.trim().replace(/^#+/, ''),
        type,
        defaultBotId: selectedBotIds[0] ?? bots[0]?.id ?? null,
        participantBotIds: selectedBotIds,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room');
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
        className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">New Room</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-2">
            {(['group', 'direct'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t);
                  if (t === 'direct' && selectedBotIds.length > 1) {
                    setSelectedBotIds(selectedBotIds.slice(0, 1));
                  }
                }}
                className={`rounded-[6px] border px-3 py-2 font-mono-tabular text-[12px] transition-colors ${
                  type === t
                    ? 'border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {t === 'group' ? '# Multi-Bot Room' : '@ 1-on-1 Direct'}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Room Name
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={type === 'group' ? 'release-prep' : '@coder deep dive'}
              className="w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder-[#4E4E4E] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              {type === 'group' ? 'Participants' : 'Target Bot'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {bots.map((bot) => {
                const active = selectedBotIds.includes(bot.id);
                return (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => toggleBot(bot.id)}
                    className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1 font-mono-tabular text-[12px] transition-colors ${
                      active
                        ? 'border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: bot.color }} />
                    <span>{bot.handle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-[6px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[6px] border border-[var(--border-hairline)] px-3.5 py-1.5 text-[13px] text-[#A8A8A8] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-[6px] bg-[#0099FF] px-4 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-50"
            >
              {saving ? 'Creating…' : 'Create Room'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
