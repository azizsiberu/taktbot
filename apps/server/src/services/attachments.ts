import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import type { AttachmentKind, MessageAttachment } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { roomAttachments, type RoomAttachmentRow } from '../db/schema.js';
import { getMimeTypeForFile } from './workspace.js';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus']);

export function classifyAttachmentKind(mimeType: string, fileName: string): AttachmentKind {
  const mime = mimeType.toLowerCase();
  const ext = path.extname(fileName).toLowerCase();
  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) return 'image';
  if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) return 'audio';
  if (mime === 'application/pdf' || ext === '.pdf') return 'pdf';
  return 'file';
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || 'file').replace(/[\\/:*?"<>|\0\r\n]+/g, '_').trim();
  const cleaned = base.replace(/\s+/g, '-');
  return cleaned.slice(0, 120) || 'file';
}

export function mapAttachmentRow(row: RoomAttachmentRow): MessageAttachment {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    kind: (row.kind as AttachmentKind) || 'file',
    url: `/api/rooms/${encodeURIComponent(row.roomId)}/attachments/${encodeURIComponent(row.id)}`,
  };
}

export function saveRoomAttachment(
  db: TaktDb,
  dataDir: string,
  roomId: string,
  input: { name: string; mimeType?: string; buffer: Buffer }
): MessageAttachment {
  if (input.buffer.byteLength === 0) {
    throw new Error('File lampiran kosong');
  }
  if (input.buffer.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Ukuran file maksimal ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB`);
  }

  const id = `att_${crypto.randomUUID().slice(0, 10)}`;
  const safeName = sanitizeFileName(input.name);
  const guessedMime = getMimeTypeForFile(safeName);
  const mimeType =
    input.mimeType && input.mimeType !== 'application/octet-stream'
      ? input.mimeType
      : guessedMime;
  const kind = classifyAttachmentKind(mimeType, safeName);

  const safeRoomSeg = roomId.replace(/[^A-Za-z0-9_.-]/g, '_');
  const uploadDir = path.resolve(dataDir, 'uploads', safeRoomSeg);
  fs.mkdirSync(uploadDir, { recursive: true });

  const diskName = `${id}-${safeName}`;
  const diskPath = path.join(uploadDir, diskName);
  fs.writeFileSync(diskPath, input.buffer);

  const now = new Date().toISOString();
  db.insert(roomAttachments)
    .values({
      id,
      roomId,
      name: safeName,
      mimeType,
      sizeBytes: input.buffer.byteLength,
      kind,
      diskPath,
      createdAt: now,
    })
    .run();

  return {
    id,
    name: safeName,
    mimeType,
    sizeBytes: input.buffer.byteLength,
    kind,
    url: `/api/rooms/${encodeURIComponent(roomId)}/attachments/${encodeURIComponent(id)}`,
  };
}

export function getRoomAttachment(
  db: TaktDb,
  roomId: string,
  attachmentId: string
): RoomAttachmentRow | null {
  return (
    db
      .select()
      .from(roomAttachments)
      .where(and(eq(roomAttachments.roomId, roomId), eq(roomAttachments.id, attachmentId)))
      .get() ?? null
  );
}

export function resolveRoomAttachments(
  db: TaktDb,
  roomId: string,
  attachmentIds: string[]
): { attachments: MessageAttachment[]; rows: RoomAttachmentRow[] } {
  const uniqueIds = Array.from(new Set(attachmentIds.filter(Boolean))).slice(
    0,
    MAX_ATTACHMENTS_PER_MESSAGE
  );
  if (uniqueIds.length === 0) {
    return { attachments: [], rows: [] };
  }

  const foundRows = db
    .select()
    .from(roomAttachments)
    .where(and(eq(roomAttachments.roomId, roomId), inArray(roomAttachments.id, uniqueIds)))
    .all();

  const byId = new Map(foundRows.map((row) => [row.id, row]));
  const orderedRows = uniqueIds
    .map((id) => byId.get(id))
    .filter((row): row is RoomAttachmentRow => Boolean(row));

  return {
    rows: orderedRows,
    attachments: orderedRows.map(mapAttachmentRow),
  };
}

export interface StagedBotAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  workspaceRelPath: string;
}

/**
 * Copies user-attached files into `<botCwd>/workspace/uploads/` so even bots
 * restricted by `allowNonWorkspaceAccess: false` can inspect images, PDFs,
 * audio/video, or code attachments directly inside their own workspace.
 */
export function stageAttachmentsForBot(
  botCwd: string,
  rows: RoomAttachmentRow[]
): StagedBotAttachment[] {
  if (rows.length === 0) return [];
  const uploadsDir = path.join(botCwd, 'workspace', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const staged: StagedBotAttachment[] = [];
  for (const row of rows) {
    if (!fs.existsSync(row.diskPath)) continue;
    const targetName = `${row.id}-${sanitizeFileName(row.name)}`;
    const destPath = path.join(uploadsDir, targetName);
    try {
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(row.diskPath, destPath);
      }
      staged.push({
        name: row.name,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        kind: (row.kind as AttachmentKind) || 'file',
        workspaceRelPath: `workspace/uploads/${targetName}`,
      });
    } catch {
      // skip unreadable attachment rather than failing dispatch
    }
  }
  return staged;
}

/**
 * Serves a local file with optional HTTP Range support so inline `<video>` and `<audio>`
 * embeds seek smoothly across browsers.
 */
export function serveFileWithRange(opts: {
  filePath: string;
  fileName: string;
  mimeType: string;
  rangeHeader?: string | null;
  forceDownload?: boolean;
}): Response {
  const stat = fs.statSync(opts.filePath);
  const total = stat.size;
  const safeName = opts.fileName.replace(/["\r\n]/g, '_');
  const disposition = `${opts.forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`;

  const rangeHeader = opts.rangeHeader?.trim();
  if (rangeHeader && rangeHeader.startsWith('bytes=') && !opts.forceDownload) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
      if (!match[1] && match[2]) {
        const suffixLen = Number.parseInt(match[2], 10);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
        end = Math.min(end, total - 1);
        const chunkLen = end - start + 1;
        const fd = fs.openSync(opts.filePath, 'r');
        try {
          const buf = Buffer.alloc(chunkLen);
          fs.readSync(fd, buf, 0, chunkLen, start);
          return new Response(buf, {
            status: 206,
            headers: {
              'Content-Type': opts.mimeType,
              'Content-Length': String(chunkLen),
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'X-Content-Type-Options': 'nosniff',
              'Content-Disposition': disposition,
            },
          });
        } finally {
          fs.closeSync(fd);
        }
      }
    }
  }

  const data = fs.readFileSync(opts.filePath);
  return new Response(data, {
    status: 200,
    headers: {
      'Content-Type': opts.mimeType,
      'Content-Length': String(total),
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': disposition,
    },
  });
}
