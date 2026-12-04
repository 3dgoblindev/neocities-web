// Configuración de la versión publicada (Neocities).
window.TABLON_CONFIG = {
  // URL del Cloudflare Worker (puente con Notion). Ver README → "Publicar en Neocities".
  bridgeUrl: 'https://tablon-notion.3dgoblindev.workers.dev/bridge',

  // Enlace "back home" de la barra lateral (vacío = sin enlace).
  homeUrl: '../more.html',

  // Blinkies / stamps / botones 88x31 para la caja "Shrine" de la derecha.
  // Mete los gifs en img/blinkies/ y añádelos aquí. Admite texto o { src, href, alt }.
  // Ejemplo: 'img/blinkies/i-love-quests.gif'
  //          { src: 'img/blinkies/dragon.gif', href: 'https://de-donde-lo-sacaste', alt: 'dragon' }
  blinkies: [],

  // Gifs de adorno sueltos alrededor del título (posición con CSS en `style`).
  // Ejemplo: { src: 'img/deco/candle.gif', style: 'left: -10px; top: 20px; width: 60px' }
  decor: [],

  // Barra de navegación de 3DGoblinDev (solo en la web)
  siteNav: {
    back: { label: 'back to tools & toys', href: '../more.html' },
    links: [
      { label: 'Home', href: '../index.html' },
      { label: 'Portfolio', href: '../portfolio.html' },
      { label: 'About', href: '../about.html' },
      { label: 'Grimoire', href: '../library/' },
      { label: 'itch.io', href: 'https://3dgoblindev.itch.io' },
      { label: 'More', href: '../more.html' },
      { label: 'Mission Board', current: true },
      { label: 'Contact', href: '../contact.html' },
    ],
  },
};
