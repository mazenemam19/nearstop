import { createWriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebStream } from 'node:stream/web';

export const BUILD_USER_AGENT = 'NearStop-build/0.1 (portfolio project; nightly timetable build)';

export async function fetchToFile(url: string, dest: string): Promise<{ bytes: number; lastModified: string | null; etag: string | null }> {
  await mkdir(dirname(dest), { recursive: true });
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': BUILD_USER_AGENT } });
  if (!res.ok || !res.body) throw new Error(`Download failed: ${url} answered HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as unknown as WebStream), createWriteStream(dest));
  return { bytes: (await stat(dest)).size, lastModified: res.headers.get('last-modified'), etag: res.headers.get('etag') };
}
