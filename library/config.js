// Configuración de la biblioteca del Grimoire.
window.GRIMOIRE_CONFIG = {
  // Puente del Cloudflare Worker (el mismo que usa el Mission Board).
  bridgeUrl: 'https://tablon-notion.3dgoblindev.workers.dev/bridge',

  // Base pública de Notion para el enlace "view in Notion" de cada entrada.
  notionPublicBase: 'https://goblinhimbo.notion.site/',

  // Fondo de la página (pon aquí tu PNG de biblioteca/pergamino). Vacío = fondo por defecto.
  background: '',   // vacío = estantería de img/bookshelf.png

  // Página a la que vuelve el enlace "back to 3DGoblinDev".
  homeUrl: '../index.html',
};
