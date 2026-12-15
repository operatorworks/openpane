import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizePup, resolvePupRange } from '../../apps/host/build/tsc/ui-pup.js';
import { pupSite, pupVersion, runPup } from '../../apps/host/build/tsc/ui-pup-process.js';

const source = JSON.parse(await readFile(new URL('./fixtures/metrics/pup-v1.json', import.meta.url), 'utf8'));
const range = { fromSeconds: 1795374001, toSeconds: 1795374061 };
const normalize = raw => normalizePup(raw, 'avg:system.cpu.user{*}', 'CPU user', range, 1795374062000);

test('qualified pup v1 retains epoch-millisecond points, unit labels, null gaps and aligned boundary buckets', () => {
  const card = normalize(source);
  assert.deepEqual(card.series[0].points, [[1795374000000, 1.25], [1795374020000, null], [1795374040000, 3.25]]);
  assert.equal(card.fromMs, 1795374001000); assert.equal(card.toMs, 1795374061000);
  assert.ok(card.series[0].points[0][0] < card.fromMs, 'a valid returned bucket can precede the fixed requested range');
  assert.equal(card.series[0].unit, '%'); assert.equal(card.series[0].points[2][1], 3.25);
});
test('pup v1 keeps distinct units and empty success without scaling or inventing zeros', () => {
  const raw = structuredClone(source), second = structuredClone(raw.series[0]);
  second.display_name = 'Memory example'; second.unit[0].name = 'byte'; second.unit[0].short_name = 'B'; raw.series.push(second);
  assert.deepEqual(normalize(raw).series.map(series => series.unit), ['%', 'B']);
  assert.deepEqual(normalize({ ...source, series: [] }).series, []);
  raw.series[0].unit = [null, null]; assert.equal(normalize(raw).series[0].unit, null);
});
test('unknown pup formats and timestamps that disagree with qualified metadata are refused', () => {
  for (const mutate of [
    raw => raw.resp_version = 2, raw => raw.res_type = 'scalar', raw => raw.status = 'error',
    raw => raw.series[0].pointlist[0][0] /= 1000,
    raw => raw.series[0].pointlist[1][0] = raw.series[0].pointlist[0][0],
    raw => raw.series[0].pointlist[0][1] = Infinity,
    raw => raw.series[0].length++, raw => raw.series[0].interval = 0,
    raw => raw.series[0].unit = 'percent', raw => raw.series[0].unit[1] = { name: 'unknown' },
    raw => raw.series = Array(9).fill(raw.series[0]),
  ]) { const raw = structuredClone(source); mutate(raw); assert.throws(() => normalize(raw)); }
  assert.throws(() => normalize({ kind: 'ok', data: source }), /schema/);
});
test('relative query bounds resolve once to whole absolute seconds', () => {
  assert.deepEqual(resolvePupRange('1h', 'now', 1795377600999), { fromSeconds: 1795374000, toSeconds: 1795377600 });
  assert.deepEqual(resolvePupRange('1795374000', '1795377600', 0), { fromSeconds: 1795374000, toSeconds: 1795377600 });
  for (const [from, to] of [['0h', 'now'], ['1.5h', 'now'], ['later', 'now'], ['20', '10'], ['0', String(Number.MAX_SAFE_INTEGER)]]) assert.throws(() => resolvePupRange(from, to, 1795377600000));
});

