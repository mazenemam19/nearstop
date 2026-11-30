import type { Readable } from 'node:stream';
import * as yauzl from 'yauzl';

export interface Zip {
  has(name: string): boolean;
  /** Streams one file of the archive by its base name (folders inside the zip are ignored). */
  open(name: string): Promise<Readable>;
  close(): void;
}

export function openZip(path: string): Promise<Zip> {
  return new Promise((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false }, (err, zf) => {
      if (err || !zf) return reject(err ?? new Error(`Cannot open ${path}`));
      const entries = new Map<string, yauzl.Entry>();
      zf.on('error', reject);
      zf.on('entry', (e: yauzl.Entry) => {
        if (!e.fileName.endsWith('/')) entries.set(e.fileName.split('/').pop() as string, e);
        zf.readEntry();
      });
      zf.on('end', () =>
        resolve({
          has: (n) => entries.has(n),
          open: (n) =>
            new Promise((res, rej) => {
              const e = entries.get(n);
              if (!e) return rej(new Error(`${n} is not in ${path}`));
              zf.openReadStream(e, (er, s) => (er || !s ? rej(er ?? new Error(`Cannot read ${n}`)) : res(s)));
            }),
          close: () => zf.close(),
        }),
      );
      zf.readEntry();
    });
  });
}
