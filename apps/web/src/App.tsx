import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type {
  ActiveRunInfo,
  AgyModelOption,
  AgyPlugin,
  AuthUser,
  Bot,
  BotWorkspaceMeta,
  CreateBotInput,
  CreateRoomInput,
  HealthResponse,
  Message,
  PluginCatalogItem,
  Room,
  TaktSseEvent,
  UpdateBotInput,
  UsageResponse,
} from '@takt/shared';
import { api, subscribeRoomEvents, subscribeRunStream } from './lib/api';
import { AuthGate } from './components/AuthGate';
import { LeftRail } from './components/LeftRail';
import { CanvasHeader } from './components/CanvasHeader';
import { MessageStream } from './components/MessageStream';
import { ComposerDock } from './components/ComposerDock';
import { RightInspector } from './components/RightInspector';
import { CommandPalette } from './components/CommandPalette';
import { BotModal } from './components/BotModal';
import { RoomModal } from './components/RoomModal';
import { ExtensionsModal, type ExtensionsTab } from './components/ExtensionsModal';
import { UsageModal } from './components/UsageModal';

export function App() {
  const [authState, setAuthState] = useState<'checking' | 'setup' | 'locked' | 'ready'>('checking');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [bots, setBots] = useState<Bot[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [workspaceMeta, setWorkspaceMeta] = useState<BotWorkspaceMeta | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeRuns, setActiveRuns] = useState<ActiveRunInfo[]>([]);
  const [sending, setSending] = useState(false);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Hidden by default for a clean, approachable chat experience (toggle via header pill or Cmd+I)
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [botModalState, setBotModalState] = useState<{ open: boolean; bot: Bot | null }>({
    open: false,
    bot: null,
  });
  const [extensionsModal, setExtensionsModal] = useState<{
    open: boolean;
    tab: ExtensionsTab;
  }>({ open: false, tab: 'plugins-mcp' });
  const [globalPlugins, setGlobalPlugins] = useState<AgyPlugin[]>([]);
  const [pluginCatalog, setPluginCatalog] = useState<PluginCatalogItem[]>([]);
  const [pluginsAgyAvailable, setPluginsAgyAvailable] = useState(false);
  const [models, setModels] = useState<AgyModelOption[]>([]);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [usageModalOpen, setUsageModalOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [externalDraft, setExternalDraft] = useState<string | null>(null);

  const activeStreamsRef = useRef<Map<string, () => void>>(new Map());
  const activeRoomIdRef = useRef<string | null>(null);
  activeRoomIdRef.current = activeRoomId;

  const botsById = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId]
  );

  const selectedBot = useMemo(() => {
    if (selectedBotId && botsById.has(selectedBotId)) {
      return botsById.get(selectedBotId) ?? null;
    }
    if (activeRoom?.defaultBotId && botsById.has(activeRoom.defaultBotId)) {
      return botsById.get(activeRoom.defaultBotId) ?? null;
    }
    return bots[0] ?? null;
  }, [selectedBotId, botsById, activeRoom, bots]);

  const roomActiveRuns = useMemo(
    () => activeRuns.filter((r) => r.roomId === activeRoomId),
    [activeRuns, activeRoomId]
  );

  const loadWorkspace = useCallback(async () => {
    const [healthRes, botsRes, roomsRes, pluginsRes, modelsRes] = await Promise.all([
      api.getHealth(),
      api.getBots(),
      api.getRooms(),
      api.getPlugins().catch(() => null),
      api.getModels().catch(() => null),
    ]);
    setHealth(healthRes);
    setActiveRuns(healthRes.activeRuns);
    setBots(botsRes.bots);
    setRooms(roomsRes.rooms);
    if (pluginsRes) {
      setGlobalPlugins(pluginsRes.plugins);
      setPluginCatalog(pluginsRes.catalog);
      setPluginsAgyAvailable(pluginsRes.agyAvailable);
    }
    if (modelsRes) {
      setModels(modelsRes.models);
    }

    // Fetch usage asynchronously so initial paint stays instant
    void api
      .getUsage()
      .then((u) => setUsage(u))
      .catch(() => {});

    setActiveRoomId((prev) => {
      if (prev && roomsRes.rooms.some((r) => r.id === prev)) return prev;
      const hq = roomsRes.rooms.find((r) => r.id === 'room_hq');
      return hq?.id ?? roomsRes.rooms[0]?.id ?? null;
    });
  }, []);

  // Load Skills & MCP workspace metadata for the selected bot
  useEffect(() => {
    if (authState !== 'ready' || !selectedBot) {
      setWorkspaceMeta(null);
      return;
    }
    let active = true;
    void api
      .getBotWorkspace(selectedBot.id)
      .then((meta) => {
        if (active) setWorkspaceMeta(meta);
      })
      .catch(() => {
        if (active) setWorkspaceMeta(null);
      });
    return () => {
      active = false;
    };
  }, [authState, selectedBot?.id, selectedBot?.updatedAt]);

  // Auth boot check (First-User Setup -> Locked Sign-In)
  useEffect(() => {
    void api
      .getAuthStatus()
      .then((res) => {
        setCurrentUser(res.user);
        if (res.needsSetup) {
          setAuthState('setup');
        } else if (res.authRequired && !res.authenticated) {
          setAuthState('locked');
        } else {
          setAuthState('ready');
        }
      })
      .catch(() => {
        setAuthState('ready');
      });
  }, []);

  // Load workspace + poll health
  useEffect(() => {
    if (authState !== 'ready') return;
    void loadWorkspace();

    const interval = setInterval(() => {
      void api
        .getHealth()
        .then((h) => {
          setHealth(h);
          setActiveRuns(h.activeRuns);
        })
        .catch(() => {
          setHealth(null);
        });
    }, 4000);

    return () => clearInterval(interval);
  }, [authState, loadWorkspace]);

  const refreshRoomMessages = useCallback(async (roomId: string) => {
    const res = await api.getRoomMessages(roomId);
    if (activeRoomIdRef.current !== roomId) return;
    setMessages(res.messages);
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, ...res.room } : r)));
    if (res.room.defaultBotId) {
      setSelectedBotId(res.room.defaultBotId);
    }
  }, []);

  const applySseEvent = useCallback((event: TaktSseEvent) => {
    switch (event.type) {
      case 'message.created': {
        if (event.roomId !== activeRoomIdRef.current) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === event.message.id)) return prev;
          return [...prev, event.message].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
        if (event.message.botId) {
          setRooms((prev) =>
            prev.map((r) =>
              r.id === event.roomId && !r.participantBotIds.includes(event.message.botId!)
                ? { ...r, participantBotIds: [...r.participantBotIds, event.message.botId!] }
                : r
            )
          );
        }
        break;
      }

      case 'run.queued': {
        setActiveRuns((prev) =>
          prev.some((r) => r.runId === event.runId)
            ? prev
            : [
                ...prev,
                {
                  runId: event.runId,
                  roomId: event.roomId,
                  botId: event.botId,
                  messageId: event.messageId,
                  pid: null,
                  status: 'queued',
                  startedAt: event.timestamp,
                },
              ]
        );
        break;
      }

      case 'run.init': {
        setActiveRuns((prev) => {
          const exists = prev.some((r) => r.runId === event.runId);
          const nextItem: ActiveRunInfo = {
            runId: event.runId,
            roomId: event.roomId,
            botId: event.botId,
            messageId: event.messageId,
            pid: event.pid,
            status: 'running',
            startedAt: event.timestamp,
          };
          return exists
            ? prev.map((r) => (r.runId === event.runId ? nextItem : r))
            : [...prev, nextItem];
        });

        setMessages((prev) =>
          prev.map((m) => (m.id === event.messageId ? { ...m, status: 'streaming' } : m))
        );

        if (event.conversationId) {
          setRooms((prev) =>
            prev.map((room) => {
              if (room.id !== event.roomId) return room;
              const existing = room.sessions ?? [];
              const hasBot = existing.some((s) => s.botId === event.botId);
              const nextSessions = hasBot
                ? existing.map((s) =>
                    s.botId === event.botId
                      ? {
                          ...s,
                          agyConversationId: event.conversationId,
                          lastActiveAt: event.timestamp,
                        }
                      : s
                  )
                : [
                    ...existing,
                    {
                      roomId: event.roomId,
                      botId: event.botId,
                      agyConversationId: event.conversationId,
                      lastActiveAt: event.timestamp,
                    },
                  ];
              return { ...room, sessions: nextSessions };
            })
          );
        }
        break;
      }

      case 'message.delta': {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== event.messageId) return m;
            const segId = `text_${event.stepIndex ?? 0}`;
            const existingIdx = m.segments.findIndex(
              (s) => s.kind === 'text' && s.id === segId
            );
            const nextSegments =
              existingIdx !== -1
                ? m.segments.map((s, idx) =>
                    idx === existingIdx && s.kind === 'text'
                      ? { ...s, contentMd: s.contentMd + event.delta }
                      : s
                  )
                : [
                    ...m.segments,
                    {
                      id: segId,
                      kind: 'text' as const,
                      stepIndex: event.stepIndex ?? 0,
                      contentMd: event.delta,
                    },
                  ];
            const needsBreak =
              existingIdx === -1 &&
              m.contentMd.trim().length > 0 &&
              !m.contentMd.endsWith('\n\n');
            return {
              ...m,
              status: 'streaming',
              contentMd: m.contentMd + (needsBreak ? '\n\n' : '') + event.delta,
              segments: nextSegments,
            };
          })
        );
        break;
      }

      case 'thought.delta': {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.messageId
              ? { ...m, thoughts: (m.thoughts ?? '') + event.delta }
              : m
          )
        );
        break;
      }

      case 'tool.start':
      case 'tool.end': {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== event.messageId) return m;
            const exists = m.traces.some((t) => t.id === event.trace.id);
            const nextTraces = exists
              ? m.traces.map((t) => (t.id === event.trace.id ? event.trace : t))
              : [...m.traces, event.trace];
            const toolSegId = `tool_${event.trace.id}`;
            const nextSegments = m.segments.some((s) => s.id === toolSegId)
              ? m.segments
              : [
                  ...m.segments,
                  { id: toolSegId, kind: 'tool' as const, traceId: event.trace.id },
                ];
            return { ...m, status: 'streaming', traces: nextTraces, segments: nextSegments };
          })
        );
        break;
      }

      case 'run.done': {
        setActiveRuns((prev) => prev.filter((r) => r.runId !== event.runId));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.messageId
              ? {
                  ...m,
                  contentMd: event.contentMd || m.contentMd,
                  usage: event.usage ?? m.usage,
                  durationSeconds: event.durationSeconds ?? m.durationSeconds,
                  status: event.status,
                }
              : m
          )
        );
        // Refresh bots, rooms, and plugins in case @chief recruited a bot or installed skills/plugins
        void loadWorkspace();
        break;
      }

      case 'run.error': {
        setActiveRuns((prev) => prev.filter((r) => r.runId !== event.runId));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.messageId
              ? { ...m, status: 'error', errorMessage: event.error }
              : m
          )
        );
        break;
      }
    }
  }, [loadWorkspace]);

  // Load room history AND open live Room SSE stream (handles bot-to-bot handoffs in real time)
  useEffect(() => {
    if (authState !== 'ready' || !activeRoomId) return;
    void refreshRoomMessages(activeRoomId);

    const unsubscribeRoom = subscribeRoomEvents(activeRoomId, applySseEvent);
    return () => {
      unsubscribeRoom();
    };
  }, [authState, activeRoomId, refreshRoomMessages, applySseEvent]);

  // Global keyboard shortcuts (Cmd/Ctrl + K, Cmd/Ctrl + I)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      for (const close of activeStreamsRef.current.values()) {
        close();
      }
      activeStreamsRef.current.clear();
    };
  }, []);

  const handleSendMessage = async (content: string) => {
    if (!activeRoomId) return;
    setSending(true);
    try {
      const res = await api.sendMessage(activeRoomId, { content });

      setMessages((prev) => {
        const next = [...prev];
        if (!next.some((m) => m.id === res.userMessage.id)) {
          next.push(res.userMessage);
        }
        for (const run of res.runs) {
          if (!next.some((m) => m.id === run.botMessage.id)) {
            next.push(run.botMessage);
          }
        }
        return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });

      if (res.runs[0]) {
        setSelectedBotId(res.runs[0].botId);
      }

      void api.getRooms().then((r) => setRooms(r.rooms));

      // Per-run stream ensures replay of very early events if room SSE was still connecting
      for (const run of res.runs) {
        const unsub = subscribeRunStream(
          run.runId,
          (ev) => {
            // Room SSE already receives live deltas; avoid duplicating message.delta
            if (ev.type === 'message.delta' || ev.type === 'thought.delta') return;
            applySseEvent(ev);
          },
          () => {
            activeStreamsRef.current.delete(run.runId);
          }
        );
        activeStreamsRef.current.set(run.runId, unsub);
      }
    } finally {
      setSending(false);
    }
  };

  const handleCancelRun = async (runId: string) => {
    await api.cancelRun(runId);
  };

  const handleToggleAutoRelay = async (room: Room) => {
    const res = await api.updateRoom(room.id, { autoRelay: !room.autoRelay });
    if (res.room) {
      setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, ...res.room } : r)));
    }
  };

  const handleOpenBotDm = async (bot: Bot) => {
    setSelectedBotId(bot.id);
    const existingDm = rooms.find((r) => r.type === 'direct' && r.defaultBotId === bot.id);
    if (existingDm) {
      setActiveRoomId(existingDm.id);
      return;
    }
    const created = await api.createRoom({
      title: bot.handle,
      type: 'direct',
      defaultBotId: bot.id,
      participantBotIds: [bot.id],
    });
    if (created.room) {
      setRooms((prev) => [created.room, ...prev]);
      setActiveRoomId(created.room.id);
    }
  };

  const handleCreateBot = async (input: CreateBotInput) => {
    const res = await api.createBot(input);
    await loadWorkspace();
    if (res.bot) {
      setSelectedBotId(res.bot.id);
    }
  };

  const handleUpdateBot = async (botId: string, patch: UpdateBotInput) => {
    const res = await api.updateBot(botId, patch);
    if (res.bot) {
      setBots((prev) => prev.map((b) => (b.id === botId ? res.bot : b)));
    }
  };

  const handleDeleteBot = async (botId: string) => {
    await api.deleteBot(botId);
    await loadWorkspace();
  };

  const handleCreateRoom = async (input: CreateRoomInput) => {
    const res = await api.createRoom(input);
    if (res.room) {
      setRooms((prev) => [res.room, ...prev]);
      setActiveRoomId(res.room.id);
    }
  };

  const handleResetSession = async (roomId: string, botId: string) => {
    await api.resetRoomSession(roomId, botId);
    await refreshRoomMessages(roomId);
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setAuthState('locked');
  };

  if (authState === 'checking') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0A0A0A]">
        <span className="font-mono-tabular text-[12px] text-[#5C5C5C]">Connecting to Takt…</span>
      </div>
    );
  }

  if (authState === 'setup' || authState === 'locked') {
    return (
      <AuthGate
        mode={authState === 'setup' ? 'setup' : 'login'}
        onSetup={async (input) => {
          const res = await api.setupOwner(input);
          setCurrentUser(res.user);
          setAuthState('ready');
        }}
        onLogin={async (input) => {
          const res = await api.login(input);
          setCurrentUser(res.user);
          setAuthState('ready');
        }}
      />
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#0A0A0A] text-[#F4F4F4]">
      <LeftRail
        bots={bots}
        rooms={rooms}
        activeRoomId={activeRoomId}
        activeRuns={activeRuns}
        health={health}
        usage={usage}
        currentUser={currentUser}
        installedPluginsCount={globalPlugins.filter((p) => p.enabled).length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectRoom={(id) => setActiveRoomId(id)}
        onOpenBotDm={(bot) => void handleOpenBotDm(bot)}
        onOpenNewBot={() => setBotModalState({ open: true, bot: null })}
        onOpenNewRoom={() => setRoomModalOpen(true)}
        onOpenExtensions={() => setExtensionsModal({ open: true, tab: 'plugins-mcp' })}
        onOpenUsage={() => setUsageModalOpen(true)}
        onLogout={() => void handleLogout()}
        onOpenCommandPalette={() => setPaletteOpen(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-[#0A0A0A]">
        <CanvasHeader
          room={activeRoom}
          botsById={botsById}
          selectedBot={selectedBot}
          inspectorOpen={inspectorOpen}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onToggleAutoRelay={(room) => void handleToggleAutoRelay(room)}
        />

        <MessageStream
          room={activeRoom}
          messages={messages}
          botsById={botsById}
          onSelectBot={(id) => {
            setSelectedBotId(id);
            setInspectorOpen(true);
          }}
          onCancelRun={(runId) => void handleCancelRun(runId)}
          onQuickPrompt={(prompt) => setExternalDraft(prompt)}
        />

        <ComposerDock
          room={activeRoom}
          bots={bots}
          activeBot={selectedBot}
          roomActiveRuns={roomActiveRuns}
          sending={sending}
          onSend={(content) => void handleSendMessage(content)}
          onCancelRun={(runId) => void handleCancelRun(runId)}
          onOpenExtensions={() => setExtensionsModal({ open: true, tab: 'plugins-mcp' })}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          externalDraft={externalDraft}
          onClearExternalDraft={() => setExternalDraft(null)}
        />
      </main>

      <AnimatePresence initial={false}>
        {inspectorOpen && (
          <RightInspector
            bot={selectedBot}
            room={activeRoom}
            workspaceMeta={workspaceMeta}
            globalPlugins={globalPlugins}
            models={models}
            usage={usage}
            activeRuns={activeRuns}
            onCloseMobile={() => setInspectorOpen(false)}
            onEditBot={(bot) => setBotModalState({ open: true, bot })}
            onOpenExtensions={(tab) => setExtensionsModal({ open: true, tab })}
            onOpenUsage={() => setUsageModalOpen(true)}
            onQuickUpdateBot={handleUpdateBot}
            onResetSession={handleResetSession}
            onCancelRun={(runId) => void handleCancelRun(runId)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {paletteOpen && (
          <CommandPalette
            bots={bots}
            rooms={rooms}
            activeRuns={activeRuns}
            onClose={() => setPaletteOpen(false)}
            onSelectRoom={(id) => setActiveRoomId(id)}
            onOpenBotDm={(bot) => void handleOpenBotDm(bot)}
            onOpenNewBot={() => setBotModalState({ open: true, bot: null })}
            onOpenNewRoom={() => setRoomModalOpen(true)}
            onOpenPlugins={() => setExtensionsModal({ open: true, tab: 'plugins-mcp' })}
            onOpenUsage={() => setUsageModalOpen(true)}
            onToggleInspector={() => setInspectorOpen((v) => !v)}
            onCancelRun={(runId) => void handleCancelRun(runId)}
          />
        )}

        {botModalState.open && (
          <BotModal
            bot={botModalState.bot}
            models={models}
            onClose={() => setBotModalState({ open: false, bot: null })}
            onCreate={handleCreateBot}
            onUpdate={handleUpdateBot}
            onDelete={handleDeleteBot}
          />
        )}

        {usageModalOpen && (
          <UsageModal
            usage={usage}
            onClose={() => setUsageModalOpen(false)}
            onUsageChange={(next) => setUsage(next)}
          />
        )}

        {extensionsModal.open && (
          <ExtensionsModal
            bots={bots}
            initialBotId={selectedBot?.id ?? bots[0]?.id ?? null}
            initialTab={extensionsModal.tab}
            agyAvailable={pluginsAgyAvailable}
            plugins={globalPlugins}
            catalog={pluginCatalog}
            onClose={() => setExtensionsModal({ open: false, tab: 'plugins-mcp' })}
            onPluginsChange={(next) => setGlobalPlugins(next)}
            onBotWorkspaceUpdated={(botId, next) => {
              if (botId === selectedBot?.id) {
                setWorkspaceMeta(next);
              }
            }}
          />
        )}

        {roomModalOpen && (
          <RoomModal
            bots={bots}
            onClose={() => setRoomModalOpen(false)}
            onCreate={handleCreateRoom}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
