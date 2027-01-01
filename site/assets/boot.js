// Before the first paint: where the drawn site will come, the written page is not shown first.
(() => {
  try {
    if (new URLSearchParams(location.search).has('plain') || sessionStorage.getItem('suite.plain') || !document.createElement('canvas').getContext('webgl2')) return;
    const html = document.documentElement;
    html.classList.add('drawing');
    setTimeout(() => html.classList.remove('drawing'), 30000); // something is stuck: better the written page than nothing
  } catch { /* the written page stays */ }
})();
