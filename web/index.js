// The archive page: lists deposits, and opens those whose time has come in the reader's browser.
// The server is not trusted. All text from deposits is inserted as text, never as HTML.
import { idOf, open, readRecord, roundOf } from '../src/deposit.js';
import { fetchBeacon } from '../src/drand.js';

const el = (tag, className, ...children) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};
const bytes = async (url) => {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
  return new Uint8Array(await reply.arrayBuffer());
};

// `verdict` is what this archive recorded on opening: "verified", "rejected",
// "unopenable", "undecided" or null.
async function show({ id, verdict }) {
  const record = await bytes(`deposits/${id}/record.json`);
  const { publicPart: r, problems } = readRecord(record);
  if (idOf(record) !== id) problems.unshift('the folder name does not match the record');
  if (problems.length) return el('article', 'deposit', el('p', 'state rejected', `Invalid deposit ${id}: ${problems[0]}`));

  const ready = Date.parse(r.unlock) <= Date.now();
  const when = new Date(r.unlock).toLocaleString('en', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
  const state = {
    verified: `Verified: opened on ${when} UTC, and Lean accepts the proof`,
    rejected: `Rejected: opened on ${when} UTC, but Lean does not accept it as a proof`,
    undecided: `Open since ${when} UTC. Lean could not complete its check, so there is no verdict`,
    unopenable: `Unopenable: the time came on ${when} UTC, but the file holds no valid deposit`,
  }[verdict] ?? (ready ? `Open since ${when} UTC, not yet judged by Lean` : `Sealed until ${when} UTC. Unverified: this is a claim`);

  const article = el('article', 'deposit',
    el('h2', '', r.title), el('p', 'soft', r.authors.join(', ')), el('p', `state ${verdict ?? ''}`, state),
    el('pre', '', r.statement), el('p', 'soft id', `Claims a proof of: ${r.theorems.join(', ')} · Lean ${r.lean} · ${id}`));
  if (ready) {
    const button = el('button', '', 'Open it in this browser');
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Opening…';
      try {
        const { reason, files } = await open(record, await bytes(`deposits/${id}/sealed.age`), await fetchBeacon(roundOf(r)));
        button.replaceWith(...(reason ? [el('p', 'state rejected', `Unopenable: ${reason}`)]
          : Object.entries(files).flatMap(([name, text]) => [el('h3', '', name), el('pre', '', text)])));
      } catch (error) {
        button.disabled = false;
        button.textContent = `Try again (${error.message})`;
      }
    });
    article.append(button);
  }
  return article;
}

document.getElementById('source').href = REPOSITORY;
document.getElementById('explain').href = `${REPOSITORY}/blob/main/EXPLAINER.md`;
document.getElementById('trust').href = `${REPOSITORY}/blob/main/SECURITY.md`;
const list = document.getElementById('deposits');
try {
  const index = JSON.parse(new TextDecoder().decode(await bytes('deposits/index.json')));
  const shown = await Promise.all(index.map((d) => show(d).catch((e) => el('p', 'state', `${d.id}: ${e.message}`))));
  list.replaceChildren(...(shown.length ? shown : [el('p', 'soft', 'No deposits yet.')]));
} catch (error) { list.textContent = `The archive could not be loaded: ${error.message}`; }
