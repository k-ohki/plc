// 24x24の線画アイコン。回路記号はラダーの描き方とそろえる
const contact = extra => `<path d="M1 12h6M17 12h6M7 5v14M17 5v14"/>${extra}`;
const P = {
  select: '<path d="M6 3l12 10-6 .7L9 20z"/>',
  A: contact(''), B: contact('<path d="M4 20L20 4"/>'),
  P: contact('<path d="M12 18V7M9.5 10L12 7l2.500 3"/>'), F: contact('<path d="M12 6v11M9.500 14l2.500 3 2.500-3"/>'),
  wire: '<path d="M2 12h20"/>', vl: '<path d="M2 6h20M8 6v12h14"/><circle cx="8" cy="6" r="1.500"/>',
  out: '<circle cx="12" cy="12" r="6.500"/><path d="M1 12h4.500M18.500 12H23"/>',
  del: '<path d="M9 19h11M4 14l9-9 6 6-8 8H8z"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10"/>', redo: '<path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  book: '<path d="M4 5a3 3 0 013-2h13v15H7a3 3 0 00-3 2zM4 20V5M7 22h13v-4"/>',
  parts: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7"/>',
  check: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-6"/>',
  ai: '<path d="M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.5 18.5h5"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', reset: '<path d="M4 12a8 8 0 108-8H8M8 1L5 4l3 3"/>',
  down: '<path d="M6 9l6 6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>',
  moveUp: '<path d="M12 20V5M6 11l6-6 6 6"/>', moveDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  rowAdd: '<path d="M4 6h16M4 11h16M12 15v7M8.500 18.5h7"/>', copy: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>',
  star: '<path d="M12 3l2.800 6 6.200.700-4.600 4.400 1.200 6.400L12 17.300 6.400 20.500l1.200-6.400L3 9.700 9.200 9z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  monitor: '<path d="M3 17h4V7h5v10h4v-6h5"/>',
  pencil: '<path d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4"/>', eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4l12 8-12 8z"/>', step: '<path d="M6 5l9 7-9 7zM18 5v14"/>',
  send: '<path d="M4 12l17-8-6 17-3-7z"/>',
};
export const icon = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`;
