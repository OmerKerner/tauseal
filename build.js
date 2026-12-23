// Builds the static site into dist/. Each page becomes one self-contained HTML file whose
// content security policy admits only its own script, by hash. The bundles are not minified,
// so what the browser runs can be read. Same source, same lockfile: same bytes.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { RELAYS } from './src/drand.js';

const { repository } = JSON.parse(await readFile('package.json', 'utf8'));
const sha256 = (text) => createHash('sha256').update(text).digest('base64');

async function bundle(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8',
    legalComments: 'inline', define: { REPOSITORY: JSON.stringify(repository) },
  });
  return outputFiles[0].text.replaceAll('</script', '<\\/script');
}

async function page(name, connect) {
  const script = `\n${await bundle(`web/${name}.js`)}`;
  const style = `\n${await readFile('web/style.css', 'utf8')}`;
  const policy = `default-src 'none'; script-src 'sha256-${sha256(script)}'; style-src 'sha256-${sha256(style)}'; ` +
    `connect-src ${connect}; base-uri 'none'; form-action 'none'`;
  const html = (await readFile(`web/${name}.html`, 'utf8'))
    .replace('<!--CSP-->', () => `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="no-referrer">`)
    .replace('<!--STYLE-->', () => `<style>${style}</style>`)
    .replace('<!--SCRIPT-->', () => `<script type="module">${script}</script>`);
  await writeFile(`dist/${name}.html`, html);
  console.log(`${createHash('sha256').update(html).digest('hex')}  dist/${name}.html`);
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist/deposits', { recursive: true });
await page('seal', "'none'"); // the page that sees secrets has no network access
await page('index', ["'self'", ...RELAYS].join(' '));
await writeFile('dist/tauseal-form.js', await bundle('web/form.js')); // for embedding elsewhere

const index = [];
for (const entry of await readdir('deposits', { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = `deposits/${entry.name}`;
  const { outcome, verdict = null } = JSON.parse(await readFile(`${dir}/outcome.json`, 'utf8').catch(() => '{}'));
  await cp(dir, `dist/${dir}`, { recursive: true });
  index.push({ id: entry.name, verdict: outcome === 'unopenable' ? outcome : verdict });
}
await writeFile('dist/deposits/index.json', JSON.stringify(index));
