// One stroke-icon set for the whole app (Lucide-style, 24-unit grid).
import { html } from '../vendor.js';

const P = {
  home: ['M3 10.5 12 3l9 7.5', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
  calendar: ['M16 2.5v4M8 2.5v4M3 10h18'],
  meals: ['M7 3v18', 'M4.5 3v5a2.5 2.5 0 0 0 5 0V3', 'M17.5 21V3c-2 0-3.5 2.5-3.5 6v4h3.5'],
  chores: ['M3 6.5l2 2 3.5-3.5M3 15.5l2 2 3.5-3.5M12 7h9M12 16h9'],
  fitness: ['M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11'],
  devices: ['M9 18h6M10 21h4', 'M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z'],
  plus: ['M12 5v14M5 12h14'],
  close: ['M6 6l12 12M18 6L6 18'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  chevronDown: ['M6 9l6 6 6-6'],
  chevronRight: ['M9 5l7 7-7 7'],
  back: ['M15 5l-7 7 7 7'],
  cart: ['M2.5 3.5h3l2.4 11.5h11l2-8H6.6'],
  note: ['M5 3.5h14v11l-5 5H5z', 'M14 19.5v-5h5'],
  refresh: ['M20 11a8 8 0 0 0-14.3-4.9L4 8', 'M4 3.5V8h4.5', 'M4 13a8 8 0 0 0 14.3 4.9L20 16', 'M20 20.5V16h-4.5'],
  cloudOff: ['M3 3l18 18', 'M8.5 7.6A5 5 0 0 1 16.8 10a3.5 3.5 0 0 1 3 5.6', 'M17 19H8a4 4 0 0 1-1.3-7.8'],
  gear: ['M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z', 'M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z'],
  key: ['M15.5 7.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 'M10.3 9.7 3 17v4h4v-2h2v-2h2l1.5-1.5'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  search: ['M16.2 16.2L21 21'],
  star: ['M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z'],
  timer: ['M12 9.5V14l2.5 1.5M9.5 2.5h5'],
  sun: ['M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'],
  partly: ['M8 2.5v1.5M2.5 8H4M4.1 4.1l1.1 1.1M11.9 4.1l-1.1 1.1M5 10.6A4 4 0 1 1 11.6 6.5', 'M9 20h8.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.3 13 3.5 3.5 0 0 0 9 20z'],
  cloud: ['M7 18.5h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 10.7a4 4 0 0 0 1 7.8z'],
  fog: ['M7 14.5h10a3.8 3.8 0 0 0 .5-7.5A6 6 0 0 0 6 7.2a3.8 3.8 0 0 0 1 7.3z', 'M5 18h14M8 21h8'],
  rain: ['M7 14.5h10a3.8 3.8 0 0 0 .5-7.5A6 6 0 0 0 6 7.2a3.8 3.8 0 0 0 1 7.3z', 'M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3'],
  snow: ['M7 14.5h10a3.8 3.8 0 0 0 .5-7.5A6 6 0 0 0 6 7.2a3.8 3.8 0 0 0 1 7.3z', 'M8 18.5h.01M12 18.5h.01M16 18.5h.01M10 21.5h.01M14 21.5h.01'],
  storm: ['M7 14.5h10a3.8 3.8 0 0 0 .5-7.5A6 6 0 0 0 6 7.2a3.8 3.8 0 0 0 1 7.3z', 'M12.5 14.5l-2.5 4h4l-2.5 3.5'],
  pin: ['M12 21.5c4.5-4.5 7-8 7-11.5a7 7 0 1 0-14 0c0 3.5 2.5 7 7 11.5z'],
  play: ['M7.5 4.5v15l12-7.5z'],
  pause: ['M8.5 5v14M15.5 5v14'],
  dice: ['M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01'],
  edit: ['M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z', 'M14.5 7.5l3 3'],
  trash: ['M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5'],
  flame: ['M12 21c3.9 0 6.5-2.6 6.5-6.2 0-3.6-2.6-5.6-3.6-8.8-1.6 1.2-2.4 3-2.4 4.6-1.3-.8-2-2.3-2-3.9C8 8.6 5.5 11.4 5.5 14.8 5.5 18.4 8.1 21 12 21z'],
  minus: ['M5 12h14'],
  more: ['M5 12h.01M12 12h.01M19 12h.01'],
  lock: ['M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11'],
  unlock: ['M7.5 11V7.5a4.5 4.5 0 0 1 8.7-1.6'],
  power: ['M12 3v8', 'M7 6.3a8 8 0 1 0 10 0'],
  plug: ['M9 3v5M15 3v5', 'M6 8h12v3a6 6 0 0 1-12 0z', 'M12 17v4'],
  tv: ['M8 21h8'],
  fridge: ['M6 10h12M9 6v1.5M9 13v3'],
  washer: ['M7 6.5h.01M10 6.5h.01'],
  thermostat: ['M14 14.5V5a2 2 0 0 0-4 0v9.5a4 4 0 1 0 4 0z', 'M12 9v8.5'],
  camera: ['M4 8h3.5L9 5.5h6L16.5 8H20v11H4z'],
  garage: ['M3 20V9l9-5 9 5v11', 'M7 20v-8h10v8M7 16h10'],
  door: ['M6 21V3.5h12V21M3.5 21h17M14.5 12h.01'],
  motion: ['M8 16a5.5 5.5 0 0 1 0-8M16 8a5.5 5.5 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14'],
  drop: ['M12 3c3.5 4.2 6 7.3 6 10.5a6 6 0 0 1-12 0C6 10.3 8.5 7.2 12 3z'],
  external: ['M14 4h6v6M20 4l-9 9', 'M18 14v6H4V6h6'],
  hammer: ['M13.5 7.5L4.5 16.5a2.1 2.1 0 0 0 3 3l9-9', 'M10.5 5.5l3-2.5 7.5 7.5-2.5 3z'],
  sparkle: ['M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.4 2.4M15.3 15.3l2.4 2.4M6.3 17.7l2.4-2.4M15.3 8.7l2.4-2.4']
};

const EXTRA = {
  lock: html`<rect x="5" y="11" width="14" height="9.5" rx="2.5"></rect>`,
  unlock: html`<rect x="5" y="11" width="14" height="9.5" rx="2.5"></rect>`,
  tv: html`<rect x="3" y="4.5" width="18" height="12.5" rx="2"></rect>`,
  fridge: html`<rect x="6" y="2.5" width="12" height="19" rx="2"></rect>`,
  washer: html`<rect x="4" y="3" width="16" height="18" rx="2"></rect><circle cx="12" cy="14" r="4"></circle>`,
  camera: html`<circle cx="12" cy="13" r="3.2"></circle>`,
  motion: html`<circle cx="12" cy="12" r="1.5"></circle>`,
  pin: html`<circle cx="12" cy="10" r="2.5"></circle>`,
  search: html`<circle cx="10.5" cy="10.5" r="7"></circle>`,
  timer: html`<circle cx="12" cy="14" r="7.5"></circle>`,
  sun: html`<circle cx="12" cy="12" r="4"></circle>`,
  dice: html`<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"></rect>`,
  calendar: html`<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"></rect>`,
  cart: html`<circle cx="9" cy="20" r="1.4"></circle><circle cx="18" cy="20" r="1.4"></circle>`
};

/** <${Icon} name="home" size="var(--icon)" /> — decorative unless a label is given. */
export function Icon(props) {
  const size = props.size || 'var(--icon)';
  const paths = P[props.name] || [];
  const label = props.label;
  return html`<svg viewBox="0 0 24 24" fill=${props.fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width=${props.stroke || 2}
    stroke-linecap="round" stroke-linejoin="round" style=${'width:' + size + ';height:' + size + ';flex-shrink:0'}
    aria-hidden=${label ? null : 'true'} role=${label ? 'img' : null} aria-label=${label || null}>
    ${EXTRA[props.name] || null}
    ${paths.map((d) => html`<path d=${d}></path>`)}
  </svg>`;
}
