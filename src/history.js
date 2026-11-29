export function createHistory() {
  const history = document.createElement('div');
  history.dataset.jtaUi = 'history';
  return history;
}

export function appendPage(history, page, jobs) {
  const list = document.createElement('ul');
  list.className = 'jta-jobs';
  list.setAttribute('aria-label', `Jobs from page ${page + 1}`);

  for (const { id, title, details } of jobs.values()) {
    const item = document.createElement('li');
    item.dataset.jtaJob = id;

    const link = document.createElement('a');
    link.dataset.jtaJobLink = '';
    link.href = `/jobs/view/${id}/`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = title;
    item.append(link);

    for (const line of details) {
      const detail = document.createElement('p');
      detail.textContent = line;
      item.append(detail);
    }
    list.append(item);
  }

  history.append(list);
  return list;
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
