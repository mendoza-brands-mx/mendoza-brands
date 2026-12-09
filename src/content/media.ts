/**
 * MEDIOS REEMPLAZABLES
 * ------------------------------------------------------------------
 * Copia tus archivos a /public/media/ y cambia las rutas aquí.
 * Los archivos que vienen incluidos son ILUSTRACIONES DE EJEMPLO.
 *
 * Recomendaciones:
 *  - Video del hero: MP4 (H.264) + WebM, 1920x1080 horizontal y/o
 *    1080x1920 vertical, 8–15 s en bucle, sin audio, < 4 MB.
 *  - Fotos: WebP o AVIF, máx. 1600 px de ancho, < 250 KB.
 *  - Anuncios verticales: 1080x1920 (9:16), MP4 < 6 MB o imagen WebP.
 */

import { withBase } from "@/config/paths";

export const media = {
  /** Video de ventas de la portada (editado en ../vsl-studio). */
  vsl: {
    mp4: withBase("/media/vsl-1080.mp4"),
    mp4Mobile: withBase("/media/vsl-720.mp4"),
    poster: withBase("/media/vsl-portada.jpg"),
    title: "Cómo funciona nuestro sistema para negocios de pintura",
    minutes: "4 min",
  },
  hero: {
    // Deja "" para usar la animación de pintura incluida.
    videoMp4: "",
    videoWebm: "",
    videoMp4Mobile: "", // opcional, versión vertical para celulares
    poster: withBase("/media/casa-despues.svg"),
    before: withBase("/media/casa-antes.svg"),
    after: withBase("/media/casa-despues.svg"),
    isExample: true,
  },
  beforeAfter: {
    before: withBase("/media/casa-antes.svg"),
    after: withBase("/media/casa-despues.svg"),
    alt: "Fachada de una casa antes y después de pintarla",
    isExample: true,
  },
  /** Anuncios 9:16. type: "video" | "image". */
  ads: [
    {
      type: "image" as const,
      src: withBase("/media/anuncio-1.svg"),
      label: "Anuncio de Facebook",
      caption: "Transformación de fachada",
      isExample: true,
    },
    {
      type: "image" as const,
      src: withBase("/media/anuncio-2.svg"),
      label: "Reel de Instagram",
      caption: "Proceso en 15 segundos",
      isExample: true,
    },
    {
      type: "image" as const,
      src: withBase("/media/anuncio-3.svg"),
      label: "Historia / Story",
      caption: "Oferta de temporada",
      isExample: true,
    },
  ],
  /** Fotografías de trabajos realizados (galería). */
  gallery: [
    { src: withBase("/media/trabajo-1.svg"), alt: "Interior pintado en tonos claros", isExample: true },
    { src: withBase("/media/trabajo-2.svg"), alt: "Fachada comercial recién pintada", isExample: true },
    { src: withBase("/media/trabajo-3.svg"), alt: "Detalle de acabado en marcos y molduras", isExample: true },
  ],
};
