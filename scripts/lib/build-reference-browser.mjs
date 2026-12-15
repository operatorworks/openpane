import { build } from 'vite';
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { constants } from 'node:fs';
import { open, mkdir, lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artifactHash, artifactSigningBytes, sha256, verifyShellAssets, verifyShellRelease } from '@openpane/shell';
import { desktopConfig } from '../../apps/desktop/vite.config.mjs';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const desktop = join(root, 'apps/desktop');
const within = (parent, child) => child === parent || child.startsWith(parent + sep);
const mimeTypes = { js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', json: 'application/json' };

/** Owner build input only. The gateway never imports this module. */
export async function resolveReleaseKeyDirectory(input, outputDirectory) {
  const directory = resolve(input ?? process.env.OPENPANE_RELEASE_KEY_DIR ?? join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'openpane', 'release-signing'));
  if (within(root, directory) || within(resolve(outputDirectory), directory)) throw new Error('Release signing storage must be outside source and output');
  // Validate every existing path component before creating anything through it.
  for (let path = directory;; path = dirname(path)) {
    try { const stat = await lstat(path); if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Unsafe release signing directory'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (dirname(path) === path) break;
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await lstat(directory);
  if (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) throw new Error('Release signing directory must be owner-only');
  const actual = await realpath(directory);
  if (within(await realpath(root), actual) || within(resolve(outputDirectory), actual)) throw new Error('Release signing directory overlaps build inputs or outputs');
  return actual;
}

async function readKey(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0 || stat.size > 4096) throw new Error('Unsafe release signing key');
    return await file.readFile('utf8');
  } finally { await file.close(); }
}
async function createKey(path, bytes) {
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
}
async function releaseSigner(directory) {
  const privatePath = join(directory, 'release-private.pem'), publicPath = join(directory, 'release-public.pem');
  let privateBytes;
  try { privateBytes = await readKey(privatePath); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A partial or mismatched key pair requires owner repair, never rotation.
    try { await lstat(publicPath); throw new Error('Incomplete release signing identity'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const pair = generateKeyPairSync('ed25519');
    await createKey(privatePath, pair.privateKey.export({ format: 'pem', type: 'pkcs8' }));
    await createKey(publicPath, pair.publicKey.export({ format: 'pem', type: 'spki' }));
    const parent = await open(directory, constants.O_RDONLY); try { await parent.sync(); } finally { await parent.close(); }
    privateBytes = await readKey(privatePath);
  }
  const privateKey = createPrivateKey(privateBytes), publicKey = createPublicKey(await readKey(publicPath));
  if (privateKey.asymmetricKeyType !== 'ed25519' || publicKey.asymmetricKeyType !== 'ed25519' || !createPublicKey(privateKey).equals(publicKey)) throw new Error('Release signing identity mismatch');
  return { privateKey, publicHex: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex') };
}

async function resourceInventory(directory) {
  const resources = [];
  async function walk(path) {
    for (const item of await readdir(path, { withFileTypes: true })) {
      const absolute = join(path, item.name);
      if (item.isDirectory()) { await walk(absolute); continue; }
      if (!item.isFile()) throw new Error('Fixed shell resources must be regular files');
      const name = relative(directory, absolute).split(sep).join('/');
      if (name === 'release.json' || name === 'release-public.json') continue;
      const mime = mimeTypes[name.split('.').at(-1)];
      if (!mime) throw new Error('Unsupported fixed shell resource type');
      resources.push({ path: name, mime, kind: 'file', redirected: false, bytes: await readFile(absolute) });
    }
  }
  await walk(directory);
  return resources.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

export async function checkReferenceBrowser(outDir) {
  const directory = join(outDir, 'browser-shell');
  const { releasePublicKey } = JSON.parse(await readFile(join(directory, 'release-public.json'), 'utf8'));
  const release = verifyShellRelease(JSON.parse(await readFile(join(directory, 'release.json'), 'utf8')), releasePublicKey);
  verifyShellAssets(release.artifact, await resourceInventory(directory));
  const html = await readFile(join(outDir, 'browser.html'), 'utf8');
  if (release.artifact.entry !== 'app.js' || !/<script\b[^>]*\bsrc="\.\/browser-shell\/app\.js"/u.test(html)) throw new Error('Browser page does not load the signed fixed entry');
  if (!html.includes('browser-shell/browser.css')) throw new Error('Browser page does not load the signed fixed stylesheet');
  return release;
}

/** Two isolated executable graphs; neither shares chunks with the other. */
export async function buildReferenceBrowser({ plan, outDir, releaseKeyDirectory }) {
  const directory = await resolveReleaseKeyDirectory(releaseKeyDirectory, outDir);
  const signer = await releaseSigner(directory);
  const config = desktopConfig('browser', plan);
  const outputs = [];
  for (const [entry, namespace] of [['browser.html', 'browser-shell'], ['index.html', 'preview']]) {
    const result = await build({ ...config, configFile: false, mode: 'browser', root: desktop,
      build: { ...config.build, outDir, emptyOutDir: entry === 'browser.html', rollupOptions: {
        input: join(desktop, entry), output: { inlineDynamicImports: true, entryFileNames: `${namespace}/app.js`, assetFileNames: `${namespace}/[name][extname]` },
      } } });
    for (const item of Array.isArray(result) ? result : [result]) outputs.push(...item.output);
  }
  const resources = await resourceInventory(join(outDir, 'browser-shell'));
  const artifact = { version: 1, entry: 'app.js', assets: resources.map(({ path, mime, bytes }) => ({ path, mime, bytes: bytes.length, sha256: sha256(bytes) })),
    libraryPinDigest: sha256(await readFile(join(root, 'package-lock.json'))), bridgeAbi: 1 };
  verifyShellAssets(artifact, resources);
  const release = { artifact, artifactHash: artifactHash(artifact), signature: sign(null, artifactSigningBytes(artifact), signer.privateKey).toString('hex') };
  verifyShellRelease(release, signer.publicHex);
  await writeFile(join(outDir, 'browser-shell/release.json'), JSON.stringify(release) + '\n');
  await writeFile(join(outDir, 'browser-shell/release-public.json'), JSON.stringify({ releasePublicKey: signer.publicHex }) + '\n');
  await checkReferenceBrowser(outDir);
  return outputs;
}
