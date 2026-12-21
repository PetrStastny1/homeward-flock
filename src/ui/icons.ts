/** Inline SVG icons (no icon font, no download). Each fills its box; colours come from the icon itself or currentColor. */
const svg = (body: string, view = '0 0 48 48') => `<svg viewBox="${view}" aria-hidden="true" focusable="false">${body}</svg>`

export const ICONS = {
  sheep: svg(
    '<g fill="#f6f1e4" stroke="#3b2c20" stroke-width="2.5"><circle cx="16" cy="24" r="8"/><circle cx="24" cy="19" r="9"/><circle cx="32" cy="24" r="8"/><circle cx="24" cy="28" r="9"/></g><path d="M14 34v7M30 34v7" stroke="#3b2c20" stroke-width="3" stroke-linecap="round"/><ellipse cx="39" cy="21" rx="6" ry="5" fill="#3b2c20"/>',
  ),
  sheepLost: svg(
    '<g fill="#c9c2b5" stroke="#6b6157" stroke-width="2.5"><circle cx="16" cy="24" r="8"/><circle cx="24" cy="19" r="9"/><circle cx="32" cy="24" r="8"/><circle cx="24" cy="28" r="9"/></g><path d="M14 34v7M30 34v7" stroke="#6b6157" stroke-width="3" stroke-linecap="round"/><ellipse cx="39" cy="21" rx="6" ry="5" fill="#6b6157"/>',
  ),
  coin: svg('<circle cx="24" cy="24" r="18" fill="#f2b62c" stroke="#9a6512" stroke-width="3"/><circle cx="24" cy="24" r="11" fill="none" stroke="#fff0b8" stroke-width="3"/>'),
  yarn: svg('<circle cx="24" cy="25" r="16" fill="#d0503a" stroke="#6e2416" stroke-width="2.5"/><path d="M11 19c8 2 18 9 22 20M14 13c9 4 17 12 20 23M20 9c7 6 13 15 14 26M9 28c7 0 15 4 19 11" fill="none" stroke="#f2a08e" stroke-width="2.2" stroke-linecap="round"/><path d="M36 37c4 1 6 3 7 6" fill="none" stroke="#6e2416" stroke-width="2.5" stroke-linecap="round"/>'),
  basket: svg('<path d="M8 20h32l-4 20H12z" fill="#c8893f" stroke="#5e3b1c" stroke-width="2.5" stroke-linejoin="round"/><path d="M11 27h26M10 33h28M18 20l1 20M30 20l-1 20M24 20v20" stroke="#5e3b1c" stroke-width="2"/><path d="M15 20c0-8 18-8 18 0" fill="none" stroke="#5e3b1c" stroke-width="3"/>'),
  wool: svg('<g fill="#fbf7ec" stroke="#3b2c20" stroke-width="2.5"><circle cx="16" cy="26" r="9"/><circle cx="26" cy="18" r="10"/><circle cx="33" cy="28" r="9"/><circle cx="22" cy="31" r="8"/></g>'),
  sun: svg('<circle cx="24" cy="24" r="10" fill="#ffd25e" stroke="#b9741a" stroke-width="2.5"/><g stroke="#b9741a" stroke-width="3" stroke-linecap="round"><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M10 38l4-4M34 14l4-4"/></g>'),
  whistle: svg('<path d="M8 20h20a10 10 0 1 1-10 10H8z" fill="#fff5dc" stroke="#3b2c20" stroke-width="3" stroke-linejoin="round"/><circle cx="28" cy="30" r="4" fill="#3b2c20"/><path d="M34 10l4-5M40 15l5-2M38 22h6" stroke="#fff5dc" stroke-width="3" stroke-linecap="round"/>'),
  pause: svg('<rect x="13" y="11" width="8" height="26" rx="2" fill="currentColor"/><rect x="27" y="11" width="8" height="26" rx="2" fill="currentColor"/>'),
  play: svg('<path d="M15 9l24 15-24 15z" fill="currentColor"/>'),
  restart: svg('<path d="M37 24a13 13 0 1 1-4-9.4" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M36 6v11H25" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  soundOn: svg('<path d="M8 19h8l10-8v26l-10-8H8z" fill="currentColor"/><path d="M32 17a9 9 0 0 1 0 14M36 12a15 15 0 0 1 0 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>'),
  soundOff: svg('<path d="M8 19h8l10-8v26l-10-8H8z" fill="currentColor"/><path d="M33 19l10 10M43 19L33 29" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>'),
  fence: svg('<g fill="#c88b4f" stroke="#5e3b1c" stroke-width="2.5"><path d="M8 14l4-5 4 5v26H8zM20 14l4-5 4 5v26h-8zM32 14l4-5 4 5v26h-8z"/><rect x="5" y="19" width="38" height="5"/><rect x="5" y="30" width="38" height="5"/></g>'),
  dog: svg('<path d="M9 30h22l4-10 6 1 3 5-5 3-2 9H11l-3-3z" fill="#2a2420"/><path d="M14 31h12v6H14z" fill="#f1ece2"/><path d="M35 20l2-6 3 7z" fill="#2a2420"/><path d="M9 31l-5-6" stroke="#2a2420" stroke-width="4" stroke-linecap="round"/><path d="M12 38v5M30 38v5" stroke="#2a2420" stroke-width="4" stroke-linecap="round"/>'),
  shears: svg('<g fill="none" stroke="#3b2c20" stroke-width="3"><circle cx="14" cy="36" r="6" fill="#d04a32"/><circle cx="30" cy="38" r="6" fill="#d04a32"/></g><path d="M18 31L38 8M26 33L34 9" stroke="#8c96a3" stroke-width="5" stroke-linecap="round"/>'),
  eyes: svg('<rect x="2" y="8" width="44" height="32" rx="16" fill="#2b2f45"/><ellipse cx="16" cy="24" rx="6" ry="4" fill="#ffd54a"/><ellipse cx="32" cy="24" rx="6" ry="4" fill="#ffd54a"/><circle cx="16" cy="24" r="1.8" fill="#2b2f45"/><circle cx="32" cy="24" r="1.8" fill="#2b2f45"/>'),
  wolfHead: svg(
    '<path d="M7 6l11 11h12L41 6l-2 18c3 4 4 8 2 12l-12 9h-10L7 36c-2-4-1-8 2-12z" fill="#5d636e" stroke="#1e1a1c" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 11l6 7-5 3zM38 11l-6 7 5 3z" fill="#2c2f37"/><path d="M15 30l9 3 9-3-3 10-6 4-6-4z" fill="#e4ded2"/><path d="M14 24l7 2-1 2-6-1zM34 24l-7 2 1 2 6-1z" fill="#ffd23c" stroke="#1e1a1c" stroke-width="1.2"/><ellipse cx="24" cy="38" rx="3.2" ry="2.3" fill="#1e1a1c"/>',
  ),
  lantern: svg('<path d="M18 12h12l3 6v16l-3 6H18l-3-6V18z" fill="#ffcf6a" stroke="#5e3b1c" stroke-width="3" stroke-linejoin="round"/><path d="M20 6h8v6h-8z" fill="#5e3b1c"/><circle cx="24" cy="26" r="5" fill="#fff4cf"/>'),
  star: svg('<path d="M24 5l5.6 12.2 13.3 1.5-9.9 9 2.8 13.1L24 34.2l-11.8 6.6L15 27.7l-9.9-9 13.3-1.5z" fill="currentColor" stroke="#7a4b10" stroke-width="2.5" stroke-linejoin="round"/>'),
  hut: svg('<path d="M6 24L24 8l18 16" fill="#6e4a2a" stroke="#3b2c20" stroke-width="3" stroke-linejoin="round"/><path d="M11 22h26v18H11z" fill="#c88b4f" stroke="#3b2c20" stroke-width="3"/><path d="M21 30h6v10h-6z" fill="#5e3b1c"/>'),
  check: svg('<path d="M10 25l9 9 19-20" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'),
  hand: svg('<path d="M20 44c-5-4-9-10-11-14-1-3 2-5 4-3l5 5V10a3 3 0 0 1 6 0v12-3a3 3 0 0 1 6 0v3-1a3 3 0 0 1 6 0v3a3 3 0 0 1 6 0v9c0 6-3 10-7 11z" fill="#fff8ea" stroke="#3b2c20" stroke-width="2.5" stroke-linejoin="round"/>'),
  gear: svg('<path d="M21 4h6l1 5 4 2 4-3 4 4-3 4 2 4 5 1v6l-5 1-2 4 3 4-4 4-4-3-4 2-1 5h-6l-1-5-4-2-4 3-4-4 3-4-2-4-5-1v-6l5-1 2-4-3-4 4-4 4 3 4-2z" fill="currentColor"/><circle cx="24" cy="24" r="7" fill="var(--linen, #fff7e8)"/>'),
  exit: svg('<path d="M20 8H10v32h10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 24h20M34 15l9 9-9 9" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  music: svg('<path d="M18 36V12l22-5v24" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="13" cy="36" r="6" fill="currentColor"/><circle cx="35" cy="31" r="6" fill="currentColor"/>'),
  camera: svg('<path d="M6 16h9l3-5h12l3 5h9v22H6z" fill="currentColor"/><circle cx="24" cy="26" r="7" fill="var(--linen, #fff7e8)"/>'),
  motion: svg('<path d="M6 30c6-12 12-12 18 0s12 12 18 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'),
  globe: svg('<circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="4"/><path d="M7 24h34M24 7c-8 9-8 25 0 34M24 7c8 9 8 25 0 34" fill="none" stroke="currentColor" stroke-width="3"/>'),
  pen: svg('<path d="M6 40V18l18-10 18 10v22" fill="#c88b4f" stroke="#3b2c20" stroke-width="3" stroke-linejoin="round"/><path d="M12 40V26h24v14" fill="none" stroke="#3b2c20" stroke-width="3"/><path d="M12 32h24" stroke="#3b2c20" stroke-width="3"/>'),
  moon: svg('<path d="M30 6a18 18 0 1 0 12 28A15 15 0 0 1 30 6z" fill="#f3f0ff" stroke="#4a4f86" stroke-width="3" stroke-linejoin="round"/>'),
  arrow: svg('<path d="M24 6l14 18h-8v18H18V24h-8z" fill="currentColor"/>'),
  lamb: svg('<g fill="#fffaf0" stroke="#3b2c20" stroke-width="2.5"><circle cx="18" cy="28" r="7"/><circle cx="25" cy="24" r="8"/><circle cx="30" cy="30" r="6"/></g><path d="M18 35v6M29 35v6" stroke="#3b2c20" stroke-width="3" stroke-linecap="round"/><ellipse cx="36" cy="22" rx="5" ry="4.5" fill="#efc9b0" stroke="#3b2c20" stroke-width="2"/><path d="M33 17l-2-4M38 17l2-4" stroke="#3b2c20" stroke-width="2.5" stroke-linecap="round"/>'),
  ram: svg('<g fill="#f6f1e4" stroke="#3b2c20" stroke-width="2.5"><circle cx="14" cy="26" r="8"/><circle cx="22" cy="20" r="9"/><circle cx="30" cy="26" r="8"/><circle cx="22" cy="30" r="8"/></g><ellipse cx="37" cy="22" rx="6" ry="5" fill="#3b2c20"/><path d="M33 17c-4-6 6-10 8-4 1 3-2 5-4 4" fill="none" stroke="#b07a3a" stroke-width="3.5" stroke-linecap="round"/><path d="M19 10l-3-6 6 3 4-4 0 7z" fill="#d6342b" stroke="#7a1d18" stroke-width="1.5" stroke-linejoin="round"/>'),
  cheese: svg('<path d="M6 30l24-18 12 8v14L18 42 6 36z" fill="#f6c94a" stroke="#8a5a12" stroke-width="2.5" stroke-linejoin="round"/><path d="M6 30l12 6 24-16M18 36v6" fill="none" stroke="#8a5a12" stroke-width="2.5" stroke-linejoin="round"/><circle cx="26" cy="27" r="2.5" fill="#d9a72c"/><circle cx="33" cy="22" r="2" fill="#d9a72c"/><circle cx="12" cy="34" r="1.6" fill="#d9a72c"/>'),
  milk: svg('<path d="M18 6h12v6l4 6v22a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2V18l4-6z" fill="#ffffff" stroke="#3a5f86" stroke-width="2.5" stroke-linejoin="round"/><path d="M14 24h20" stroke="#8fc2ef" stroke-width="5"/>'),
  herb: svg('<path d="M24 44V20" stroke="#3f7a2d" stroke-width="3" stroke-linecap="round"/><g fill="#6bb04a" stroke="#2f5d22" stroke-width="2"><path d="M24 30c-8 0-12-6-12-10 6 0 12 4 12 10zM24 26c8 0 12-6 12-10-6 0-12 4-12 10z"/></g><g fill="#b07ad9" stroke="#5f3a85" stroke-width="1.5"><circle cx="24" cy="10" r="4"/><circle cx="18" cy="14" r="3"/><circle cx="30" cy="14" r="3"/></g>'),
  cabbage: svg('<circle cx="24" cy="26" r="15" fill="#7fc25a" stroke="#2f5d22" stroke-width="2.5"/><path d="M24 12c-6 6-6 22 0 28M24 12c6 6 6 22 0 28M10 24c8 4 20 4 28 0" fill="none" stroke="#2f5d22" stroke-width="2"/><circle cx="24" cy="26" r="6" fill="#c9eaa0" stroke="#2f5d22" stroke-width="2"/>'),
  fog: svg('<g fill="none" stroke="#7a8796" stroke-width="4" stroke-linecap="round"><path d="M6 16h26M12 24h30M6 32h24M16 40h22"/></g>'),
  gift: svg('<rect x="8" y="20" width="32" height="22" rx="2" fill="#d6463a" stroke="#6e1c16" stroke-width="2.5"/><rect x="6" y="14" width="36" height="8" rx="2" fill="#e8584a" stroke="#6e1c16" stroke-width="2.5"/><path d="M24 14v28" stroke="#ffd25e" stroke-width="5"/><path d="M24 14c-4-8-14-8-10-1 2 2 6 1 10 1zM24 14c4-8 14-8 10-1-2 2-6 1-10 1z" fill="#ffd25e" stroke="#8a5a12" stroke-width="2"/>'),
  map: svg('<path d="M6 12l11-5 14 5 11-5v29l-11 5-14-5-11 5z" fill="#f3e3bd" stroke="#3b2c20" stroke-width="2.5" stroke-linejoin="round"/><path d="M17 7v29M31 12v29" stroke="#3b2c20" stroke-width="2"/><path d="M10 30c5-2 6-10 12-9s5 9 12 6" fill="none" stroke="#d6463a" stroke-width="2.5" stroke-dasharray="3 3"/>'),
  flag: svg('<path d="M10 44V6" stroke="#5e3b1c" stroke-width="3.5" stroke-linecap="round"/><path d="M12 7h26l-6 7 6 7H12z" fill="#d6463a" stroke="#6e1c16" stroke-width="2" stroke-linejoin="round"/>'),
  bell: svg('<path d="M24 6a3 3 0 0 1 3 3c7 2 10 8 10 16v6l4 5H7l4-5v-6c0-8 3-14 10-16a3 3 0 0 1 3-3z" fill="#f2b62c" stroke="#7a4b10" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="40" r="4" fill="#7a4b10"/>'),
  lock: svg('<rect x="10" y="22" width="28" height="20" rx="3" fill="currentColor"/><path d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke="currentColor" stroke-width="4.5"/>'),
  bridge: svg('<path d="M4 32c8-12 32-12 40 0" fill="none" stroke="#5e3b1c" stroke-width="4"/><path d="M4 32h40" stroke="#5e3b1c" stroke-width="4"/><path d="M12 25v7M20 22v10M28 22v10M36 25v7" stroke="#c88b4f" stroke-width="3"/><path d="M4 40c4-2 8 2 12 0s8 2 12 0 8 2 12 0" fill="none" stroke="#6fb3e0" stroke-width="3"/>'),
  dairy: svg('<path d="M6 22L24 8l18 14" fill="#6e4a2a" stroke="#3b2c20" stroke-width="3" stroke-linejoin="round"/><path d="M10 21h28v19H10z" fill="#f4ead6" stroke="#3b2c20" stroke-width="3"/><path d="M15 40l6-10 8 3 4 7z" fill="#f6c94a" stroke="#8a5a12" stroke-width="2" stroke-linejoin="round"/>'),
  hat: svg('<ellipse cx="24" cy="32" rx="20" ry="6" fill="#3b2c20"/><path d="M12 31c0-10 4-17 12-17s12 7 12 17z" fill="#4a3426"/><path d="M12 27h24v4H12z" fill="#d6463a"/>'),
  rank: svg('<path d="M24 4l6 6h8v8l6 6-6 6v8h-8l-6 6-6-6h-8v-8l-6-6 6-6v-8h8z" fill="#f2b62c" stroke="#7a4b10" stroke-width="2.5" stroke-linejoin="round"/><path d="M16 26l5 5 11-11" fill="none" stroke="#7a4b10" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  target: svg('<circle cx="24" cy="24" r="18" fill="#fff7e8" stroke="#d6463a" stroke-width="4"/><circle cx="24" cy="24" r="10" fill="none" stroke="#d6463a" stroke-width="4"/><circle cx="24" cy="24" r="3.5" fill="#d6463a"/>'),
  /** Valachian embroidery: a red flower with leaves and buds (the HUD bar's ends). */
  ornament: svg(
    '<g fill="#5f8f3a"><path d="M24 30c-9 2-15-2-17-7 7-1 13 1 17 7zM24 30c9 2 15-2 17-7-7-1-13 1-17 7z"/><path d="M24 34c-6 5-12 6-16 3 4-4 10-5 16-3zM24 34c6 5 12 6 16 3-4-4-10-5-16-3z"/></g><g fill="#d9473a"><circle cx="24" cy="10" r="2.6"/><circle cx="8" cy="18" r="2.2"/><circle cx="40" cy="18" r="2.2"/><circle cx="10" cy="38" r="2"/><circle cx="38" cy="38" r="2"/></g><g fill="#e24a3b" stroke="#8c2b1c" stroke-width="1.2"><ellipse cx="24" cy="17" rx="4" ry="6"/><ellipse cx="24" cy="31" rx="4" ry="6"/><ellipse cx="17" cy="24" rx="6" ry="4"/><ellipse cx="31" cy="24" rx="6" ry="4"/></g><circle cx="24" cy="24" r="4.2" fill="#f4b62a" stroke="#8c2b1c" stroke-width="1.2"/>',
  ),
  /** A laurel sprig under the big round buttons and beside the timer. */
  sprig: svg('<path d="M4 30c8 4 16 4 20 0 4 4 12 4 20 0" fill="none" stroke="#7a9a3a" stroke-width="2.2" stroke-linecap="round"/><g fill="#9cbf4a" stroke="#5f7f2a" stroke-width="1"><ellipse cx="9" cy="27" rx="4" ry="2" transform="rotate(-30 9 27)"/><ellipse cx="15" cy="30" rx="4" ry="2" transform="rotate(-15 15 30)"/><ellipse cx="33" cy="30" rx="4" ry="2" transform="rotate(15 33 30)"/><ellipse cx="39" cy="27" rx="4" ry="2" transform="rotate(30 39 27)"/></g><circle cx="24" cy="30" r="2.2" fill="#f4b62a"/>'),
  /** The barn on the Home button (as in Petr's reference). */
  barn: svg('<path d="M5 21L24 7l19 14v4H5z" fill="#c9652f" stroke="#5e2f14" stroke-width="2.5" stroke-linejoin="round"/><path d="M9 23h30v18H9z" fill="#e58a3c" stroke="#5e2f14" stroke-width="2.5"/><path d="M15 27h18v14H15z" fill="#8a4a22" stroke="#5e2f14" stroke-width="2"/><path d="M15 27l18 14M33 27L15 41" stroke="#e9a35a" stroke-width="2"/><path d="M19 15h10v5H19z" fill="#5e2f14"/>'),
} as const

export type IconName = keyof typeof ICONS

export function icon(name: IconName, className = 'icon'): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = className
  span.innerHTML = ICONS[name]
  return span
}
