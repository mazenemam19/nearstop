import { StringDecoder } from 'node:string_decoder';

/** Header name -> column index. */
export type Columns = Record<string, number>;

function quoteCount(s: string): number {
  let n = 0;
  for (let i = s.indexOf('"'); i !== -1; i = s.indexOf('"', i + 1)) n++;
  return n;
}

export function splitCsvLine(line: string): string[] {
  if (line.indexOf('"') === -1) return line.split(',');
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Streams a CSV (GTFS) file row by row without building objects, so a 1 GB stop_times.txt stays cheap.
 * Handles a BOM, CRLF, quoted commas and quoted line breaks. Returns the number of data rows.
 */
export async function streamCsv(input: AsyncIterable<Buffer | string>, onRow: (fields: string[], col: Columns) => void): Promise<number> {
  const dec = new StringDecoder('utf8');
  const st = { col: null as Columns | null, rows: 0, pending: '', carry: '', first: true };

  const handle = (raw: string) => {
    let line = raw;
    if (st.pending) {
      line = `${st.pending}\n${raw}`;
      st.pending = '';
    }
    if (quoteCount(line) % 2 === 1) {
      st.pending = line;
      return;
    }
    if (line === '') return;
    const f = splitCsvLine(line);
    if (!st.col) {
      st.col = {};
      f.forEach((h, i) => {
        st.col![h.trim()] = i;
      });
      return;
    }
    st.rows++;
    onRow(f, st.col);
  };

  const feed = (text: string) => {
    st.carry += text;
    if (st.first && st.carry.length) {
      if (st.carry.charCodeAt(0) === 0xfeff) st.carry = st.carry.slice(1);
      st.first = false;
    }
    let start = 0;
    let nl: number;
    while ((nl = st.carry.indexOf('\n', start)) !== -1) {
      let line = st.carry.slice(start, nl);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      handle(line);
      start = nl + 1;
    }
    st.carry = st.carry.slice(start);
  };

  for await (const chunk of input) feed(typeof chunk === 'string' ? chunk : dec.write(chunk));
  feed(dec.end());
  if (st.carry) handle(st.carry.endsWith('\r') ? st.carry.slice(0, -1) : st.carry);
  return st.rows;
}