async function executable(t, program) {
  const directory = await mkdtemp(join(tmpdir(), 'openpane-pup-executable-')), path = join(directory, 'pup');
  await writeFile(path, `#!${process.execPath}\n${program}\n`, { mode: 0o700 });
  t.after(() => rm(directory, { recursive: true, force: true })); return { directory, path };
}
async function processId(path) {
  const value = Number(await readFile(path, 'utf8'));
  assert.ok(Number.isSafeInteger(value) && value > 0, 'fixture readiness contains a positive process ID');
  return value;
}
async function isRunning(pid) {
  try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return false; throw error; }
  if (process.platform === 'linux') {
    try {
      const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
      return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0] !== 'Z';
    } catch (error) { if (error.code === 'ENOENT' || error.code === 'ESRCH') return false; throw error; }
  }
  return true;
}
test('pup output is usable only after successful close, and failures never return authentication text', async t => {
  const good = await executable(t, `process.stdout.write(${JSON.stringify(JSON.stringify(source))});`);
  const completed = await runPup(good.path, [], { signal: new AbortController().signal });
  assert.equal(completed.kind, 'completed'); assert.deepEqual(JSON.parse(completed.stdout), source);
  const late = await executable(t, `process.stdout.write(${JSON.stringify(JSON.stringify(source))}); process.stderr.write('PRIVATE_AUTHENTICATION_MARKER'); setTimeout(() => process.exit(7), 20);`);
  const failed = await runPup(late.path, [], { signal: new AbortController().signal });
  assert.deepEqual(failed, { kind: 'failed', reason: 'pup-failed' }); assert.doesNotMatch(JSON.stringify(failed), /PRIVATE_AUTHENTICATION_MARKER/);
});
for (const [stream, size] of [['stdout', 2 * 1024 * 1024 + 1], ['stderr', 16 * 1024 + 1]]) test(`pup ${stream} exceeding its byte limit terminates without returning partial data`, async t => {
  const f = await executable(t, `process.${stream}.write(Buffer.alloc(${size}, 120)); setInterval(() => {}, 1000);`);
  assert.deepEqual(await runPup(f.path, [], { signal: new AbortController().signal }), { kind: 'failed', reason: 'pup-output-limit' });
});
test('pup timeout, cancellation, missing executable and malformed UTF-8 stay bounded failures', async t => {
  const slow = await executable(t, 'setInterval(() => {}, 1000);');
  assert.deepEqual(await runPup(slow.path, [], { signal: new AbortController().signal, timeoutMs: 500 }), { kind: 'failed', reason: 'pup-timeout' });
  assert.deepEqual(await runPup(join(slow.directory, 'missing'), [], { signal: new AbortController().signal }), { kind: 'failed', reason: 'pup-unavailable' });
  const cancelled = new AbortController(); cancelled.abort();
  assert.deepEqual(await runPup(slow.path, [], { signal: cancelled.signal }), { kind: 'failed', reason: 'cancelled' });
  const invalid = await executable(t, 'process.stdout.write(Buffer.from([255]));');
  assert.deepEqual(await runPup(invalid.path, [], { signal: new AbortController().signal }), { kind: 'failed', reason: 'invalid-response' });
});
test('cancelling a running pup drains a child that ignores the first termination signal', { timeout: 15000 }, async t => {
  const f = await executable(t, "import('node:fs').then(fs => { process.on('SIGTERM', () => {}); fs.writeFileSync(process.argv[2]+'.tmp', String(process.pid)); fs.renameSync(process.argv[2]+'.tmp',process.argv[2]); setInterval(() => {}, 1000); });");
  const ready = join(f.directory, 'ready'), controller = new AbortController(), running = runPup(f.path, [ready], { signal: controller.signal, timeoutMs: 12000 });
  const until = Date.now() + 8000;
  while (!await access(ready).then(() => true, () => false)) { if (Date.now() > until) throw new Error('Pup fixture did not start'); await new Promise(resolve => setTimeout(resolve, 20)); }
  const pid = await processId(ready); controller.abort();
  assert.deepEqual(await running, { kind: 'failed', reason: 'cancelled' });
  const stoppedBy = Date.now() + 1500;
  while (await isRunning(pid) && Date.now() < stoppedBy) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(await isRunning(pid), false, 'the cancelled Pup is no longer running');
});
test('pup version discovery accepts the qualified version line without exposing unexpected output', async t => {
  const f = await executable(t, "console.log('pup 2.0.1');");
  assert.equal(await pupVersion(f.path, new AbortController().signal), '2.0.1');
  const invalid = await executable(t, "console.log('PRIVATE_AUTHENTICATION_MARKER');");
  await assert.rejects(pupVersion(invalid.path, new AbortController().signal), error => !error.message.includes('PRIVATE_AUTHENTICATION_MARKER'));
});

test('qualified rate units retain the numerator and denominator without rescaling raw values', () => {
  const raw = structuredClone(source);
  raw.series[0].unit = [
    { family: 'bytes', id: 2, name: 'byte', plural: 'bytes', scale_factor: 1, short_name: 'B' },
    { family: 'time', id: 11, name: 'second', plural: 'seconds', scale_factor: 1, short_name: 's' },
  ];
  const card = normalize(raw);
  assert.equal(card.series[0].unit, 'B/s');
  assert.deepEqual(card.series[0].points, source.series[0].pointlist);
});
test('a raw response must match its fixed reservation query and range, allowing only interval-aligned boundary buckets', () => {
  for (const mutate of [raw => raw.query = 'another query', raw => raw.from_date += 1000, raw => raw.to_date -= 1000,
    raw => { raw.series[0].start -= 600000; raw.series[0].pointlist = raw.series[0].pointlist.map(([at, value]) => [at - 600000, value]); }]) {
    const raw = structuredClone(source); mutate(raw); assert.throws(() => normalize(raw));
  }
});

