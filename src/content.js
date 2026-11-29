import { capturePage, createFooter, detachHistory, rememberPage, restoreHistory } from './history.js';
import { isTrackerPage, readTracker, scrollViewport, viewportBounds } from './tracker.js';

const LOAD_DISTANCE = 240;
const SETTLE_TIME = 180;
const LOAD_TIMEOUT = 12_000;
const OWNED = '[data-jta-ui]';

const history = new Map();
const { footer, button, status } = createFooter(() => loadNext(true));
let route;
let current;
let viewport;
let lastTop = 0;
let pending;
let paused = false;
let frame = 0;
let scrollFrame = 0;
let manualUntil = 0;

function cancelLoad() {
  if (!pending) return;
  clearTimeout(pending.timeout);
  clearTimeout(pending.settle);
  pending = undefined;
}

function reset() {
  cancelLoad();
  current = undefined;
  viewport = undefined;
  paused = false;
  manualUntil = 0;
  detachHistory(history);
  history.clear();
  footer.remove();
}

function render(tracker) {
  const lists = history.size ? restoreHistory(tracker, history) : null;
  if (footer.parentElement !== tracker.area) tracker.area.append(footer);

  button.hidden = !tracker.next;
  button.setAttribute('aria-disabled', String(Boolean(pending)));
  const label = paused ? 'Retry loading' : 'Load next page';
  if (button.textContent !== label) button.textContent = label;

  let message = '';
  if (pending) message = 'Loading the next page…';
  else if (paused) message = 'The next page did not load. Retry or use LinkedIn’s pagination.';
  else if (!tracker.next && history.size) message = 'You’ve reached the last page.';
  if (status.textContent !== message) status.textContent = message;
  footer.hidden = !tracker.next && !message;

  const nextViewport = scrollViewport(tracker.results);
  if (viewport !== nextViewport) {
    viewport = nextViewport;
    lastTop = viewport.scrollTop;
  }
  return lists;
}

function refresh() {
  const nextRoute = isTrackerPage() ? location.pathname + location.search : '';
  if (route !== nextRoute) {
    reset();
    route = nextRoute;
  }
  if (!route) return;

  const tracker = readTracker();
  if (pending) {
    observeTransition(tracker);
    return;
  }
  if (!tracker) {
    detachHistory(history);
    footer.remove();
    return;
  }
  if (current && current.page !== tracker.page) reset();
  current = tracker;
  render(tracker);
}

function scheduleRefresh() {
  if (frame || (!route && !isTrackerPage())) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    refresh();
  });
}

function loadNext(explicit = false) {
  if (pending) return;
  const keyboardPaging = document.activeElement === button || current?.controls.querySelector(':focus-visible');
  if (!explicit && (paused || Date.now() < manualUntil || keyboardPaging)) return;
  refresh();
  const tracker = current;
  if (!tracker?.next?.isConnected || !tracker.results.isConnected || !footer.isConnected) return;
  if (getComputedStyle(tracker.next).visibility !== 'visible' || !tracker.next.getClientRects().length) return;

  // Preferences elsewhere in the tracker can also contain checked boxes.
  const selectedJob = tracker.results.querySelector(
    ':is(input[type="checkbox"]:checked, [role="checkbox"][aria-checked="true"]):not([data-jta-job] *)'
  );
  if (selectedJob || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
    if (explicit) status.textContent = 'Finish managing the selected jobs before loading the next page.';
    return;
  }

  paused = false;
  const { top } = viewportBounds(viewport);
  pending = {
    page: tracker.page,
    signature: tracker.signature,
    rows: capturePage(tracker, history),
    offset: tracker.results.getBoundingClientRect().bottom - top,
    focusLink: explicit && document.activeElement === button,
    timeout: setTimeout(onTimeout, LOAD_TIMEOUT)
  };
  render(tracker);
  tracker.next.click();
  scheduleRefresh();
}

function observeTransition(tracker) {
  const ready = tracker?.page === pending.page + 1 && tracker.signature !== pending.signature;
  const candidate = ready ? tracker.signature : undefined;
  if (candidate === pending.candidate) return;
  clearTimeout(pending.settle);
  pending.candidate = candidate;
  if (candidate) pending.settle = setTimeout(finishLoad, SETTLE_TIME);
}

function finishLoad() {
  if (!pending) return;
  if (!isTrackerPage() || location.pathname + location.search !== route) {
    refresh();
    return;
  }

  const tracker = readTracker();
  const load = pending;
  if (tracker?.page !== load.page + 1 || tracker.signature !== load.candidate) {
    load.candidate = undefined;
    observeTransition(tracker);
    return;
  }

  cancelLoad();
  rememberPage(history, load.rows, new Set(tracker.links.map(({ id }) => id)));

  current = tracker;
  const lists = render(tracker);
  const firstRows = lists ? [...lists.values()].map(rows => rows.values().next().value) : [];
  const firstVisibleRow = firstRows.find(row => row.getClientRects().length);
  const { top } = viewportBounds(viewport);
  const boundary = (firstVisibleRow ?? tracker.results).getBoundingClientRect().top;
  viewport.scrollBy({ top: boundary - top - load.offset, behavior: 'instant' });
  lastTop = viewport.scrollTop;

  if (load.focusLink && (document.activeElement === button || document.activeElement === document.body)) {
    tracker.links.find(({ link }) => link.getClientRects().length)?.link.focus();
  }
}

function onTimeout() {
  cancelLoad();
  refresh();
  if (!current || !footer.isConnected) return;
  paused = true;
  render(current);
}

document.addEventListener('scroll', event => {
  if (!viewport || pending || scrollFrame) return;
  if (event.target !== viewport && !(event.target === document && viewport === document.scrollingElement)) return;

  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    if (!viewport || pending || !footer.isConnected) return;

    const top = viewport.scrollTop;
    const isScrollingDown = top > lastTop;
    lastTop = top;
    if (!isScrollingDown || paused || button.hidden) return;

    const bounds = viewportBounds(viewport);
    const end = footer.getBoundingClientRect();
    if (end.top <= bounds.bottom + LOAD_DISTANCE && end.bottom >= bounds.top) loadNext();
  });
}, { capture: true, passive: true });

document.addEventListener('click', event => {
  if (!event.isTrusted || !(event.target instanceof Element)) return;
  if (!current?.controls.parentElement?.contains(event.target)) return;
  if (!event.target.closest('button, [role="button"], [role="option"]')) return;

  reset();
  manualUntil = Date.now() + 1_000;
  scheduleRefresh();
}, { capture: true });

const observer = new MutationObserver(records => {
  if (records.some(record => !record.target.closest?.(OWNED))) scheduleRefresh();
});
observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['aria-current', 'aria-disabled', 'data-testid', 'disabled', 'href', 'hidden']
});
window.addEventListener('popstate', scheduleRefresh);
window.addEventListener('pageshow', scheduleRefresh);
window.navigation?.addEventListener('currententrychange', scheduleRefresh);
refresh();
