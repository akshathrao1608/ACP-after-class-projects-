// Chess — original flat vector piece set (SVG strings), crisp at any size.
window.ChessPieces = (() => {
  'use strict';
  const BASE = '<rect x="10.5" y="34" width="24" height="5.5" rx="2"/><rect x="13" y="31.5" width="19" height="3.5" rx="1.2"/>';
  const SHAPES = {
    P: `<circle cx="22.5" cy="12.5" r="5"/><path d="M19 18h7l1.5 3h-10z"/><path d="M15.5 31.5c0-6 3-9.5 7-10.5 4 1 7 4.5 7 10.5z"/>${BASE}`,
    R: `<path d="M13 9h4v3h3V9h5v3h3V9h4v6l-2.5 2.5v13h-14v-13L13 15z"/><path d="M15.5 17.5h14" class="d"/>${BASE}`,
    N: `<path d="M14 31.5c0-4 1.5-6.5 4.5-8.5-2 .5-4.5 0-6.5-1.5-1.3-1-1.3-3 0-4.5l7.5-6.5 1-4.5 2.8 3c6.5 1.3 10.2 7 10.2 14.5v8z"/><circle cx="20.8" cy="14.2" r="1.3" class="e"/><path d="M28 13.5c1.8 3 2.6 7 2.2 12" class="d"/>${BASE}`,
    B: `<circle cx="22.5" cy="8.5" r="2.6"/><path d="M16 31.5c-2-6 0-13 6.5-20 6.5 7 8.5 14 6.5 20z"/><path d="M22.5 15.5v7M19 19h7" class="d"/>${BASE}`,
    Q: `<path d="M12 31.5L9.5 14.5l6.5 9 2-12.5 4.5 11.5 4.5-11.5 2 12.5 6.5-9-2.5 17z"/><circle cx="9.5" cy="13" r="2.2"/><circle cx="18" cy="9.5" r="2.2"/><circle cx="27" cy="9.5" r="2.2"/><circle cx="35.5" cy="13" r="2.2"/><path d="M14 27.5h17" class="d"/>${BASE}`,
    K: `<path d="M21.2 4h2.6v4h3.4v2.6h-3.4v5h-2.6v-5h-3.4V8h3.4z"/><path d="M13 31.5c-1.5-8 2.5-14.5 9.5-15 7 .5 11 7 9.5 15z"/><path d="M15 27.5h15" class="d"/>${BASE}`,
  };
  const cache = {};
  function svg(type, color) {
    const k = type + color;
    if (cache[k]) return cache[k];
    const white = color === 'w';
    const fill = white ? '#fbfaf6' : '#2d2f36', stroke = white ? '#25262b' : '#0d0e12', detail = white ? '#25262b' : '#d8dae3';
    cache[k] = `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <style>.d{fill:none;stroke:${detail};stroke-width:1.3}.e{fill:${detail};stroke:none}</style>
      <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${SHAPES[type]}</g></svg>`;
    return cache[k];
  }
  return { svg };
})();
