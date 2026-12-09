/**
 * CONFIGURACIÓN CENTRAL DEL SITIO
 * ------------------------------------------------------------------
 * Todo lo que cambia entre "provisional" y "definitivo" vive aquí:
 * nombre comercial, contacto, redes, servicios activos y textos clave.
 * Los valores marcados con  ⚠ PROVISIONAL  deben reemplazarse.
 * El teléfono de WhatsApp y los IDs de analítica se leen de variables
 * de entorno (.env.local) para no tocar código al cambiarlos.
 */

export const site = {
  // Nombre comercial (definitivo)
  name: "Leadsforcontractors",
  tagline: "Marketing para negocios de pintura",
  // ⚠ PROVISIONAL — dominio final (se usa en SEO, sitemap y Open Graph)
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://www.tudominio.com",
  locale: "es_MX",

  contact: {
    // ⚠ PROVISIONAL
    email: "Mendozabrandsmx@gmail.com",
    // Número en formato internacional SIN "+" ni espacios: 52 + 10 dígitos.
    whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "526623434729",
    whatsappMessage:
      "Hola, tengo un negocio de pintura y me interesa conocer sus servicios de publicidad para conseguir más clientes.",
    // ⚠ PROVISIONAL
    city: "México",
    hours: "Lunes a viernes, 9:00 a 18:00",
  },

  // ⚠ PROVISIONAL — deja vacío ("") lo que no uses y no se mostrará
  social: {
    facebook: "",
    instagram: "https://www.instagram.com/leadsforcontractors/",
    tiktok: "",
    youtube: "",
    linkedin: "",
  },

  /**
   * Resultados: NO inventar datos. Mientras `showResults` sea false la
   * sección se muestra como DEMOSTRACIÓN claramente etiquetada.
   * Pon `mode: "hidden"` para ocultarla por completo, o `mode: "real"`
   * cuando cargues casos verificables en src/content/results.ts.
   */
  results: {
    mode: "demo" as "demo" | "real" | "hidden",
  },
} as const;

/**
 * Paleta de colores. Cambia aquí y se refleja en todo el sitio
 * (se inyecta como variables CSS en el <html>).
 */
export const palette = {
  ink: "#080A0F", // negro profundo (fondo)
  electric: "#2563FF", // azul eléctrico (acento principal)
  glow: "#60A5FA", // azul luminoso (brillos, detalles)
  white: "#FFFFFF",
  muted: "#9CA3AF", // gris secundario (texto de apoyo)
} as const;

export function whatsappUrl(message: string = site.contact.whatsappMessage) {
  const n = site.contact.whatsapp.replace(/\D/g, "");
  const text = encodeURIComponent(message);
  // Sin número configurado se usa wa.me sin destinatario (el usuario elige el chat).
  return n ? `https://wa.me/${n}?text=${text}` : `https://wa.me/?text=${text}`;
}

export const navLinks = [
  { href: "#inicio", label: "Inicio" },
  { href: "#servicios", label: "Servicios" },
  { href: "#como-funciona", label: "Cómo funciona" },
  { href: "#resultados", label: "Resultados" },
  { href: "#faq", label: "Preguntas frecuentes" },
  { href: "#contacto", label: "Contacto" },
] as const;
