import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { PUP_GUARDIAN, PUP_LAUNCHER } from './ui-pup-guardian.js';
type DisplayQueryFailure = 'pup-unavailable' | 'pup-failed' | 'pup-timeout' | 'pup-output-limit' | 'invalid-response' | 'cancelled' | 'pup-cleanup-pending';
import { UiRefusal } from './ui-protocol.js';
import { record } from '@openpane/core/decode';

const PUP_EXECUTION_ENVIRONMENT = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'TMP', 'TEMP', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'APPDATA', 'LOCALAPPDATA', 'LANG', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy']);
function pupEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([name]) => PUP_EXECUTION_ENVIRONMENT.has(name) || /^(?:DD_|PUP_|LC_)/.test(name)));
}

/** SIGKILL delivery is asynchronous. Do not expose retry while the owned
 * process group is still draining after its guardian has died. Keep this
 * grace period bounded if the OS cannot complete SIGKILL delivery. */
async function scanKilledGroup(group: number, deadline: number, leaderStart: string | null, signal: AbortSignal): Promise<boolean> {
  while (!signal.aborted && Date.now() < deadline) {
    try { process.kill(process.platform === 'win32' ? group : -group, 0); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; }
    if (process.platform === 'linux') {
      try {
        if (leaderStart !== null) {
          try {
            const stat = await readFile(`/proc/${group}/stat`, 'utf8');
            const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
            // A different leader can acquire this PGID only after the old group is gone.
            if (start && start !== leaderStart) return true;
          } catch { /* Missing leader does not prove that its helpers departed. */ }
        }
        if (signal.aborted) return false;
        let liveOrUnknown = false;
        for (const pid of (await readdir('/proc')).filter(name => /^\d+$/.test(name))) {
          if (signal.aborted || Date.now() >= deadline) return false;
          try {
            const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
            const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
            if (Number(fields[2]) === group && fields[0] !== 'Z') { liveOrUnknown = true; break; }
          } catch (error) {
            if (!['ENOENT', 'ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) { liveOrUnknown = true; break; }
          }
        }
        if (!liveOrUnknown) return true;
      } catch { /* An inconclusive procfs scan cannot prove group departure. */ }
    }
    await delay(10, undefined, { signal }).catch(() => {});
  }
  return false;
}

export async function drainKilledGroup(group: number, budgetMs = 1500, leaderStart: string | null = null, signal?: AbortSignal): Promise<boolean> {
  const work = new AbortController();
  const abort = () => work.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) work.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let interrupted = () => {};
  const cancellation = new Promise<false>(resolve => {
    interrupted = () => resolve(false);
    work.signal.addEventListener('abort', interrupted, { once: true });
    if (work.signal.aborted) interrupted();
    timer = setTimeout(abort, budgetMs);
  });
  try { return await Promise.race([scanKilledGroup(group, Date.now() + budgetMs, leaderStart, work.signal), cancellation]); }
  finally { work.abort(); clearTimeout(timer); signal?.removeEventListener('abort', abort); work.signal.removeEventListener('abort', interrupted); }
}
/** Recheck immediately before each fallback signal. A missing leader can still
 * have surviving helpers; a different start time proves this group is foreign. */
function killOwnedGroup(group: number, leaderStart: string | null): void {
  if (process.platform === 'linux' && leaderStart !== null) {
    try {
      const stat = readFileSync(`/proc/${group}/stat`, 'utf8');
      const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
      if (start && start !== leaderStart) return;
    } catch { /* The original leader may have exited before its helpers. */ }
  }
  try { process.kill(process.platform === 'win32' ? group : -group, 'SIGKILL'); } catch {}
}
interface PendingGroup {
  readonly group: number;
  readonly leaderStart: string | null;
}
const pendingGroups = new Set<PendingGroup>();

export type PupProcessResult = { readonly kind: 'completed'; readonly stdout: string } | { readonly kind: 'failed'; readonly reason: DisplayQueryFailure };
export async function runPup(executable: string, args: readonly string[], options: {
  readonly signal: AbortSignal; readonly env?: NodeJS.ProcessEnv; readonly timeoutMs?: number; readonly stdoutBytes?: number; readonly deadlineMs?: number;
}): Promise<PupProcessResult> {
  if (options.signal.aborted) return { kind: 'failed', reason: 'cancelled' };
  const deadlineMs = Math.min(Date.now() + (options.timeoutMs ?? 30000), options.deadlineMs ?? Number.MAX_SAFE_INTEGER);
  for (const entry of pendingGroups) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort = () => {};
    const interruption = new Promise<'cancelled' | 'pup-timeout'>(resolve => {
      abort = () => resolve('cancelled');
      options.signal.addEventListener('abort', abort, { once: true });
      if (options.signal.aborted) abort();
      timer = setTimeout(() => resolve('pup-timeout'), Math.max(0, deadlineMs - Date.now()));
    });
    const drain = new AbortController();
    let drained: boolean | 'cancelled' | 'pup-timeout';
    try { drained = await Promise.race([drainKilledGroup(entry.group, Math.min(1500, Math.max(0, deadlineMs - Date.now())), entry.leaderStart, drain.signal), interruption]); }
    finally { drain.abort(); clearTimeout(timer); options.signal.removeEventListener('abort', abort); }
    if (options.signal.aborted) return { kind: 'failed', reason: 'cancelled' };
    if (typeof drained === 'string') return { kind: 'failed', reason: drained };
    if (Date.now() >= deadlineMs) return { kind: 'failed', reason: 'pup-timeout' };
    if (!drained) return { kind: 'failed', reason: 'pup-cleanup-pending' };
    pendingGroups.delete(entry);
  }
  if (options.signal.aborted) return { kind: 'failed', reason: 'cancelled' };
  if (Date.now() >= deadlineMs) return { kind: 'failed', reason: 'pup-timeout' };
  const stdoutBytes = options.stdoutBytes ?? 2 * 1024 * 1024;
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    let failure: DisplayQueryFailure | null = null, bytes = 0;
    const start = () => spawn(process.execPath, ['-e', PUP_GUARDIAN, JSON.stringify({ executable, args, deadlineMs, stdoutBytes, launcher: PUP_LAUNCHER })], {
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32', env: pupEnvironment(options.env ?? process.env),
    });
    let guardian: ReturnType<typeof start>;
    try { guardian = start(); } catch { resolve({ kind: 'failed', reason: 'pup-unavailable' }); return; }
    const input = guardian.stdin, output = guardian.stdout, errorOutput = guardian.stderr;
    if (!input || !output || !errorOutput) { guardian.kill('SIGKILL'); resolve({ kind: 'failed', reason: 'pup-unavailable' }); return; }
    let processGroup: number | null = null, leaderStart: string | null = null, announcement = '';
    let cancellationDeadline: ReturnType<typeof setTimeout> | undefined, forced = false;
    const terminate = () => {
      forced = true; failure ??= 'pup-timeout';
      if (processGroup !== null) {
        killOwnedGroup(processGroup, leaderStart);
      }
      guardian.kill('SIGKILL');
    };
    const executionDeadline = setTimeout(terminate, Math.max(1, deadlineMs - Date.now() + 1500));
    const stop = (reason: DisplayQueryFailure) => {
      failure ??= reason; input.end();
      cancellationDeadline ??= setTimeout(terminate, 1500);
    };
    const ownership = guardian.stdio[3];
    ownership?.on('error', () => stop('pup-unavailable'));
    ownership?.on('data', (chunk: Buffer) => {
      if (processGroup !== null) return;
      announcement += chunk.toString('ascii');
      if (announcement.length > 64) { stop('pup-unavailable'); return; }
      if (!announcement.endsWith('\n')) return;
      const match = /^(\d+)(?: (\d+))?\n$/.exec(announcement);
      const pid = match ? Number(match[1]) : NaN;
      if (!match || !Number.isSafeInteger(pid) || pid <= 0) { stop('pup-unavailable'); return; }
      let capturedStart: string | null = match[2] ?? null;
      if (process.platform === 'linux' && capturedStart === null) {
        // Capture the leader start time synchronously before exposing processGroup.
        try {
          const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
          capturedStart = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? null;
        } catch { /* Leader may already have exited; leave null. */ }
      }
      leaderStart = capturedStart;
      processGroup = pid;
      if (!failure && !forced && !options.signal.aborted && process.platform !== 'win32') input.write('start');
    });
    const abort = () => stop('cancelled');
    options.signal.addEventListener('abort', abort, { once: true });
    if (options.signal.aborted) abort();
    input.on('error', () => {});
    errorOutput.resume();
    output.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > stdoutBytes) { failure = 'pup-output-limit'; stop('pup-output-limit'); }
      else if (!failure) chunks.push(chunk);
    });
    output.on('error', () => stop('pup-failed'));
    guardian.once('error', () => { failure ??= 'pup-unavailable'; });
    guardian.once('close', async (code, killedBy) => {
      options.signal.removeEventListener('abort', abort);
      clearTimeout(executionDeadline); clearTimeout(cancellationDeadline);
      const failures: Readonly<Record<number, DisplayQueryFailure>> = { 10: 'pup-unavailable', 11: 'pup-failed', 12: 'pup-timeout', 13: 'pup-output-limit', 14: 'cancelled' };
      if (processGroup !== null) {
        const pending: PendingGroup = { group: processGroup, leaderStart };
        pendingGroups.add(pending);
        if (killedBy !== null || code === null || code !== 0 && !Object.hasOwn(failures, code)) {
          killOwnedGroup(processGroup, leaderStart);
        }
        if (!await drainKilledGroup(processGroup, 1500, leaderStart).catch(() => false)) {
          resolve({ kind: 'failed', reason: 'pup-cleanup-pending' }); return;
        }
        pendingGroups.delete(pending);
      }
      failure ??= code === 0 && killedBy === null ? (options.signal.aborted ? 'cancelled' : null) : code === null ? 'pup-failed' : failures[code] ?? 'pup-failed';
      if (failure) { resolve({ kind: 'failed', reason: failure }); return; }
      try { resolve({ kind: 'completed', stdout: new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) }); }
      catch { resolve({ kind: 'failed', reason: 'invalid-response' }); }
    });
  });
}

export async function pupVersion(executable: string, signal: AbortSignal): Promise<string> {
  const result = await runPup(executable, ['--version'], { signal, timeoutMs: 5000, stdoutBytes: 16 * 1024 });
  const version = result.kind === 'completed' ? /^pup (\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?)$/.exec(result.stdout.trim())?.[1] : undefined;
  if (!version) throw new UiRefusal('unavailable', 'Pup executable is unavailable or its version could not be qualified');
  return version;
}
export async function pupSite(executable: string, signal: AbortSignal): Promise<string> {
  const explicit = process.env.DD_SITE;
  if (explicit && /^[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]+$/.test(explicit) && explicit.length <= 253) return explicit;
  const result = await runPup(executable, ['--no-agent', '--output=json', 'auth', 'status'], { signal, timeoutMs: 5000, stdoutBytes: 16 * 1024 });
  if (result.kind === 'completed') {
    try {
      const site = record(JSON.parse(result.stdout)).site;
      if (typeof site === 'string' && site.length <= 253 && /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(site)) return site;
    } catch {}
  }
  throw new UiRefusal('unavailable', 'Could not resolve the configured Datadog site. Set DD_SITE to its full hostname.');
}
