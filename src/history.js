import { JOB_LINK } from './tracker.js';

const ACTIONS = 'a, button, input, label, textarea, select, summary, [contenteditable], [tabindex], [role="button"], [role="checkbox"], [role="menuitem"]';
const ID_REFERENCES = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls'];
let nextId = 0;

function nativeChildren(element) {
  return [...element.children].filter(child => !child.hasAttribute('data-jta-job'));
}

function listPath(list, results) {
  const path = [];
  for (let element = list; element !== results; element = element.parentElement) {
    path.unshift(nativeChildren(element.parentElement).indexOf(element));
  }
  return path.join('/');
}

function rowLists({ results, links }, history) {
  // Job Tracker renders the same jobs in independent desktop and compact lists.
  // Remember each list's location so even a one-row last page resolves correctly.
  const knownLists = new Set([...history.keys()].map(path =>
    path === '' ? results : path.split('/').reduce((node, index) => node && nativeChildren(node)[Number(index)], results)
  ));
  const linkCounts = new Map();
  for (const { link } of links) {
    for (let node = link; node !== results; node = node.parentElement) {
      linkCounts.set(node, (linkCounts.get(node) ?? 0) + 1);
    }
  }

  const lists = new Map();
  for (const { id, link } of links) {
    let row = link;
    while (row.parentElement !== results && !knownLists.has(row.parentElement) &&
           linkCounts.get(row.parentElement) === 1) {
      row = row.parentElement;
    }

    const path = listPath(row.parentElement, results);
    if (!lists.has(path)) lists.set(path, new Map());
    lists.get(path).set(id, row);
  }
  return lists;
}

function retainRow(row, id) {
  const copy = row.cloneNode(true);
  const link = copy.matches(JOB_LINK) ? copy : copy.querySelector(JOB_LINK);
  copy.dataset.jtaJob = id;
  copy.dataset.jtaUi = 'job';

  // Leave the site's layout and styling in place. Actions that rely on the
  // original page's application state stay inert on a retained row.
  for (const action of copy.querySelectorAll(ACTIONS)) {
    if (action !== link && !action.contains(link) && !link.contains(action)) {
      action.setAttribute('inert', '');
    }
  }

  const ids = new Map();
  for (const element of [copy, ...copy.querySelectorAll('[id]')]) {
    if (!element.id) continue;
    const id = `jta-retained-${++nextId}`;
    ids.set(element.id, id);
    element.id = id;
  }
  for (const element of [copy, ...copy.querySelectorAll('*')]) {
    element.removeAttribute('componentkey');
    for (const attr of [...element.attributes]) {
      if (attr.name.startsWith('on')) element.removeAttribute(attr.name);
      if (ID_REFERENCES.includes(attr.name)) {
        element.setAttribute(attr.name, attr.value.split(/\s+/).map(id => ids.get(id) ?? id).join(' '));
      }
      if ((attr.name === 'href' || attr.name === 'xlink:href') && ids.has(attr.value.slice(1)) && attr.value.startsWith('#')) {
        element.setAttribute(attr.name, '#' + ids.get(attr.value.slice(1)));
      }
    }
  }
  for (const embedded of copy.querySelectorAll('script, iframe, object, embed')) embedded.remove();

  link.href = `/jobs/view/${id}/`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return copy;
}

function retainList(rows) {
  const source = [...rows.values()];
  const retained = new Map([...rows].map(([id, row]) => [id, retainRow(row, id)]));
  if (source.length < 2) return retained;

  // Once the former last row becomes an interior row, it needs the same
  // separator as the other rows. Reuse the native classes so the theme applies.
  const last = source.at(-1);
  const interior = source.slice(0, -1);
  const separator = getComputedStyle(interior.at(-1)).borderBlockEndWidth;
  if (separator === '0px' || getComputedStyle(last).borderBlockEndWidth !== '0px') return retained;

  const sharedClasses = [...interior[0].classList].filter(name => interior.every(row => row.classList.contains(name)));
  if ([...last.classList].every(name => sharedClasses.includes(name))) {
    [...retained.values()].at(-1).classList.add(...sharedClasses);
  }
  return retained;
}

export function capturePage(tracker, history) {
  return new Map([...rowLists(tracker, history)].map(([path, rows]) => [path, retainList(rows)]));
}

export function rememberPage(history, page, incoming) {
  for (const [path, rows] of history) {
    for (const id of incoming) {
      rows.get(id)?.remove();
      rows.delete(id);
    }
    if (!rows.size) history.delete(path);
  }

  for (const [path, newRows] of page) {
    const rows = history.get(path) ?? new Map();
    for (const [id, row] of newRows) {
      if (!incoming.has(id) && !rows.has(id)) rows.set(id, row);
    }
    if (rows.size) history.set(path, rows);
  }
}

export function detachHistory(history) {
  for (const rows of history.values()) {
    for (const row of rows.values()) row.remove();
  }
}

export function restoreHistory(tracker, history) {
  const lists = rowLists(tracker, history);
  for (const [path, rows] of history) {
    let next = lists.get(path)?.values().next().value;
    if (!next) {
      for (const row of rows.values()) row.remove();
      continue;
    }

    // Reattach the retained rows when LinkedIn replaces the native list.
    for (const row of [...rows.values()].reverse()) {
      if (row.nextElementSibling !== next) next.before(row);
      next = row;
    }
  }
  return lists;
}

export function createFooter(load) {
  const footer = document.createElement('div');
  footer.dataset.jtaUi = 'footer';

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Load next page';
  button.addEventListener('click', load);

  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  footer.append(button, status);
  return { footer, button, status };
}
