import { AlertTriangle, PlugZap, RefreshCw, ServerCrash } from 'lucide-react';
import type { HealthResponse } from '@takt/shared';

interface ConnectionWarningBannerProps {
  health: HealthResponse | null;
  serverOffline: boolean;
  rechecking: boolean;
  onRecheck: () => void;
  onOpenConnection: () => void;
}

export function ConnectionWarningBanner({
  health,
  serverOffline,
  rechecking,
  onRecheck,
  onOpenConnection,
}: ConnectionWarningBannerProps) {
  // 1. Backend Takt API server itself is unreachable
  if (serverOffline || !health) {
    return (
      <div
        role="alert"
        className="mx-3 mb-2 flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-[rgba(234,67,53,0.38)] bg-[rgba(234,67,53,0.1)] px-3.5 py-2.5 sm:mx-5"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <ServerCrash className="mt-0.5 h-4 w-4 shrink-0 text-[#F28B82]" strokeWidth={1.7} />
          <div className="min-w-0 text-[12.5px] leading-[1.45]">
            <div className="font-semibold text-[#FAD2CF]">
              Takt server disconnected
            </div>
            <p className="text-[#E6A7A1]">
              Backend API is not responding. Make sure the Takt server is running (
              <code className="rounded bg-black/30 px-1 py-0.5 font-mono-tabular text-[11px] text-[#FAD2CF]">
                npm run start
              </code>{' '}
              or{' '}
              <code className="rounded bg-black/30 px-1 py-0.5 font-mono-tabular text-[11px] text-[#FAD2CF]">
                node apps/server/dist/index.js
              </code>
              ).
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={rechecking}
          onClick={onRecheck}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[rgba(242,139,130,0.4)] bg-[rgba(234,67,53,0.18)] px-3 py-1.5 text-[12px] font-medium text-[#FAD2CF] transition-colors hover:bg-[rgba(234,67,53,0.28)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`} strokeWidth={1.7} />
          <span>{rechecking ? 'Checking…' : 'Try Again'}</span>
        </button>
      </div>
    );
  }

  // 2. Real agy CLI is connected and healthy -> no warning needed
  if (health.agyAvailable && health.agyMode === 'cli') {
    return null;
  }

  // 3. Strict CLI mode selected, but agy CLI is NOT reachable
  const isStrictError = health.agyMode === 'cli' && !health.agyAvailable;
  const isExplicitMock = health.agyRequestedMode === 'mock';
  const isSsh = health.agyTransport === 'ssh';

  const title = isStrictError
    ? `agy CLI disconnected (${health.agyTargetLabel})`
    : isExplicitMock
      ? 'Simulator Mode active — not the real agy CLI'
      : isSsh
        ? `agy CLI on remote server disconnected (${health.agyTargetLabel})`
        : 'agy CLI not detected on this machine — running in Simulator Mode';

  const description = isStrictError
    ? isSsh
      ? 'SSH connection to the remote server failed or the agy binary is not installed. Bot messages will fail until the connection is fixed.'
      : 'The agy binary was not found on this machine. Install and sign in to agy CLI first, or update connection settings.'
    : isExplicitMock
      ? 'All bot replies are currently locally simulated. Switch to Strict CLI or Auto mode to use your real agy account.'
      : 'Bot replies are currently locally simulated (mock), not the real Antigravity AI. Install and sign in to agy CLI on this machine or configure a server connection.';

  return (
    <div
      role="alert"
      className={`mx-3 mb-2 flex flex-col gap-2.5 rounded-2xl border px-3.5 py-2.5 sm:mx-5 sm:flex-row sm:items-center sm:justify-between ${
        isStrictError
          ? 'border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)]'
          : 'border-[var(--accent-warn)]/35 bg-[var(--accent-warn-soft)]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertTriangle
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            isStrictError ? 'text-[var(--accent-danger)]' : 'text-[var(--accent-warn)]'
          }`}
          strokeWidth={1.8}
        />
        <div className="min-w-0 text-[12.5px] leading-[1.45]">
          <div className="font-semibold text-[var(--text-primary)]">
            {title}
          </div>
          <p className="text-[var(--text-secondary)]">{description}</p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
        <button
          type="button"
          disabled={rechecking}
          onClick={onRecheck}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`} strokeWidth={1.7} />
          <span>{rechecking ? 'Checking…' : 'Recheck'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenConnection}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
            isStrictError
              ? 'bg-[var(--accent-danger)] text-white hover:opacity-90'
              : 'bg-[#FBBC04] text-[#111111] hover:bg-[#FCC934]'
          }`}
        >
          <PlugZap className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span>{isStrictError ? 'Fix Connection' : 'Configure Connection'}</span>
        </button>
      </div>
    </div>
  );
}