test('the independent pup guardian drains a SIGTERM-resistant child after its CLI owner is killed', { timeout: 15000 }, async t => {
  const f = await executable(t, "const fs=require('node:fs'); process.on('SIGTERM',()=>{}); fs.writeFileSync(process.argv[2]+'.tmp',String(process.pid));fs.renameSync(process.argv[2]+'.tmp',process.argv[2]); setInterval(()=>{},1000);");
  const ready = join(f.directory, 'guardian-ready');
  const module = process.env.OPENPANE_PUP_REPRO_MODULE ?? new URL('../../apps/host/build/tsc/ui-pup-process.js', import.meta.url).href;
  const owner = spawn(process.execPath, ['--input-type=module', '-e', `import {runPup} from ${JSON.stringify(module)}; await runPup(${JSON.stringify(f.path)},[${JSON.stringify(ready)}],{signal:new AbortController().signal,timeoutMs:10000});`], { stdio: 'ignore' });
  let pid;
  t.after(() => { if (owner.exitCode === null && owner.signalCode === null) owner.kill('SIGKILL'); if (pid) try { process.kill(pid, 'SIGKILL'); } catch {} });
  const until = Date.now() + 5000;
  while (!await access(ready).then(() => true, () => false)) { if (Date.now() > until) throw new Error('Supervised pup did not start'); await new Promise(resolve => setTimeout(resolve, 20)); }
  pid = await processId(ready);
  const exit = once(owner, 'exit'); owner.kill('SIGKILL'); await exit;
  const drained = Date.now() + 3500;
  while (Date.now() < drained) { if (!await isRunning(pid)) { pid = undefined; return; } await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.fail('Pup survived the death of its publishing CLI');
});
test('an expired execution grant cannot start a late pup process', async t => {
  const f = await executable(t, "require('node:fs').writeFileSync(process.argv[2],'started');");
  const ready = join(f.directory, 'late-start');
  assert.deepEqual(await runPup(f.path, [ready], { signal: new AbortController().signal, deadlineMs: Date.now() - 1 }), { kind: 'failed', reason: 'pup-timeout' });
  await assert.rejects(access(ready), { code: 'ENOENT' });
});


test('grouped metrics retain their distinct scopes beside the metric display name',()=>{
  const raw=structuredClone(source);raw.series=['host:a','host:b'].map(scope=>({...structuredClone(source.series[0]),display_name:'system.cpu.user',scope}));
  assert.deepEqual(normalize(raw).series.map(series=>series.label),['system.cpu.user {host:a}','system.cpu.user {host:b}']);
  assert.deepEqual(normalize(raw).series.map(series=>series.points),[source.series[0].pointlist,source.series[0].pointlist]);
});

for (const exitCode of [0, 7]) test(`ordinary pup exit ${exitCode} drains a helper with closed streams`, { timeout: 10000 }, async t => {
  const f = await executable(t, `const {spawn}=require('node:child_process'); const fs=require('node:fs');
    const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
    fs.writeFileSync(process.argv[2],String(child.pid)); process.stdout.write('{}'); process.exit(${exitCode});`);
  const ready = join(f.directory, 'helper'); let pid;
  t.after(() => { if (pid) try { process.kill(pid, 'SIGKILL'); } catch {} });
  const result = await runPup(f.path, [ready], { signal: new AbortController().signal });
  pid = await processId(ready);
  assert.equal(result.kind, exitCode === 0 ? 'completed' : 'failed');
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (!await isRunning(pid)) { pid = undefined; return; }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.fail('Pup helper survived a completed query attempt');
});

for (const exitCode of [0, 7]) test(`ordinary pup exit ${exitCode} drains a helper that inherited stdout`, { timeout: 5000 }, async t => {
  const f = await executable(t, `const {spawn}=require('node:child_process'); const fs=require('node:fs');
    const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:['ignore',1,2]});
    fs.writeFileSync(process.argv[2],String(child.pid)); process.stdout.write('complete result'); process.exit(${exitCode});`);
  const ready = join(f.directory, 'inherited-helper'); let pid;
  t.after(() => { if (pid) try { process.kill(pid, 'SIGKILL'); } catch {} });
  const result = await runPup(f.path, [ready], { signal: new AbortController().signal, timeoutMs: 1000 });
  pid = await processId(ready);
  assert.deepEqual(result, exitCode === 0 ? { kind: 'completed', stdout: 'complete result' } : { kind: 'failed', reason: 'pup-failed' });
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (!await isRunning(pid)) { pid = undefined; return; }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.fail('Pup helper survived a completed query attempt');
});

test('pup qualification, site discovery and queries omit unrelated provider credentials', async t => {
  const overrides = { OPENPANE_EXTENSION_CREW_TOKEN: 'PRIVATE_PROVIDER_MARKER', ANTHROPIC_API_KEY: 'PRIVATE_PROVIDER_MARKER', DD_SITE: '', DD_API_KEY: 'DATADOG_MARKER' };
  for (const [key,value] of Object.entries(overrides)) {
    const previous = process.env[key]; process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const f = await executable(t, `const fs=require('node:fs');
    fs.appendFileSync(${JSON.stringify('ENV_LOG_PLACEHOLDER')},JSON.stringify({args:process.argv.slice(2),crew:process.env.OPENPANE_EXTENSION_CREW_TOKEN,anthropic:process.env.ANTHROPIC_API_KEY,dd:process.env.DD_API_KEY})+'\\n');
    if(process.argv.includes('--version')) console.log('pup 2.0.1');
    else if(process.argv.includes('auth')) console.log(JSON.stringify({site:'us3.datadoghq.com'}));
    else console.log('{}');`);
  const log = join(f.directory, 'environment');
  await writeFile(f.path, (await readFile(f.path,'utf8')).replace('ENV_LOG_PLACEHOLDER',log));
  const signal = new AbortController().signal;
  assert.equal(await pupVersion(f.path, signal), '2.0.1');
  assert.equal(await pupSite(f.path, signal), 'us3.datadoghq.com');
  assert.equal((await runPup(f.path, ['metrics','query'], {signal,env:{...process.env}})).kind, 'completed');
  const entries = (await readFile(log,'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(entries.length,3);
  for (const entry of entries) { assert.equal(entry.crew,undefined);assert.equal(entry.anthropic,undefined);assert.equal(entry.dd,'DATADOG_MARKER'); }
});

test('pup points follow the qualified provider interval grid', () => {
  const raw = structuredClone(source);
  raw.series[0].interval = 7; raw.series[0].end = raw.series[0].pointlist.at(-1)[0];
  assert.throws(() => normalize(raw), /timestamp/);
});

test('grouped labels beyond the contract bound refuse instead of truncating series identity', () => {
  const raw = structuredClone(source);
  raw.series[0].display_name = 'a'.repeat(150); raw.series[0].scope = 'host:' + 'b'.repeat(100);
  assert.throws(() => normalize(raw), /text|label|200/i);
  assert.deepEqual(raw.series[0].pointlist, source.series[0].pointlist);
});


test('the pup deadline covers inherited output while a synchronized detached helper still holds it open', { timeout: 15000, skip: process.platform === 'win32' }, async t => {
  const f = await executable(t, `const {spawn}=require('node:child_process');
    const helper=spawn(process.execPath,['-e',${JSON.stringify(`const fs=require('node:fs');
      const prefix=process.argv[1];
      fs.writeFileSync(prefix+'.ready.tmp',String(process.pid));fs.renameSync(prefix+'.ready.tmp',prefix+'.ready');
      process.stdout.write('{}');process.send('ready');
      const close=()=>{fs.writeFileSync(prefix+'.closed','closed');process.exit(0);};
      setInterval(()=>{if(fs.existsSync(prefix+'.release'))close();},10);setTimeout(close,12000);`)},process.argv[2]],{detached:true,stdio:['ignore','inherit','inherit','ipc']});
    helper.once('message',()=>{helper.disconnect();helper.unref();process.exit(0);});`);
  const prefix = join(f.directory, 'held-output'); let pid;
  t.after(async () => {
    await writeFile(prefix+'.release', 'released').catch(() => {});
    if (pid) try { process.kill(pid, 'SIGKILL'); } catch {}
  });
  const outcome = await runPup(f.path, [prefix], { signal: new AbortController().signal, timeoutMs: 2000 });
  pid = await processId(prefix+'.ready');
  assert.deepEqual(outcome, { kind: 'failed', reason: 'pup-timeout' });
  assert.equal(await isRunning(pid), true, 'the helper is still running when the deadline ends the call');
  await assert.rejects(access(prefix+'.closed'), { code: 'ENOENT' });
  await writeFile(prefix+'.release', 'released');
  const until = Date.now()+1500;
  while (await isRunning(pid) && Date.now()<until) await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(await isRunning(pid), false); pid = undefined;
});

async function observeGuardian(t, holdLaunch = false) {
  const childProcess = (await import('node:child_process')).default;
  const { syncBuiltinESMExports } = await import('node:module');
  const originalSpawn = childProcess.spawn, announced = Promise.withResolvers();
  let guardian, launcherPid, ownership = '';
  const mock = t.mock.method(childProcess, 'spawn', (...args) => {
    const child = originalSpawn(...args);
    if (args[1]?.[0] === '-e' && args[1][1].includes('const failures')) {
      guardian = child;
      child.stdio[3]?.on('data', chunk => {
        ownership += chunk.toString('ascii');
        const match = /^(\d+)(?: \d+)?\n$/.exec(ownership);
        if (match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) > 0) launcherPid = Number(match[1]);
      });
      if (holdLaunch) {
        const write = child.stdin.write.bind(child.stdin);
        child.stdin.write = (value, ...rest) => {
          if (value === 'start') { announced.resolve(); return true; }
          return write(value, ...rest);
        };
      }
    }
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => {
    mock.mock.restore(); syncBuiltinESMExports();
    if (guardian && guardian.exitCode === null && guardian.signalCode === null) guardian.kill('SIGKILL');
    if (launcherPid) try { process.kill(-launcherPid, 'SIGKILL'); } catch {}
  });
  return { get guardian() { return guardian; }, announced: announced.promise, async drained() {
    assert.ok(Number.isSafeInteger(launcherPid) && launcherPid>0, 'the owned launcher was announced');
    const deadline=Date.now()+1500;
    while(await isRunning(launcherPid) && Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(await isRunning(launcherPid), false, 'the announced launcher is drained'); launcherPid=undefined;
  } };
}

for (const boundary of ['running', 'before-launch']) test(`guardian death at ${boundary} cannot leave an unowned Pup attempt`, { timeout: 12000, skip: process.platform === 'win32' }, async t => {
  const observed = await observeGuardian(t, boundary === 'before-launch');
  const f = await executable(t, `const fs=require('node:fs');fs.writeFileSync(process.argv[2]+'.tmp',String(process.pid));fs.renameSync(process.argv[2]+'.tmp',process.argv[2]);setTimeout(()=>process.exit(0),8000);`);
  const ready = join(f.directory, 'started'); let pupPid;
  const running = runPup(f.path, [ready], { signal: new AbortController().signal, timeoutMs: 10000 });
  if (boundary === 'running') {
    const deadline = Date.now() + 4000;
    while (!await access(ready).then(() => true, () => false)) {
      if (Date.now() > deadline) throw new Error('Pup fixture did not start');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    pupPid = await processId(ready);
  } else {
    let timer;
    try { await Promise.race([observed.announced, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Launcher ownership was not announced')), 4000); })]); }
    finally { clearTimeout(timer); }
    await assert.rejects(access(ready), { code: 'ENOENT' });
  }
  assert.ok(Number.isSafeInteger(observed.guardian?.pid) && observed.guardian.pid > 0);
  observed.guardian.kill('SIGKILL');
  assert.deepEqual(await running, { kind: 'failed', reason: 'pup-failed' });
  if (boundary === 'running') assert.equal(await isRunning(pupPid), false, 'runPup resolves only after the owned process stops');
  await observed.drained();
  if (boundary === 'before-launch') {
    await new Promise(resolve=>setTimeout(resolve,100));
    await assert.rejects(access(ready), { code: 'ENOENT' });
  } else assert.equal(await isRunning(pupPid), false, 'the owned process group is drained before retry can be offered');
});

test('cancellation lets Pup finish its bounded graceful shutdown before escalation', {timeout:10000, skip:process.platform==='win32'},async t=>{
  const observed=await observeGuardian(t), controller=new AbortController();
  const f=await executable(t,`const fs=require('node:fs'),prefix=process.argv[2];
    process.on('SIGTERM',()=>setTimeout(()=>{fs.writeFileSync(prefix+'.grace','finished');process.exit(0);},500));
    fs.writeFileSync(prefix+'.ready',String(process.pid));setTimeout(()=>process.exit(0),8000);`);
  const prefix=join(f.directory,'graceful');
  const running=runPup(f.path,[prefix],{signal:controller.signal,timeoutMs:8000});
  const deadline=Date.now()+4000;
  while(!await access(prefix+'.ready').then(()=>true,()=>false)){assert.ok(Date.now()<deadline,'Pup started');await new Promise(resolve=>setTimeout(resolve,20));}
  controller.abort();assert.deepEqual(await running,{kind:'failed',reason:'cancelled'});
  assert.equal(await readFile(prefix+'.grace','utf8'),'finished');await observed.drained();
});

for(const boundary of ['deadline','cancel'])test(`the owner bounds a stopped guardian at ${boundary}`,{timeout:10000,skip:process.platform==='win32'},async t=>{
  const observed=await observeGuardian(t),controller=new AbortController();
  const f=await executable(t,`const fs=require('node:fs');fs.writeFileSync(process.argv[2]+'.tmp',String(process.pid));fs.renameSync(process.argv[2]+'.tmp',process.argv[2]);setTimeout(()=>process.exit(0),8000);`);
  const ready=join(f.directory,'started');
  const running=runPup(f.path,[ready],{signal:controller.signal,timeoutMs:boundary==='deadline'?1200:8000});
  const deadline=Date.now()+4000;
  while(!await access(ready).then(()=>true,()=>false)){assert.ok(Date.now()<deadline,'Pup started');await new Promise(resolve=>setTimeout(resolve,20));}
  const pupPid=await processId(ready);assert.equal(observed.guardian.kill('SIGSTOP'),true,'the live guardian received the stop signal');if(boundary==='cancel')controller.abort();
  let timer;
  try{const outcome=await Promise.race([running,new Promise(resolve=>{timer=setTimeout(()=>resolve('unbounded'),4000);})]);
    assert.deepEqual(outcome,{kind:'failed',reason:boundary==='deadline'?'pup-timeout':'cancelled'});
  }finally{clearTimeout(timer);}
  await observed.drained();
  const stoppedBy=Date.now()+1500;
  while(await isRunning(pupPid) && Date.now()<stoppedBy)await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(await isRunning(pupPid),false,'the stopped guardian cannot leave its Pup running');
});

test('a suspended authorized launcher cannot start Pup after its execution deadline', { timeout: 15000, skip: process.platform === 'win32' }, async t => {
  const childProcess = (await import('node:child_process')).default;
  const { syncBuiltinESMExports } = await import('node:module');
  const f = await executable(t, "require('node:fs').writeFileSync(process.argv[2],'started');process.stdout.write('{}');");
  const stopped = join(f.directory, 'launcher-stopped'), started = join(f.directory, 'unexpected-start');
  const originalSpawn = childProcess.spawn;
  let guardian, launcherPid, ownership = '';
  const mock = t.mock.method(childProcess, 'spawn', (...args) => {
    if (args[1]?.[0] === '-e' && args[1][1].includes('const failures')) {
      const config = JSON.parse(args[1][2]);
      config.launcher = config.launcher.replace('  started = true;', `  const fs=require('node:fs');fs.writeFileSync(${JSON.stringify(stopped+'.tmp')},String(process.pid));fs.renameSync(${JSON.stringify(stopped+'.tmp')},${JSON.stringify(stopped)});process.kill(process.pid,'SIGSTOP');\n  started = true;`);
      args[1] = [...args[1].slice(0, 2), JSON.stringify(config)];
      guardian = originalSpawn(...args);
      guardian.stdio[3].on('data', chunk => {
        ownership += chunk.toString('ascii');
        const match = /^(\d+)(?: \d+)?\n$/.exec(ownership);
        if (match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) > 0) launcherPid = Number(match[1]);
      });
      return guardian;
    }
    return originalSpawn(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    mock.mock.restore(); syncBuiltinESMExports();
    if (guardian && guardian.exitCode === null && guardian.signalCode === null) guardian.kill('SIGKILL');
    if (launcherPid) try { process.kill(-launcherPid, 'SIGKILL'); } catch {}
  });
  const deadlineMs = Date.now() + 4000;
  const running = runPup(f.path, [started], { signal: new AbortController().signal, deadlineMs });
  const setupDeadline = Date.now() + 5000;
  while (!await access(stopped).then(() => true, () => false)) {
    assert.ok(Date.now() < setupDeadline, 'the authorized launcher reached its suspended start callback');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(await processId(stopped), launcherPid, 'the stopped process is the announced owned launcher');
  assert.ok(Date.now() < deadlineMs, 'the launcher stopped before execution expired');
  await new Promise(resolve => setTimeout(resolve, Math.max(0, deadlineMs + 150 - Date.now())));
  assert.ok(Date.now() < deadlineMs + 1200, 'resume stays inside the bounded termination grace');
  process.kill(launcherPid, 'SIGCONT');
  assert.deepEqual(await running, { kind: 'failed', reason: 'pup-timeout' });
  const until = Date.now() + 1500;
  while (await isRunning(launcherPid) && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(await isRunning(launcherPid), false); launcherPid = undefined;
  await assert.rejects(access(started), { code: 'ENOENT' });
});

test('group cleanup bounds pending procfs work and distinguishes unproven departure', async t => {
  const { drainKilledGroup } = await import('../../apps/host/build/tsc/ui-pup-process.js');
  const fs = (await import('node:fs/promises')).default;
  const { syncBuiltinESMExports } = await import('node:module');
  const kill = t.mock.method(process, 'kill', () => true);
  const scan = t.mock.method(fs, 'readdir', () => new Promise(() => {}));
  syncBuiltinESMExports(); t.after(() => { scan.mock.restore(); kill.mock.restore(); syncBuiltinESMExports(); });
  const started = Date.now();
  assert.equal(await drainKilledGroup(987654, 30), false);
  assert.ok(Date.now() - started < 1000, 'procfs awaits cannot exceed the cleanup budget');
});

test('unproven guardian cleanup is distinct and blocks another spawn until departure is proven', async t => {
  const childProcess = (await import('node:child_process')).default, fs = (await import('node:fs/promises')).default;
  const { EventEmitter } = await import('node:events'), { PassThrough } = await import('node:stream');
  const { syncBuiltinESMExports } = await import('node:module');
  let spawns = 0, departed = false;
  const spawn = t.mock.method(childProcess, 'spawn', () => {
    spawns++; const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() {} });
    queueMicrotask(() => { child.stdio[3].emit('data', Buffer.from('987654\n')); child.emit('close', departed ? 0 : null, departed ? null : 'SIGKILL'); });
    return child;
  });
  const kill = t.mock.method(process, 'kill', () => { if (departed) throw Object.assign(new Error('Gone'), { code: 'ESRCH' }); return true; });
  const scan = t.mock.method(fs, 'readdir', () => new Promise(() => {}));
  syncBuiltinESMExports(); t.after(() => { spawn.mock.restore(); kill.mock.restore(); scan.mock.restore(); syncBuiltinESMExports(); });
  const options = { signal: new AbortController().signal };
  assert.deepEqual(await runPup('fixture', [], options), { kind: 'failed', reason: 'pup-cleanup-pending' });
  assert.deepEqual(await runPup('fixture', [], options), { kind: 'failed', reason: 'pup-cleanup-pending' });
  assert.equal(spawns, 1);
  departed = true; assert.equal((await runPup('fixture', [], options)).kind, 'completed'); assert.equal(spawns, 2);
});

for (const code of [null, 11]) test(`guardian admission remains fenced throughout group drain (exit ${code})`, async t => {
  const childProcess = (await import('node:child_process')).default, fs = (await import('node:fs/promises')).default;
  const { EventEmitter } = await import('node:events'), { PassThrough } = await import('node:stream');
  const { syncBuiltinESMExports } = await import('node:module');
  let spawns = 0, departed = false;
  t.mock.method(childProcess, 'spawn', () => {
    spawns++; const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() {} });
    queueMicrotask(() => { child.stdio[3].emit('data', Buffer.from('987654\n')); child.emit('close', departed ? 0 : code, departed || code !== null ? null : 'SIGKILL'); }); return child;
  });
  t.mock.method(process, 'kill', () => { if (departed) throw Object.assign(new Error('Gone'), { code: 'ESRCH' }); return true; });
  t.mock.method(fs, 'readdir', () => departed ? Promise.resolve([]) : new Promise(() => {}));
  syncBuiltinESMExports();
  let settled = false;
  const first = runPup('fixture', [], { signal: new AbortController().signal }).then(result => { settled = true; return result; });
  t.after(async () => { departed = true; await first; await runPup('fixture', [], { signal: new AbortController().signal }); t.mock.restoreAll(); syncBuiltinESMExports(); });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(settled, false, 'a retryable outcome waits for proven group departure');
  const abort = new AbortController(), start = Date.now();
  const waiting = runPup('fixture', [], { signal: abort.signal }); setTimeout(() => abort.abort(), 20);
  assert.deepEqual(await waiting, { kind: 'failed', reason: 'cancelled' });
  assert.ok(Date.now() - start < 500, 'cancellation interrupts admission cleanup');
  assert.deepEqual(await runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 30 }), { kind: 'failed', reason: 'pup-timeout' });
  assert.equal(spawns, 1, 'no guardian spawns during cleanup');
  departed = true;
  assert.ok(['pup-failed', 'pup-cleanup-pending'].includes((await first).reason));
});

test('a reused Linux group leader cannot retain an old cleanup fence', async t => {
  const { drainKilledGroup } = await import('../../apps/host/build/tsc/ui-pup-process.js');
  const fs = (await import('node:fs/promises')).default, { syncBuiltinESMExports } = await import('node:module');
  t.mock.method(process, 'kill', () => true);
  t.mock.method(fs, 'readdir', async () => ['987654']);
  const fields = ['S', '1', '987654', ...Array(16).fill('0'), '200'];
  t.mock.method(fs, 'readFile', async () => '987654 (fixture) ' + fields.join(' '));
  syncBuiltinESMExports(); t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  assert.equal(await drainKilledGroup(987654, 50, '100'), true);
  assert.equal(await drainKilledGroup(987654, 50, '200'), false, 'the original live group still blocks admission');
});

test('cancelled group drain stops polling and releases its budget timer', async t => {
  const { drainKilledGroup } = await import('../../apps/host/build/tsc/ui-pup-process.js');
  const fs = (await import('node:fs/promises')).default, { syncBuiltinESMExports } = await import('node:module');
  let scans = 0;
  t.mock.method(process, 'kill', () => true);
  t.mock.method(fs, 'readdir', async () => { scans++; return ['987654']; });
  const fields = ['S', '1', '987654', ...Array(16).fill('0'), '100'];
  t.mock.method(fs, 'readFile', async () => '987654 (fixture) ' + fields.join(' '));
  syncBuiltinESMExports(); t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const abort = new AbortController();
  const drain = drainKilledGroup(987654, 1500, '100', abort.signal);
  await new Promise(resolve => setTimeout(resolve, 20)); abort.abort();
  const started = Date.now(); assert.equal(await drain, false);
  assert.ok(Date.now() - started < 200, 'abort releases the budget wait');
  const after = scans; await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(scans, after, 'no procfs polling survives cancellation');
});

for (const forced of [false, true]) test(`fallback kill rejects a reused Linux group (forced ${forced})`, async t => {
  const childProcess = (await import('node:child_process')).default;
  const fs = (await import('node:fs/promises')).default, syncFs = (await import('node:fs')).default;
  const { EventEmitter } = await import('node:events'), { PassThrough } = await import('node:stream');
  const { syncBuiltinESMExports } = await import('node:module');
  let leader = '100', child;
  const signals = [];
  const stat = () => '987654 (fixture) ' + ['S', '1', '987654', ...Array(16).fill('0'), leader].join(' ');
  t.mock.method(childProcess, 'spawn', () => {
    child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() { child.emit('close', null, 'SIGKILL'); } });
    queueMicrotask(() => child.stdio[3].emit('data', Buffer.from('987654\n'))); return child;
  });
  t.mock.method(process, 'kill', (pid, signal) => { signals.push([pid, signal]); return true; });
  t.mock.method(fs, 'readFile', async () => stat());
  t.mock.method(syncFs, 'readFileSync', () => stat());
  syncBuiltinESMExports(); t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const pending = runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 10 });
  await new Promise(resolve => setImmediate(resolve)); leader = '200';
  if (!forced) child.emit('close', null, 'SIGKILL');
  const result = await pending;
  assert.equal(result.kind, 'failed');
  assert.deepEqual(signals.filter(([, signal]) => signal === 'SIGKILL'), [], 'replacement group never receives fallback SIGKILL');
});

for (const reused of [false, true]) test(`independent guardian fences every group signal (reused ${reused})`, async () => {
  const { runInNewContext } = await import('node:vm');
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');
  const { PUP_GUARDIAN } = await import('../../apps/host/build/tsc/ui-pup-guardian.js');
  let leader = '100'; const signals = [], timers = [];
  const child = Object.assign(new EventEmitter(), { pid: 987654, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()] });
  const process = Object.assign(new EventEmitter(), { argv: ['fixture', JSON.stringify({ deadlineMs: Date.now() + 30000, args: [], stdoutBytes: 100 })], platform: 'linux', execPath: 'node', stdin: new PassThrough(), stdout: new PassThrough(), kill(pid, signal) { signals.push([pid, signal]); } });
  runInNewContext(PUP_GUARDIAN, { process, Date, JSON, String, Math, setTimeout: callback => { timers.push(callback); return timers.length; }, clearTimeout() {}, require(name) {
    if (name === 'node:child_process') return { spawn: () => child };
    if (name === 'node:fs') return { writeSync() {}, readFileSync: () => '987654 (fixture) ' + ['S', '1', '987654', ...Array(16).fill('0'), leader].join(' ') };
    throw new Error('Unexpected guardian dependency');
  } });
  if (reused) leader = '200';
  process.emit('SIGTERM'); timers.at(-1)(); child.emit('exit'); child.emit('close', 11, null);
  assert.deepEqual(signals.map(([, signal]) => signal), reused ? [] : ['SIGTERM', 'SIGKILL', 'SIGKILL', 'SIGKILL']);
});

