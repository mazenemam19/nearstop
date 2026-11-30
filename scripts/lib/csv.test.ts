import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { splitCsvLine, streamCsv } from './csv';

const rows = async (chunks: string[]) => {
  const out: string[][] = [];
  const n = await streamCsv(Readable.from(chunks.map((c) => Buffer.from(c))), (f) => out.push(f));
  return { out, n };
};

describe('streamCsv', () => {
  it('handles BOM, CRLF, header mapping and a missing final newline', async () => {
    const seen: Record<string, string>[] = [];
    await streamCsv(Readable.from([Buffer.from('\uFEFFa,b\r\n1,2\r\n3,4')]), (f, c) => seen.push({ a: f[c.a!]!, b: f[c.b!]! }));
    expect(seen).toEqual([{ a: '1', b: '2' }, { a: '3', b: '4' }]);
  });
  it('handles quoted commas, escaped quotes and quoted line breaks across chunk borders', async () => {
    const { out, n } = await rows(['id,name\n1,"Erlangen, Süd"\n2,"say ""hi"""\n3,"two\nlines"\n4,x']);
    expect(n).toBe(4);
    expect(out.map((r) => r[1])).toEqual(['Erlangen, Süd', 'say "hi"', 'two\nlines', 'x']);
  });
  it('does not break a multi-byte character split between chunks', async () => {
    const buf = Buffer.from('id,name\n1,Fürth\n');
    const seen: string[] = [];
    await streamCsv(Readable.from([buf.subarray(0, 13), buf.subarray(13)]), (f) => seen.push(f[1]!));
    expect(seen).toEqual(['Fürth']);
  });
  it('splits plain and quoted lines', () => {
    expect(splitCsvLine('a,,c')).toEqual(['a', '', 'c']);
    expect(splitCsvLine('"a,b",c')).toEqual(['a,b', 'c']);
  });
});
