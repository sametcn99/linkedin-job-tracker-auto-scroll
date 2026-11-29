const listMarkup = checkedPreference => `
  <main id="workspace">
    <div id="tracker">
      <div id="layout">
        ${checkedPreference ? '<aside><label><input type="checkbox" checked> Show archived jobs</label></aside>' : ''}
        <div id="results"><div id="columns"></div><div></div></div>
        <div id="pagination">
          <div><button type="button">25 per page</button></div>
          <div>
            <button type="button" id="previous">Previous</button>
            <ul data-testid="pagination-controls-list"></ul>
            <button type="button" id="next">Forward</button>
          </div>
        </div>
      </div>
    </div>
  </main>
`;

export function fixture({ nested = false, duplicate = false, stalled = false, checkedPreference = false } = {}) {
  return `<!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <style>
        body { margin: 0; font: 16px system-ui; }
        main { width: 760px; max-width: 100%; margin: auto; }
        #tracker { ${nested ? 'height: 470px; overflow-y: auto;' : ''} }
        #columns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .native-job { border: 1px solid gray; min-height: 150px; }
        #pagination, #pagination > div, #pagination ul { display: flex; gap: 8px; }
        #pagination ul { padding: 0; list-style: none; }
      </style>
    </head>
    <body>
      ${listMarkup(checkedPreference)}
      <script>
        const nested = ${nested};
        const duplicate = ${duplicate};
        let stalled = ${stalled};
        let page = 0;
        let clicks = 0;
        let generation = 0;
        const previous = document.querySelector('#previous');
        const next = document.querySelector('#next');
        const pages = document.querySelector('[data-testid="pagination-controls-list"]');
        const results = document.querySelector('#results');
        const tracker = document.querySelector('#tracker');

        function renderPagination() {
          previous.dataset.testid = 'pagination-controls-prev-button-' + (page === 0 ? 'hidden' : 'visible');
          next.dataset.testid = 'pagination-controls-next-button-' + (page === 2 ? 'hidden' : 'visible');
          previous.hidden = page === 0;
          next.hidden = page === 2;
          pages.replaceChildren();
          for (let number = 0; number < 3; number++) {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.dataset.testid = 'pagination-indicator-' + number;
            button.setAttribute('aria-current', page === number);
            button.setAttribute('aria-label', 'Page ' + (number + 1));
            button.textContent = number + 1;
            button.onclick = () => changePage(number);
            item.append(button);
            pages.append(item);
          }
        }

        function renderRows() {
          const columns = [document.createElement('div'), document.createElement('div')];
          const stageOffset = location.search === '?stage=saved' ? 1000 : 0;
          for (let row = 0; row < 20; row++) {
            const id = 100 + stageOffset + (duplicate && page > 0 && row === 0 ? 0 : 20 * page + row);
            const card = document.createElement('article');
            card.className = 'native-job';
            card.innerHTML =
              '<label><input type="checkbox"> Select job</label>' +
              '<div><a href="/jobs/view/' + id + '/?trackingId=fixture"><div><p>Engineer ' + id +
              '</p><p>Example Company</p><p>Remote</p></div></a></div>';
            columns[Math.floor(row / 10)].append(card);
          }
          results.querySelector('#columns').replaceChildren(...columns);
        }

        function changePage(number) {
          if (stalled || number < 0 || number > 2) return;
          const revision = ++generation;
          page = number;
          renderPagination();
          (nested ? tracker : document.scrollingElement).scrollTop = 0;
          setTimeout(() => { if (revision === generation) renderRows(); }, 250);
        }

        next.onclick = () => { clicks++; changePage(page + 1); };
        previous.onclick = () => changePage(page - 1);
        window.fixture = {
          unstall: () => { stalled = false; },
          clicks: () => clicks,
          stage: name => {
            ++generation;
            history.pushState({}, '', '/jobs-tracker/?stage=' + name);
            page = 0;
            renderPagination();
            renderRows();
          },
          leave: () => {
            history.pushState({}, '', '/feed/');
            document.body.replaceChildren();
          }
        };
        renderPagination();
        renderRows();
      </script>
    </body>
  </html>`;
}