test('guardian announces Linux leader start time synchronously so same-turn close fences reused PGIDs', async t => {
  if (process.platform !== 'linux') return;
  const { runInNewContext } = await import('node:vm');
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');
  const { PUP_GUARDIAN } = await import('../../apps/host/build/tsc/ui-pup-guardian.js');
  const announced = [];
  const vmChild = Object.assign(new EventEmitter(), { pid: 987655, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()] });
  const vmProcess = Object.assign(new EventEmitter(), { argv: ['fixture', JSON.stringify({ deadlineMs: Date.now() + 30000, args: [], stdoutBytes: 100 })], platform: 'linux', execPath: 'node', stdin: new PassThrough(), stdout: new PassThrough(), kill() {} });
  runInNewContext(PUP_GUARDIAN, { process: vmProcess, Date, JSON, String, Math, setTimeout: () => 1, clearTimeout() {}, require(name) {
    if (name === 'node:child_process') return { spawn: () => vmChild };
    if (name === 'node:fs') return { writeSync(fd, data) { announced.push([fd, data]); }, readFileSync: () => '987655 (fixture) ' + ['S', '1', '987655', ...Array(16).fill('0'), '100'].join(' ') };
    throw new Error('Unexpected guardian dependency');
  } });
  assert.deepEqual(announced, [[3, '987655 100\n']]);

  const childProcess = (await import('node:child_process')).default;
  const fs = (await import('node:fs/promises')).default, syncFs = (await import('node:fs')).default;
  const { syncBuiltinESMExports } = await import('node:module');
  const sigkills = [];
  let spawns = 0;
  const stat = start => '987655 (fixture) ' + ['S', '1', '987655', ...Array(16).fill('0'), start].join(' ');
  t.mock.method(childProcess, 'spawn', () => {
    spawns++;
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() {} });
    queueMicrotask(() => {
      if (spawns === 1) {
        child.stdio[3].emit('data', Buffer.from('987655 100\n'));
        child.emit('close', null, 'SIGKILL');
      } else {
        child.stdout.emit('data', Buffer.from('next-ok'));
        child.emit('close', 0, null);
      }
    });
    return child;
  });
  t.mock.method(process, 'kill', (pid, signal) => { if (signal === 'SIGKILL') sigkills.push([pid, signal]); return true; });
  t.mock.method(fs, 'readFile', async () => stat('200'));
  t.mock.method(syncFs, 'readFileSync', () => stat('200'));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });

  const first = await runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 200 });
  assert.deepEqual(first, { kind: 'failed', reason: 'pup-failed' });
  assert.deepEqual(sigkills, [], 'reused leader never receives fallback SIGKILL');
  const second = await runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 200 });
  assert.deepEqual(second, { kind: 'completed', stdout: 'next-ok' });
});

