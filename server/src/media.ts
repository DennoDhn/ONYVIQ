import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Id } from '../../src/domain/types';
import { assertImageConsent, peerOf } from './chat';
import { sha256 } from './crypto';
import type { Ctx } from './ctx';
import { forbidden, invalid, notFound } from './errors';
import { assertMayWrite, type Me } from './session';
import { throttle } from './throttle';

/**
 * Private images. Built and tested, but off by default (FEATURE_PRIVATE_IMAGES) until the
 * legal and safety review is done. Clients convert every picture to JPEG before the upload.
 */
export const MAX_BYTES = 3 * 1024 * 1024;

/** Rebuilds a JPEG without any metadata (location, device, thumbnails, comments, trailing data). */
export function cleanJpeg(b: Buffer): { data: Buffer; width: number; height: number } {
  const bad = () => invalid('Nur JPEG-Bilder sind möglich.');
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) throw bad();
  const out: Buffer[] = [b.subarray(0, 2)];
  let i = 2;
  let size: { width: number; height: number } | undefined;
  for (;;) {
    if (i + 4 > b.length || b[i] !== 0xff) throw bad();
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) throw bad();
    const seg = b.subarray(i, i + 2 + len);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (len < 8) throw bad();
      size = { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    // Keep only what decoding needs: tables, frame, scan. APPn and comments are dropped.
    if ((marker >= 0xc0 && marker <= 0xcf) || [0xda, 0xdb, 0xdd].includes(marker)) out.push(seg);
    else if (!((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe)) throw bad();
    i += 2 + len;
    if (marker !== 0xda) continue;
    // Entropy-coded data runs until the next real marker.
    const start = i;
    while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1]! >= 0xd0 && b[i + 1]! <= 0xd7))) i++;
    out.push(b.subarray(start, i));
    if (i + 1 >= b.length) throw bad();
    if (b[i + 1] === 0xd9) break;
  }
  if (!size || size.width < 1 || size.height < 1 || size.width > 6000 || size.height > 6000) throw invalid('Dieses Bild ist zu groß oder beschädigt.');
  out.push(Buffer.from([0xff, 0xd9]));
  return { data: Buffer.concat(out), ...size };
}

export function assertEnabled(c: Ctx) {
  if (!c.modules.on('private-images')) throw forbidden('Private Bilder sind nicht freigeschaltet.', 'feature_off');
}

export async function upload(c: Ctx, me: Me, conversationId: Id, body: Buffer) {
  assertEnabled(c);
  assertMayWrite(me);
  const conv = await c.db.one(`select * from conversations where id = $1 and (user_a = $2 or user_b = $2) and state = 'accepted'`, [conversationId, me.id]);
  if (!conv) throw notFound('Dieses Gespräch gibt es nicht.');
  await assertImageConsent(c.db, conv, peerOf(conv, me.id));
  await throttle(c.db, `upload:${me.id}`, 40, 86_400, 'Heute hast du schon viele Bilder gesendet.');
  const img = cleanJpeg(body);
  const row = (await c.db.one('insert into media (owner_id, conversation_id, bytes, width, height, sha256) values ($1, $2, $3, $4, $5, $6) returning id', [me.id, conversationId, img.data.length, img.width, img.height, sha256(img.data)]))!;
  await mkdir(c.cfg.MEDIA_DIR, { recursive: true, mode: 0o700 });
  const file = join(c.cfg.MEDIA_DIR, row.id);
  await writeFile(`${file}.tmp`, img.data, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
  return { id: row.id as Id, width: img.width, height: img.height };
}

/** Only the two participants, only while the message exists. */
export async function download(c: Ctx, me: Me, id: Id): Promise<Buffer> {
  assertEnabled(c);
  const m = await c.db.one(
    `select m.id from media m join conversations v on v.id = m.conversation_id where m.id = $1 and m.removed_at is null and $2 in (v.user_a, v.user_b)
       and (m.owner_id = $2 or exists (select 1 from messages x where x.media_id = m.id))`,
    [id, me.id],
  );
  if (!m) throw notFound('Dieses Bild gibt es nicht.');
  return readFile(join(c.cfg.MEDIA_DIR, m.id));
}
