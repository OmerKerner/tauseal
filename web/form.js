// <tauseal-form>: the sealing form as one HTML element, for this site or any other.
// It encrypts in the browser and never uses the network. When done it fires a "sealed" event:
//
//   form.addEventListener('sealed', ({ detail: { id, record, sealed } }) => { ...store both... });
//
// `record` and `sealed` are the bytes of record.json and sealed.age. Store them unchanged.
import { MAX_WAIT_DAYS, seal } from '../src/deposit.js';

const FIELDS = `
  <label>Title<input name="title" required maxlength="300"></label>
  <label>Authors<small>Separated by semicolons. Fixed inside the seal, so nobody can claim it as theirs.</small>
    <input name="authors" required></label>
  <label>Public statement<small>Plain Lean, with <code>sorry</code> in place of the proof. Everyone can read this immediately.</small>
    <textarea name="statement" required spellcheck="false" placeholder="module&#10;public import Mathlib&#10;public section&#10;&#10;theorem my_theorem : … := sorry"></textarea></label>
  <label>Theorem names<small>Those in the statement that you prove, separated by spaces.</small>
    <input name="theorems" required spellcheck="false"></label>
  <label>Lean version<small>v4.35.0 or later. Mathlib is taken at the tag of the same name.</small>
    <input name="lean" required value="v4.37.1" spellcheck="false"></label>
  <label>Secret proof<small>Solution.lean. Best also formalization.yaml and LICENSE, which the Palomar registry needs, and notes (.md, .tex, .txt, .bib). Sealed on this device.</small>
    <input name="files" type="file" multiple required></label>
  <label>Opens on<small>Midnight UTC, at most ${MAX_WAIT_DAYS} days away. Choose the shortest wait you need. Nobody can change this later, including you.</small>
    <input name="unlock" type="date" required></label>
  <button>Seal</button>
  <p role="alert"></p>`;

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

class TauSealForm extends HTMLElement {
  connectedCallback() {
    // Created, not parsed: HTML drops a <form> written inside another, and the host's own form
    // would then submit the secret proof.
    const form = document.createElement('form');
    form.innerHTML = FIELDS; // a constant: no user data is ever inserted as HTML
    this.replaceChildren(form);
    const { unlock } = form.elements;
    [unlock.min, unlock.value, unlock.max] = [day(1), day(30), day(MAX_WAIT_DAYS)];
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      event.stopPropagation(); // the host page must not mistake this for its own form
      this.#seal(form);
    });
  }

  async #seal(form) {
    const button = form.querySelector('button');
    const alert = form.querySelector('[role=alert]');
    alert.textContent = '';
    button.disabled = true;
    try {
      const { title, authors, statement, theorems, lean, files, unlock } = form.elements;
      const unix = (text) => text.replaceAll('\r\n', '\n');
      const sealed = await seal({
        title: title.value.trim(),
        authors: authors.value.split(';').map((a) => a.trim()).filter(Boolean),
        statement: unix(statement.value).trimEnd() + '\n',
        theorems: theorems.value.split(/[\s,]+/).filter(Boolean),
        lean: lean.value.trim(),
        unlock: `${unlock.value}T00:00:00Z`,
      }, Object.fromEntries(await Promise.all([...files.files].map(async (f) => [f.name, unix(await f.text())]))));
      this.dispatchEvent(new CustomEvent('sealed', { detail: sealed, bubbles: true }));
    } catch (error) { alert.textContent = error.message; } finally { button.disabled = false; }
  }
}
customElements.define('tauseal-form', TauSealForm);
