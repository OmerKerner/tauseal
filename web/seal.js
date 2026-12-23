// The sealing page: offers the two files made by <tauseal-form> as downloads.
import './form.js';

// A new attempt hides the previous result, so that nobody publishes files from an earlier one.
document.addEventListener('submit', () => { document.getElementById('done').hidden = true; }, true);

document.addEventListener('sealed', ({ detail: { id, record, sealed } }) => {
  const get = (name) => document.getElementById(name);
  const link = (name, bytes) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = a.textContent = name;
    return a;
  };
  get('folder').textContent = `deposits/${id}/`;
  get('files').replaceChildren(link('record.json', record), ' · ', link('sealed.age', sealed));
  get('publish').href = `${REPOSITORY}/upload/main/deposits/${id}`;
  get('done').hidden = false;
  get('done').scrollIntoView();
});
