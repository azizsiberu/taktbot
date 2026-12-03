import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, AlertCircle, Check, Loader2, Terminal } from 'lucide-react';
import type { ToolTraceItem } from '@takt/shared';
import { formatDuration } from '../lib/format';
import { describeToolTraceActivity } from '../lib/live-activity';

interface ExecutionTraceProps {
  traces: ToolTraceItem[];
  thoughts?: string | null;
  isStreaming: boolean;
}

export function ExecutionTrace({ traces, thoughts, isStreaming }: ExecutionTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const [showThoughts, setShowThoughts] = useState(false);

  if (traces.length === 0 && !thoughts) {
    return null;
  }

  const runningTrace = traces.find((t) => t.state === 'running');
  const totalToolDuration = traces.reduce((acc, t) => acc + (t.durationSeconds ?? 0), 0);
  const uniqueNames = Array.from(new Set(traces.map((t) => t.toolName)));
  const hasError = traces.some((t) => t.state === 'error');

  const summaryLabel = runningTrace
    ? `${describeToolTraceActivity(runningTrace)}…`
    : traces.length === 1
      ? `Executed 1 tool (${uniqueNames[0]})`
      : `Executed ${traces.length} tools (${uniqueNames.slice(0, 3).join(', ')}${
          uniqueNames.length > 3 ? ` +${uniqueNames.length - 3}` : ''
        })`;

  return (
    <div className="mb-3 flex flex-col gap-1.5">
      {thoughts && (
        <div>
          <button
            type="button"
            onClick={() => setShowThoughts((v) => !v)}
            className="group flex items-center gap-1.5 text-left font-mono-tabular text-[12px] text-[#7A7A7A] transition-colors hover:text-[#D4D4D4]"
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${showThoughts ? 'rotate-90' : ''}`}
              strokeWidth={1.5}
            />
            <span>Reasoning trace</span>
            {isStreaming && !traces.length && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#0099FF] animate-takt-pulse" />
            )}
          </button>
          <AnimatePresence initial={false}>
            {showThoughts && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                className="overflow-hidden"
              >
                <div className="mt-1.5 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#101010] px-3 py-2 font-mono-tabular text-[12px] leading-[1.55] text-[#8E8E8E]">
                  {thoughts}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {traces.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center gap-2 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#111111] px-2.5 py-1.5 text-left transition-colors hover:border-[rgba(255,255,255,0.16)] hover:bg-[#151515]"
          >
            <ChevronRight
              className={`h-3.5 w-3.5 shrink-0 text-[#7A7A7A] transition-transform duration-150 ${
                expanded ? 'rotate-90' : ''
              }`}
              strokeWidth={1.5}
            />
            {runningTrace ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0099FF]" strokeWidth={1.75} />
            ) : hasError ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#D9534F]" strokeWidth={1.5} />
            ) : (
              <Terminal className="h-3.5 w-3.5 shrink-0 text-[#7A7A7A]" strokeWidth={1.5} />
            )}
            <span className="truncate font-mono-tabular text-[12px] text-[#C8C8C8]">
              {summaryLabel}
            </span>
            {totalToolDuration > 0 && !runningTrace && (
              <span className="ml-auto shrink-0 font-mono-tabular text-[11px] text-[#666666]">
                {formatDuration(totalToolDuration)}
              </span>
            )}
          </button>

          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                className="overflow-hidden"
              >
                <div className="mt-1.5 divide-y divide-[rgba(255,255,255,0.06)] rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E]">
                  {traces.map((trace) => (
                    <div key={trace.id} className="p-3 font-mono-tabular text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {trace.state === 'running' ? (
                            <Loader2 className="h-3 w-3 animate-spin text-[#0099FF]" strokeWidth={1.75} />
                          ) : trace.state === 'error' ? (
                            <AlertCircle className="h-3 w-3 text-[#D9534F]" strokeWidth={1.5} />
                          ) : (
                            <Check className="h-3 w-3 text-[#5FA777]" strokeWidth={1.75} />
                          )}
                          <span className="font-medium text-[#EAEAEA]">{trace.toolName}</span>
                        </div>
                        {trace.durationSeconds !== undefined && (
                          <span className="text-[11px] text-[#666666]">
                            {formatDuration(trace.durationSeconds)}
                          </span>
                        )}
                      </div>

                      {trace.parameters && Object.keys(trace.parameters).length > 0 && (
                        <pre className="mt-2 overflow-x-auto rounded bg-[#141414] px-2.5 py-2 text-[11.5px] leading-[1.5] text-[#9A9A9A]">
                          {JSON.stringify(trace.parameters, null, 2)}
                        </pre>
                      )}

                      {trace.output && (
                        <pre className="mt-2 max-h-48 overflow-auto rounded border border-[rgba(255,255,255,0.06)] bg-[#0A0A0A] px-2.5 py-2 text-[11.5px] leading-[1.5] text-[#CCCCCC]">
                          {trace.output}
                        </pre>
                      )}

                      {trace.error?.message && (
                        <div className="mt-2 rounded border border-[rgba(217,83,79,0.28)] bg-[rgba(217,83,79,0.08)] px-2.5 py-1.5 text-[11.5px] text-[#E68A87]">
                          {trace.error.message}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
