const PAGINATION = '[data-testid="pagination-controls-list"]';
const INDICATOR = 'button[data-testid^="pagination-indicator-"]';
const NEXT = 'button[data-testid="pagination-controls-next-button-visible"]';
const JOB_LINK = 'a[href*="/jobs/view/"]:not([data-jta-job-link])';
const LINKEDIN = 'https://www.linkedin.com';

export function isTrackerPage() {
  return location.origin === LINKEDIN && /^\/jobs-tracker\/?$/.test(location.pathname);
}

export function readTracker() {
  const main = document.querySelector('main#workspace') ?? document.querySelector('main, [role="main"]');
  const pages = main?.querySelector(PAGINATION);
  const controls = pages?.parentElement;
  const indicator = pages?.querySelector(`${INDICATOR}[aria-current="true"], ${INDICATOR}[aria-current="page"]`);
  const page = Number(indicator?.getAttribute('data-testid').match(/^pagination-indicator-(\d+)$/)?.[1]);
  if (!controls || !Number.isInteger(page)) return null;

  // The first common ancestor contains the native results and pagination as siblings.
  let results = controls;
  while (results.parentElement && main.contains(results.parentElement)) {
    const area = results.parentElement;
    const jobBranch = [...area.children].find(child => child !== results && child.querySelector(JOB_LINK));
    if (jobBranch) {
      const links = [...jobBranch.querySelectorAll(JOB_LINK)].flatMap(link => {
        const href = link.getAttribute('href');
        if (!URL.canParse(href, LINKEDIN)) return [];
        const url = new URL(href, LINKEDIN);
        const id = url.pathname.match(/^\/jobs\/view\/(\d+)\/?$/)?.[1];
        return url.origin === LINKEDIN && id && link.textContent.trim() ? [{ id, link }] : [];
      });
      if (!links.length) return null;

      const next = controls.querySelector(NEXT);
      return {
        area,
        results: jobBranch,
        controls,
        page,
        links,
        signature: JSON.stringify([...new Set(links.map(({ id }) => id))]),
        next: next && !next.matches(':disabled, [aria-disabled="true"], [hidden]') ? next : null
      };
    }
    results = area;
  }
  return null;
}

export function collectJobs(tracker) {
  const jobs = new Map();
  for (const { id, link } of tracker.links) {
    if (jobs.has(id)) continue;

    const lines = [...link.querySelectorAll('p')].map(p => p.textContent.trim()).filter(Boolean);
    const [title = link.textContent.trim(), ...details] = lines;
    jobs.set(id, { id, title, details });
  }
  return jobs;
}

export function scrollViewport(element) {
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) {
      return parent;
    }
  }
  return document.scrollingElement;
}

export function viewportBounds(viewport) {
  if (viewport === document.scrollingElement) return { top: 0, bottom: document.documentElement.clientHeight };
  const top = viewport.getBoundingClientRect().top + viewport.clientTop;
  return { top, bottom: top + viewport.clientHeight };
}
