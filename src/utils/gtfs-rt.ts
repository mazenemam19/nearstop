import * as pkg from 'gtfs-realtime-bindings';

type Pkg = typeof pkg;
/** CJS interop: native ESM (tsx, plain Node) puts the exports on `default`; bundlers expose them directly. */
const mod: Pkg = (pkg as Partial<Pkg>).transit_realtime ? pkg : (pkg as unknown as { default: Pkg }).default;
export const rt = mod.transit_realtime;
