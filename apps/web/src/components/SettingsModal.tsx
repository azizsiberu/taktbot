import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clock,
  KeyRound,
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Sparkles,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import type { AppBranding, AuthUser, HealthResponse, UsageResponse } from '@takt/shared';
import { useChatAccent, useTheme, type ChatAccentMode, type ThemeMode } from '../lib/theme';
import { TaktLogo } from './TaktLogo';

interface SettingsModalProps {
  currentUser: AuthUser | null;
  health: HealthResponse | null;
  usage: UsageResponse | null;
  branding: AppBranding;
  installedPluginsCount: number;
  failedRoutineCount?: number;
  onClose: () => void;
  onOpenExtensions: () => void;
  onOpenKnowledge: () => void;
  onOpenRoutines: () => void;
  onOpenSecrets: () => void;
  onOpenUsage: () => void;
  onOpenConnection: () => void;
  onOpenBranding: () => void;
  onLogout?: () => void;
}

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Monitor; previewBg: string; previewCard: string }[] = [
  { id: 'system', label: 'System', icon: Monitor, previewBg: 'linear-gradient(135deg, #FFFFFF 50%, #0A0A0A 50%)', previewCard: '#0099FF' },
  { id: 'light', label: 'Light', icon: Sun, previewBg: '#F6F6F8', previewCard: '#FFFFFF' },
  { id: 'dark', label: 'Dark', icon: Moon, previewBg: '#0A0A0A', previewCard: '#161616' },
];

const ACCENT_OPTIONS: { id: ChatAccentMode; label: string; description: string; swatch: string }[] = [
  { id: 'takt', label: 'Takt Blue', description: 'Classic #0099FF user bubbles', swatch: '#0099FF' },
  { id: 'bot', label: 'Bot Color', description: 'Matches active bot color', swatch: 'linear-gradient(135deg, #5B8DEF, #8B7EC8, #5FA777)' },
];

function userInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'OW';
}

export function SettingsModal({
  currentUser,
  health,
  usage,
  branding,
  installedPluginsCount,
  failedRoutineCount = 0,
  onClose,
  onOpenExtensions,
  onOpenKnowledge,
  onOpenRoutines,
  onOpenSecrets,
  onOpenUsage,
  onOpenConnection,
  onOpenBranding,
  onLogout,
}: SettingsModalProps) {
  const [view, setView] = useState<'main' | 'appearance'>('main');
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const { chatAccent, setChatAccent } = useChatAccent();

  const openSubModal = (fn: () => void) => {
    onClose();
    fn();
  };

  const quotaPct = usage?.quotas?.[0]?.remainingPercent;
  const themeLabel = themeMode === 'system' ? 'System' : themeMode === 'light' ? 'Light' : 'Dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--overlay-backdrop)] p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] sm:max-w-[460px] sm:rounded-[22px]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            {view === 'appearance' ? (
              <button
                type="button"
                onClick={() => setView('main')}
                aria-label="Back to Settings"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
              </button>
            ) : null}
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              {view === 'appearance' ? 'Appearance' : 'Settings'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-6">
          {view === 'appearance' ? (
            <>
              {/* Theme Mode */}
              <div>
                <div className="mb-2 px-1 text-[12px] font-medium text-[var(--text-secondary)]">
                  Theme
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {THEME_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setThemeMode(opt.id)}
                        className={`flex flex-col items-center gap-2 rounded-2xl border p-3 transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div
                          className="flex h-12 w-full items-end justify-end rounded-xl border border-[var(--border-hairline)] p-1.5"
                          style={{ background: opt.previewBg }}
                        >
                          <span
                            className="h-2.5 w-6 rounded-full"
                            style={{ background: opt.id === 'system' ? '#0099FF' : '#0099FF' }}
                          />
                        </div>
                        <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)]">
                          <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.7} />
                          <span>{opt.label}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chat Bubble Accent */}
              <div>
                <div className="mb-2 px-1 text-[12px] font-medium text-[var(--text-secondary)]">
                  Chat Bubble Accent
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {ACCENT_OPTIONS.map((opt) => {
                    const active = chatAccent === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setChatAccent(opt.id)}
                        className={`flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className="h-6 w-12 rounded-full border border-white/15"
                          style={{ background: opt.swatch }}
                        />
                        <div>
                          <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {opt.label}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)]">
                            {opt.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Account Card */}
              {currentUser && (
                <div className="flex items-center gap-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary-soft)] font-display text-[15px] font-bold text-[var(--accent-primary)]">
                    {userInitials(currentUser.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {currentUser.name}
                    </div>
                    <div className="truncate font-mono-tabular text-[12px] text-[var(--text-muted)]">
                      @{currentUser.username} · {currentUser.role}
                    </div>
                  </div>
                </div>
              )}

              {/* Primary Preferences Group */}
              <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <button
                  type="button"
                  onClick={() => setView('appearance')}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <Palette className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Appearance
                  </span>
                  <span className="text-[12.5px] text-[var(--text-muted)]">{themeLabel}</span>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenUsage)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <Activity className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Usage &amp; Quota
                  </span>
                  {typeof quotaPct === 'number' && (
                    <span className="font-mono-tabular text-[12.5px] text-[var(--text-muted)]">
                      {Math.round(quotaPct)}%
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenBranding)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Workspace Branding
                  </span>
                  <span className="max-w-[120px] truncate text-[12.5px] text-[var(--text-muted)]">
                    {branding.appName}
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>
              </div>

              {/* Apps, Memory & Security Group */}
              <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <button
                  type="button"
                  onClick={() => openSubModal(onOpenExtensions)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Connect Apps &amp; Plugins
                  </span>
                  {installedPluginsCount > 0 && (
                    <span className="rounded-full bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--accent-primary)]">
                      {installedPluginsCount}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenRoutines)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <Clock className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Routines &amp; Schedules
                  </span>
                  {failedRoutineCount > 0 && (
                    <span className="rounded-full bg-[var(--accent-danger-soft)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--accent-danger)]">
                      {failedRoutineCount} failed
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenKnowledge)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Knowledge Base &amp; Memory
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenSecrets)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <KeyRound className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Secret Vault
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>

                <div className="mx-4 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  onClick={() => openSubModal(onOpenConnection)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <Wifi className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.7} />
                  <span className="flex-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    Runtime &amp; Connection
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      health?.agyAvailable ? 'bg-[var(--accent-success)]' : 'bg-[var(--accent-warn)]'
                    }`}
                  />
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.7} />
                </button>
              </div>

              {/* Sign Out */}
              {onLogout && (
                <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-[var(--accent-danger)] transition-colors hover:bg-[var(--accent-danger-soft)]"
                  >
                    <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                    <span className="text-[13.5px] font-medium">Sign Out</span>
                  </button>
                </div>
              )}

              {/* Brand Footer */}
              <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
                <TaktLogo size={20} />
                <div className="font-display text-[13px] font-semibold text-[var(--text-primary)]">
                  {branding.appName || 'Takt'}
                </div>
                <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {health?.agyVersion ? `agy ${health.agyVersion}` : 'Self-Hosted Multi-Bot Workspace'}
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
