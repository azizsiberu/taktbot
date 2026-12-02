import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Square, Terminal } from 'lucide-react';
import type { BackgroundJob, Bot } from '@takt/shared';
import { api } from '../lib/api';

function formatElapsed(startedAt: string, nowMs: number): string {
  const sec = Math.max(0, Math.floor((nowMs - Date.parse(startedAt)) / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface ActiveJobsBarProps {
  jobs: BackgroundJob[];
  botsById: Map<string, Bot>;
  onCancelJob: (jobId: string) => void;
}

export function ActiveJobsBar({ jobs, botsById, onCancelJob }: ActiveJobsBarProps) {
  const runningJobs = jobs.filter((j) => j.status === 'running');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [logText, setLogText] = useState<string>('');
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (runningJobs.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [runningJobs.length]);

  useEffect(() => {
    if (!expandedJobId) return;
    const stillRunning = runningJobs.some((j) => j.id === expandedJobId);
    if (!stillRunning) {
      setExpandedJobId(null);
      return;
    }

    let cancelled = false;
    const loadLogs = async () => {
      try {
        setLoadingLogs(true);
        const res = await api.getJobLogs(expandedJobId, 80);
        if (!cancelled) {
          setLogText(res.logs || '(No log output yet…)');
        }
      } catch {
        if (!cancelled) {
          setLogText('(Failed to load logs)');
        }
      } finally {
        if (!cancelled) setLoadingLogs(false);
      }
    };

    void loadLogs();
    const poll = window.setInterval(() => {
      if (!document.hidden) void loadLogs();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, [expandedJobId, runningJobs.length]);

  if (runningJobs.length === 0) return null;

  return (
    <div className="mx-3 mb-1.5 flex flex-col gap-1.5 sm:mx-5">
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-1.5">
        {runningJobs.map((job) => {
          const bot = botsById.get(job.botId);
          const isExpanded = expandedJobId === job.id;
          return (
            <div
              key={job.id}
              className="overflow-hidden rounded-[14px] border border-[rgba(0,153,255,0.28)] bg-[rgba(12,24,36,0.92)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#58B8FF]" strokeWidth={2} />
                  <span className="truncate font-medium text-[#E8F4FF]">{job.label}</span>
                  {bot && (
                    <span className="hidden rounded-full bg-white/8 px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#9BC4E6] sm:inline">
                      {bot.handle}
                    </span>
                  )}
                  <span className="shrink-0 font-mono-tabular text-[11px] text-[#7CC8FF]">
                    {formatElapsed(job.startedAt, nowMs)}
                  </span>
                  {job.followUpNotes.length > 0 && (
                    <span className="hidden rounded-full bg-[rgba(251,188,4,0.16)] px-2 py-0.5 text-[10.5px] text-[#FDD663] sm:inline">
                      +{job.followUpNotes.length} {job.followUpNotes.length === 1 ? 'revision' : 'revisions'}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExpandedJobId(isExpanded ? null : job.id)}
                    className="inline-flex items-center gap-1 rounded-[8px] border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-[#B8D7F2] transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Terminal className="h-3 w-3" strokeWidth={1.7} />
                    <span>Log</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3 w-3" strokeWidth={1.7} />
                    ) : (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.7} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelJob(job.id)}
                    title="Stop background job"
                    className="inline-flex items-center gap-1 rounded-[8px] border border-[rgba(234,67,53,0.38)] bg-[rgba(234,67,53,0.14)] px-2 py-1 text-[11px] font-medium text-[#F5A8A2] transition-colors hover:bg-[rgba(234,67,53,0.28)]"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.8} />
                    <span>Stop</span>
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-white/8 bg-[#080E14] px-3 py-2">
                  <div className="mb-1 flex items-center justify-between text-[10.5px] text-[#6E8BA6]">
                    <span className="truncate font-mono-tabular">{job.command}</span>
                    {loadingLogs && <span className="shrink-0">updating…</span>}
                  </div>
                  <pre className="max-h-[180px] overflow-auto whitespace-pre-wrap break-words font-mono-tabular text-[11px] leading-[1.45] text-[#C5D8EA]">
                    {logText || '(No log output yet…)'}
                  </pre>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
