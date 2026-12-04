import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Laptop,
  PlugZap,
  RefreshCw,
  Server,
  Terminal,
  X,
} from 'lucide-react';
import type {
  AgyConnectionResponse,
  AgyConnectionSettings,
  AgyConnectionStatus,
  AgyRequestedMode,
  AgyTransportMode,
} from '@takt/shared';
import { api } from '../lib/api';

interface ConnectionModalProps {
  onClose: () => void;
  onSaved: (res: AgyConnectionResponse) => Promise<void> | void;
}

const DEFAULT_SETTINGS: AgyConnectionSettings = {
  transport: 'local',
  requestedMode: 'auto',
  localAgyBin: 'agy',
  ssh: {
    host: '',
    port: 22,
    username: '',
    identityFile: '',
    remoteAgyBin: 'agy',
    remoteBotsDir: '~/takt-bots',
  },
};

export function ConnectionModal({ onClose, onSaved }: ConnectionModalProps) {
  const [settings, setSettings] = useState<AgyConnectionSettings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<AgyConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void api
      .getConnection(false)
      .then((res) => {
        if (!mounted) return;
        setSettings(res.settings);
        setStatus(res.status);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Failed to load connection configuration');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const selectTransport = (transport: AgyTransportMode) => {
    setError(null);
    setTestNotice(null);
    setSettings((prev) => ({
      ...prev,
      transport,
      // When switching to SSH, default to strict 'cli' so remote CLI is always used
      requestedMode:
        transport === 'ssh' && prev.requestedMode === 'mock'
          ? 'cli'
          : transport === 'ssh' && prev.requestedMode === 'auto'
            ? 'cli'
            : prev.requestedMode,
    }));
  };

  const handleTest = async () => {
    setError(null);
    setTestNotice(null);
    setTesting(true);
    try {
      const res = await api.testConnection(settings);
      setStatus(res.status);
      if (res.status.available) {
        setTestNotice(`Connected to ${res.status.targetLabel} (${res.status.version ?? 'agy ready'})`);
      } else if (res.status.effectiveMode === 'mock') {
        setTestNotice('Simulator Mode (mock) is active — not connecting to the agy binary.');
      } else {
        setError(res.status.error || 'Could not reach agy CLI on this target.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTestNotice(null);
    setSaving(true);
    try {
      const res = await api.updateConnection(settings);
      setSettings(res.settings);
      setStatus(res.status);
      await onSaved(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save connection');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="agy CLI Connection Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
        className="flex max-h-[92dvh] w-full max-w-[620px] flex-col overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <PlugZap className="h-4 w-4 text-[#4285F4]" strokeWidth={1.6} />
              <h2 className="font-display truncate text-[16px] font-semibold text-[var(--text-primary)]">
                agy CLI Connection
              </h2>
            </div>
            <p className="mt-0.5 truncate font-mono-tabular text-[11px] text-[var(--text-muted)]">
              Choose whether agy CLI runs on this machine or on a remote server (SSH)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {/* Live Status Banner */}
            {status && (
              <div
                className={`flex items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[12px] ${
                  status.available
                    ? 'border-[rgba(52,168,83,0.3)] bg-[rgba(52,168,83,0.08)] text-[#8BE0A4]'
                    : status.effectiveMode === 'mock'
                      ? 'border-[rgba(66,133,244,0.28)] bg-[rgba(66,133,244,0.08)] text-[#8AC4FF]'
                      : 'border-[rgba(234,67,53,0.32)] bg-[rgba(234,67,53,0.08)] text-[#F29C96]'
                }`}
              >
                {status.available ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                    <span>
                      {status.available
                        ? `Connected · ${status.targetLabel}`
                        : status.effectiveMode === 'mock'
                          ? `Simulator Mode · ${status.targetLabel}`
                          : `Not connected · ${status.targetLabel}`}
                    </span>
                    {status.version && (
                      <span className="font-mono-tabular text-[11px] opacity-80">
                        ({status.version})
                      </span>
                    )}
                  </div>
                  {status.error && !status.available && (
                    <p className="mt-0.5 font-mono-tabular text-[11px] opacity-85 break-all">
                      {status.error}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Transport Selector Cards */}
            <div>
              <label className="mb-2 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                agy CLI Execution Location
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => selectTransport('local')}
                  className={`flex items-start gap-3 rounded-[10px] border p-3 text-left transition-all ${
                    settings.transport === 'local'
                      ? 'border-[rgba(66,133,244,0.65)] bg-[rgba(66,133,244,0.1)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
                      settings.transport === 'local'
                        ? 'bg-[#4285F4]/20 text-[#7CC8FF]'
                        : 'bg-[var(--bg-active)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Laptop className="h-4 w-4" strokeWidth={1.6} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      This Machine (Local)
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-[1.4] text-[var(--text-secondary)]">
                      Run the <code className="text-[var(--text-secondary)]">agy</code> binary directly on this
                      machine (or fall back to the simulator).
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => selectTransport('ssh')}
                  className={`flex items-start gap-3 rounded-[10px] border p-3 text-left transition-all ${
                    settings.transport === 'ssh'
                      ? 'border-[rgba(66,133,244,0.65)] bg-[rgba(66,133,244,0.1)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
                      settings.transport === 'ssh'
                        ? 'bg-[#4285F4]/20 text-[#7CC8FF]'
                        : 'bg-[var(--bg-active)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Server className="h-4 w-4" strokeWidth={1.6} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Remote Server (SSH)
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-[1.4] text-[var(--text-secondary)]">
                      Connect to an <code className="text-[var(--text-secondary)]">agy</code> CLI already active
                      &amp; signed in on a remote VPS/server via SSH.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Execution Mode */}
            <div>
              <label className="mb-1.5 block font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Execution Mode
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'cli', label: 'Strict CLI', desc: 'Always use real agy' },
                    { id: 'auto', label: 'Auto', desc: 'CLI → mock fallback' },
                    { id: 'mock', label: 'Simulator', desc: 'Local mock without agy' },
                  ] as Array<{ id: AgyRequestedMode; label: string; desc: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, requestedMode: opt.id }))}
                    className={`rounded-[8px] border px-2.5 py-2 text-left transition-colors ${
                      settings.requestedMode === opt.id
                        ? 'border-[rgba(66,133,244,0.55)] bg-[rgba(66,133,244,0.12)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="font-mono-tabular text-[12px] font-medium">{opt.label}</div>
                    <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Local Options */}
            {settings.transport === 'local' ? (
              <div className="space-y-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3.5">
                <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  <Terminal className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Local Configuration</span>
                </div>
                <div>
                  <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    agy Binary Path
                  </label>
                  <input
                    type="text"
                    value={settings.localAgyBin}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, localAgyBin: e.target.value }))
                    }
                    placeholder="agy"
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Leave as <code className="text-[#A8A8A8]">agy</code> to auto-detect in PATH
                    or <code className="text-[#A8A8A8]">%LOCALAPPDATA%\agy\bin\agy.exe</code>.
                  </p>
                </div>

                {!status?.available && (
                  <div className="rounded-[8px] border border-[rgba(251,188,4,0.25)] bg-[rgba(251,188,4,0.06)] p-3 text-[11.5px] leading-[1.5] text-[#D6C48D]">
                    <div className="font-medium text-[#FDE69E]">
                      Haven&apos;t installed or signed in to agy CLI on this machine yet?
                    </div>
                    <div className="mt-1.5 space-y-1 font-mono-tabular text-[11px] text-[var(--text-primary)]">
                      <div>
                        <span className="text-[var(--text-secondary)]">Windows (PowerShell): </span>
                        <code className="select-all rounded bg-black/40 px-1.5 py-0.5">
                          irm https://antigravity.google/cli/install.ps1 | iex
                        </code>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)]">Linux VPS / macOS: </span>
                        <code className="select-all rounded bg-black/40 px-1.5 py-0.5">
                          curl -fsSL https://antigravity.google/cli/install.sh | bash
                        </code>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)]">Then sign in once: </span>
                        <code className="select-all rounded bg-black/40 px-1.5 py-0.5">agy</code>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Remote SSH Options */
              <div className="space-y-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    <Server className="h-3.5 w-3.5" strokeWidth={1.6} />
                    <span>Remote Server Details (SSH)</span>
                  </div>
                  <span className="font-mono-tabular text-[10.5px] text-[var(--text-muted)]">
                    BatchMode · Key / SSH Agent
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      Host / IP / SSH Alias *
                    </label>
                    <input
                      type="text"
                      value={settings.ssh.host}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, host: e.target.value },
                        }))
                      }
                      placeholder="e.g. 192.168.1.50 or vps-agy"
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      SSH Port
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={settings.ssh.port}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, port: Number(e.target.value) || 22 },
                        }))
                      }
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      SSH Username (optional)
                    </label>
                    <input
                      type="text"
                      value={settings.ssh.username}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, username: e.target.value },
                        }))
                      }
                      placeholder="e.g. ubuntu or root"
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      Private Key Path (optional)
                    </label>
                    <input
                      type="text"
                      value={settings.ssh.identityFile}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, identityFile: e.target.value },
                        }))
                      }
                      placeholder="e.g. ~/.ssh/id_ed25519"
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      Remote agy Binary
                    </label>
                    <input
                      type="text"
                      value={settings.ssh.remoteAgyBin}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, remoteAgyBin: e.target.value },
                        }))
                      }
                      placeholder="agy or ~/.local/bin/agy"
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      Remote Bot Workspace Directory
                    </label>
                    <input
                      type="text"
                      value={settings.ssh.remoteBotsDir}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          ssh: { ...prev.ssh, remoteBotsDir: e.target.value },
                        }))
                      }
                      placeholder="~/takt-bots"
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono-tabular text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                <p className="text-[11px] leading-[1.45] text-[var(--text-muted)]">
                  Make sure SSH can log in without a password prompt (using an SSH key /{' '}
                  <code className="text-[#A8A8A8]">~/.ssh/config</code>) and{' '}
                  <code className="text-[#A8A8A8]">agy</code> is already signed in on that server.
                </p>
              </div>
            )}

            {testNotice && (
              <div className="rounded-[8px] border border-[rgba(52,168,83,0.3)] bg-[rgba(52,168,83,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#8BE0A4]">
                {testNotice}
              </div>
            )}

            {error && (
              <div className="rounded-[8px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
                {error}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-4 py-3 sm:px-5">
            <button
              type="button"
              disabled={loading || testing || saving}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[12.5px] font-medium text-[#E4E4E4] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-active)] disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} strokeWidth={1.6} />
              <span>{testing ? 'Testing…' : 'Test Connection'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[8px] px-3.5 py-2 text-[12.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || saving}
                className="rounded-[8px] bg-[#4285F4] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#5390F5] disabled:opacity-40"
              >
                {saving ? 'Saving…' : 'Save & Apply'}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
