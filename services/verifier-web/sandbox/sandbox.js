// /sandbox/: the reference page's steps 1.1–3.3, plus the citizen list for 1.1.
// Static text comes from [data-i18n] (setupLang); the citizen rows are built
// with textContent only. The list and the demo password are shown in plain text
// on purpose: synthetic citizens, and the route is off unless the deployment
// sets SANDBOX_PUBLIC_CITIZENS=true.

import { t } from '/verifier/i18n.js';
import { setupLang, el, node } from '/try/common.js';
import { loadCitizens } from './citizens.js';

let data; // undefined while loading, null when unavailable — declared before setupLang runs render()
const lang = setupLang(render);

function expected(l, over) {
  return node('td', over ? 'yes' : '', t(l, over ? 'sandbox.expect.approved' : 'sandbox.expect.denied'));
}

function render() {
  const l = lang();
  document.title = t(l, 'sandbox.title');
  el('lang').setAttribute('aria-label', t(l, 'lang.label'));
  el('citizens-status').textContent =
    data === undefined ? t(l, 'sandbox.citizensLoading') : data === null ? t(l, 'sandbox.citizensUnavailable') : '';
  el('citizens').hidden = !data;
  if (!data) return;
  el('demo-password').textContent = data.demoPassword ?? '';
  el('citizen-rows').replaceChildren(
    ...data.citizens.map((c) => {
      const tr = node('tr');
      const user = node('td');
      user.append(node('code', '', c.username));
      tr.append(
        node('td', '', c.name),
        node('td', '', c.dateOfBirth),
        node('td', '', String(c.age)),
        expected(l, c.ageOver16),
        expected(l, c.ageOver18),
        user,
      );
      return tr;
    }),
  );
}

loadCitizens().then((d) => {
  data = d;
  render();
});
