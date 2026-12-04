import { AnimatePresence, motion } from 'motion/react';
import { Square } from 'lucide-react';
import { formatDuration } from '../lib/format';

interface LiveActivityIndicatorProps {
  /** Dynamic activity text (e.g. "Inspecting migration folder"). When null, renders only the animated Takt mark. */
  label?: string | null;
  /** Optional prefix badge such as "@research" when showing a delegated background bot's live status */
  botPrefix?: string | null;
  elapsedSec?: number;
  onStop?: () => void;
  onClickLabel?: () => void;
}

/**
 * Animated Takt rhythm mark: Takt's 3 signature vertical bars pulsing in cadence
 * with the electric-blue (#0099FF) beat dot gliding across active steps.
 */
export function TaktPulseMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="16" fill="var(--bg-elevated)" />
      <rect
        x="2.5"
        y="2.5"
        width="59"
        height="59"
        rx="13.5"
        stroke="var(--border-strong)"
        strokeWidth="2.5"
      />

      {/* Left Takt bar */}
      <motion.rect
        x="17"
        width="5"
        rx="2.5"
        fill="var(--text-primary)"
        animate={{
          y: [25, 16, 27, 20, 25],
          height: [18, 32, 14, 24, 18],
          fillOpacity: [0.45, 0.95, 0.4, 0.75, 0.45],
        }}
        transition={{
          duration: 1.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Center Takt bar */}
      <motion.rect
        x="29.5"
        width="5"
        rx="2.5"
        fill="var(--text-primary)"
        animate={{
          y: [15, 24, 14, 22, 15],
          height: [34, 18, 36, 20, 34],
          fillOpacity: [1, 0.5, 1, 0.6, 1],
        }}
        transition={{
          duration: 1.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Right Takt bar */}
      <motion.rect
        x="42"
        width="5"
        rx="2.5"
        fill="var(--text-primary)"
        animate={{
          y: [23, 18, 25, 15, 23],
          height: [20, 28, 16, 34, 20],
          fillOpacity: [0.45, 0.8, 0.45, 0.95, 0.45],
        }}
        transition={{
          duration: 1.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Electric-blue Takt beat dot */}
      <motion.circle
        r="5.5"
        fill="var(--accent-primary)"
        animate={{
          cx: [19.5, 32, 44.5, 32, 19.5],
          cy: [22, 19, 22, 25, 22],
        }}
        transition={{
          duration: 2.2,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />
    </svg>
  );
}

export function LiveActivityIndicator({
  label,
  botPrefix,
  elapsedSec = 0,
  onStop,
  onClickLabel,
}: LiveActivityIndicatorProps) {
  return (
    <div className="inline-flex min-h-[32px] max-w-full items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-1 pr-3 pl-1.5">
      <TaktPulseMark size={22} />

      <AnimatePresence mode="wait" initial={false}>
        {(label || botPrefix) && (
          <motion.div
            key={`${botPrefix ?? ''}:${label ?? ''}`}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 4 }}
            transition={{ duration: 0.18 }}
            className="flex min-w-0 items-center gap-1.5 text-[12.5px] leading-snug text-[var(--text-secondary)]"
          >
            {onClickLabel ? (
              <button
                type="button"
                onClick={onClickLabel}
                className="flex min-w-0 items-center gap-1.5 text-left transition-colors hover:text-[var(--text-primary)]"
              >
                {botPrefix && (
                  <span className="shrink-0 font-mono-tabular text-[11.5px] font-semibold text-[var(--text-primary)]">
                    {botPrefix}
                  </span>
                )}
                <span className="truncate">{label}</span>
              </button>
            ) : (
              <>
                {botPrefix && (
                  <span className="shrink-0 font-mono-tabular text-[11.5px] font-semibold text-[var(--text-primary)]">
                    {botPrefix}
                  </span>
                )}
                <span className="truncate">{label}</span>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {elapsedSec >= 2 && (
        <span className="shrink-0 font-mono-tabular text-[11px] font-medium text-[var(--accent-primary)]">
          {formatDuration(elapsedSec)}
        </span>
      )}

      {onStop && (
        <button
          type="button"
          onClick={onStop}
          title="Stop process"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-danger)]/30 bg-[var(--accent-danger-soft)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-medium text-[var(--accent-danger)] transition-opacity hover:opacity-85"
        >
          <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.6} />
          <span>Stop</span>
        </button>
      )}
    </div>
  );
}
