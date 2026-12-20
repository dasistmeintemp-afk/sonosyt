// ---- tabs: Start, Suchen, Bibliothek ------------------------------------------

let currentTab = 'home';

function showTabContent(show) {
  $('home').hidden = !show || currentTab !== 'home';
  $('searchHome').hidden = !show || currentTab !== 'search';
  $('roomsTab').hidden = !show || currentTab !== 'rooms';
  $('library').hidden = !show || currentTab !== 'library';
}

const FILLED = {home: '#i-home-f', library: '#i-library-f'};
function markTab(name) {
  currentTab = name;
  document.body.dataset.tab = name;
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => {
    const on = b.dataset.tab === name;
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    const use = b.querySelector('use'), plain = '#i-' + b.dataset.tab;
    if (FILLED[b.dataset.tab]) use.setAttribute('href', on ? FILLED[b.dataset.tab] : plain);
  });
  requestAnimationFrame(paintTitleBar);
}

function selectTab(name) {
  const again = currentTab === name && view.kind === 'home';
  markTab(name);
  buzz();
  if (here() === 'results') history.back();   // popstate then shows the tab
  else showHome();
  if (!again || window.scrollY === 0) window.scrollTo(0, 0); else window.scrollTo({top: 0, behavior: 'smooth'});
  if (name === 'rooms') loadOverview();
  if (name === 'search') {
    setTimeout(() => {   // only if nothing has happened in the meantime (e.g. a search already ran)
      if (currentTab === 'search' && view.kind === 'home' && !$('q').value) $('q').focus();
    }, 60);
  }
}

document.querySelectorAll('#tabs [data-tab]').forEach((b) => { b.onclick = () => selectTab(b.dataset.tab); });