test('draining an earlier attempt on the same PGID cannot delete a newer attempt fence', async t => {
  if (process.platform !== 'linux') return;
  const childProcess = (await import('node:child_process')).default;
  const fs = (await import('node:fs/promises')).default, syncFs = (await import('node:fs')).default;
  const { EventEmitter } = await import('node:events'), { PassThrough } = await import('node:stream');
  const { syncBuiltinESMExports } = await import('node:module');
  let spawns = 0, phase = 'attemptA', releaseAttemptAScan;
  const attemptAScanStarted = new Promise(resolve => {
    t.mock.method(fs, 'readdir', () => {
      if (phase === 'attemptA') {
        resolve();
        return new Promise(done => { releaseAttemptAScan = () => done(['987654']); });
      }
      if (phase === 'attemptB-draining') return new Promise(() => {});
      return Promise.resolve([]);
    });
  });
  let leader = '100';
  const stat = () => '987654 (fixture) ' + ['S', '1', '987654', ...Array(16).fill('0'), leader].join(' ');
  t.mock.method(childProcess, 'spawn', () => {
    spawns++;
    if (spawns === 2) phase = 'attemptB-draining';
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() {} });
    const start = spawns === 1 ? '100' : '200';
    queueMicrotask(() => {
      child.stdio[3].emit('data', Buffer.from(`987654 ${start}\n`));
      child.emit('close', null, 'SIGKILL');
    });
    return child;
  });
  t.mock.method(process, 'kill', (_pid, signal) => {
    if (phase === 'between' && signal === 0) throw Object.assign(new Error('Gone'), { code: 'ESRCH' });
    return true;
  });
  t.mock.method(fs, 'readFile', async () => stat());
  t.mock.method(syncFs, 'readFileSync', () => stat());
  syncBuiltinESMExports();
  let attemptA, attemptB;
  t.after(async () => {
    phase = 'done'; leader = '300';
    releaseAttemptAScan?.();
    await Promise.allSettled([attemptA, attemptB]);
    await runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 200 }).catch(() => {});
    t.mock.restoreAll(); syncBuiltinESMExports();
  });

  attemptA = runPup('fixture', [], { signal: new AbortController().signal });
  await attemptAScanStarted;
  // Group 987654 ('100') departs; Attempt B clears '100' via ESRCH and spawns PGID 987654 ('200').
  phase = 'between'; leader = '200';
  attemptB = runPup('fixture', [], { signal: new AbortController().signal });
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(spawns, 2);
  phase = 'attemptB-draining';
  // Now Attempt A wakes up, observes leader '200' !== '100', and completes.
  releaseAttemptAScan();
  assert.deepEqual(await attemptA, { kind: 'failed', reason: 'pup-failed' });
  // Attempt B's fence on ('200') must still block Attempt C from spawning.
  const attemptC = await runPup('fixture', [], { signal: new AbortController().signal, timeoutMs: 40 });
  assert.equal(attemptC.kind, 'failed');
  assert.ok(['pup-timeout', 'pup-cleanup-pending'].includes(attemptC.reason));
  assert.equal(spawns, 2, 'Attempt C must not spawn while Attempt B is still draining');
});

