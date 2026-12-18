declare module 'pako' {
  export class Inflate {
    constructor(options: { chunkSize: number; windowBits: 15 });
    onData: (chunk: Uint8Array) => void;
    push(input: Uint8Array, last: boolean): boolean;
    err: number;
    ended: boolean;
    strm: { total_in: number };
  }
}
declare module 'pngjs/browser.js' {
  export const PNG: { sync: { read(bytes: Uint8Array, options: { checkCRC: boolean }): { width: number; height: number; data: Uint8Array } } };
}
