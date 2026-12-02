import { Hono } from 'hono';
import type { JobManager } from '../services/jobs.js';

export function createJobsRoutes(deps: { jobManager: JobManager }): Hono {
  const app = new Hono();

  app.get('/room/:roomId', (c) => {
    const roomId = c.req.param('roomId');
    const activeOnly = c.req.query('active') === '1' || c.req.query('active') === 'true';
    const jobs = deps.jobManager.listJobsForRoom(roomId, { activeOnly });
    return c.json({ jobs });
  });

  app.post('/', async (c) => {
    const body = await c.req.json<{
      roomId?: string;
      botId?: string;
      label?: string;
      command?: string;
      cwd?: string;
    }>().catch(() => null);

    if (!body?.roomId || !body.botId || !body.command?.trim()) {
      return c.json({ error: 'roomId, botId, dan command wajib diisi' }, 400);
    }

    try {
      const job = deps.jobManager.startJob({
        roomId: body.roomId,
        botId: body.botId,
        label: body.label?.trim() || body.command.trim().slice(0, 60),
        command: body.command,
        cwd: body.cwd,
      });
      return c.json({ job }, 201);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal menjalankan background job' },
        400
      );
    }
  });

  app.get('/:id', (c) => {
    const id = c.req.param('id');
    const job = deps.jobManager.getJob(id);
    if (!job) return c.json({ error: 'Background job tidak ditemukan' }, 404);
    const tail = Number(c.req.query('tail') ?? 60);
    const logs = deps.jobManager.readJobLogs(id, Number.isFinite(tail) && tail > 0 ? tail : 60);
    return c.json({ job, logs });
  });

  app.get('/:id/logs', (c) => {
    const id = c.req.param('id');
    const job = deps.jobManager.getJob(id);
    if (!job) return c.json({ error: 'Background job tidak ditemukan' }, 404);
    const tail = Number(c.req.query('tail') ?? 120);
    const logs = deps.jobManager.readJobLogs(id, Number.isFinite(tail) && tail > 0 ? tail : 120);
    return c.json({ job, logs });
  });

  app.post('/:id/followup', async (c) => {
    const id = c.req.param('id');
    const body = await c.req.json<{ note?: string }>().catch(() => null);
    if (!body?.note?.trim()) {
      return c.json({ error: 'note wajib diisi' }, 400);
    }
    try {
      const job = deps.jobManager.appendFollowUpNote(id, body.note);
      return c.json({ job });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal menyimpan catatan revisi' },
        404
      );
    }
  });

  app.post('/:id/cancel', (c) => {
    const id = c.req.param('id');
    const job = deps.jobManager.cancelJob(id);
    if (!job) return c.json({ error: 'Background job tidak ditemukan' }, 404);
    return c.json({ job });
  });

  return app;
}