test('aborting after a clean guardian exit while group cleanup drains cancels without returning stdout', async t => {
  const childProcess = (await import('node:child_process')).default;
  const fs = (await import('node:fs/promises')).default, syncFs = (await import('node:fs')).default;
  const { EventEmitter } = await import('node:events'), { PassThrough } = await import('node:stream');
  const { syncBuiltinESMExports } = await import('node:module');
  let releaseDrain, departed = false, started;
  const drainStarted = new Promise(resolve => {
    started = resolve;
    t.mock.method(fs, 'readdir', () => {
      if (departed) return Promise.resolve([]);
      resolve();
      return new Promise(done => { releaseDrain = () => done([]); });
    });
  });
  t.mock.method(childProcess, 'spawn', () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), stdio: [null, null, null, new PassThrough()], kill() {} });
    queueMicrotask(() => {
      child.stdio[3].emit('data', Buffer.from('987656 100\n'));
      child.stdout.emit('data', Buffer.from('complete'));
      child.emit('close', 0, null);
    });
    return child;
  });
  t.mock.method(process, 'kill', (_pid, signal) => { if (departed) throw Object.assign(new Error('Gone'), { code: 'ESRCH' }); if (signal === 0) started(); return true; });
  t.mock.method(fs, 'readFile', async () => '987656 (fixture) ' + ['S', '1', '987656', ...Array(16).fill('0'), '100'].join(' '));
  t.mock.method(syncFs, 'readFileSync', () => '987656 (fixture) ' + ['S', '1', '987656', ...Array(16).fill('0'), '100'].join(' '));
  syncBuiltinESMExports();
  t.after(() => { departed = true; releaseDrain?.(); t.mock.restoreAll(); syncBuiltinESMExports(); });

  const abort = new AbortController();
  const pending = runPup('fixture', [], { signal: abort.signal });
  await drainStarted;
  abort.abort();
  departed = true;
  releaseDrain?.();
  assert.deepEqual(await pending, { kind: 'failed', reason: 'cancelled' });
});
