/**
 * SERVICIOS — activa o desactiva cada uno con `enabled`.
 * `icon` es el nombre de un icono de lucide-react (ver ServiceIcon).
 */
export type Service = {
  id: string;
  enabled: boolean;
  icon: "megaphone" | "magnet" | "clapperboard" | "search" | "layout" | "kanban";
  title: string;
  description: string;
  bullets: string[];
};

export const services: Service[] = [
  {
    id: "meta-ads",
    enabled: true,
    icon: "megaphone",
    title: "Publicidad en Facebook e Instagram",
    description:
      "Campañas dirigidas a propietarios y negocios dentro de la zona donde trabajas, no a todo el país.",
    bullets: ["Segmentación por colonias y radio", "Anuncios de antes y después", "Formularios de cotización"],
  },
  {
    id: "leads",
    enabled: true,
    icon: "magnet",
    title: "Generación de prospectos",
    description:
      "Sistemas diseñados para que las personas interesadas te dejen sus datos y pidan una cotización.",
    bullets: ["Preguntas que filtran curiosos", "Datos directo a tu WhatsApp", "Seguimiento de cada fuente"],
  },
  {
    id: "content",
    enabled: true,
    icon: "clapperboard",
    title: "Contenido publicitario",
    description:
      "Videos, fotografías, Reels y transformaciones antes y después que muestran la calidad de tu trabajo.",
    bullets: ["Guiones para grabar en obra", "Edición vertical 9:16", "Piezas para cada campaña"],
  },
  {
    id: "google-ads",
    enabled: true,
    icon: "search",
    title: "Publicidad en Google",
    description:
      "Aparece cuando alguien busca “pintor cerca de mí” o “pintar fachada” en tu ciudad.",
    bullets: ["Búsqueda local", "Palabras clave con intención", "Control de gasto diario"],
  },
  {
    id: "landing",
    enabled: true,
    icon: "layout",
    title: "Landing pages",
    description:
      "Páginas rápidas y enfocadas en convertir a un visitante en una solicitud de cotización.",
    bullets: ["Carga rápida en celular", "Botón de WhatsApp", "Medición de conversiones"],
  },
  {
    id: "crm",
    enabled: true,
    icon: "kanban",
    title: "Seguimiento comercial",
    description:
      "Herramientas para organizar tus contactos, saber a quién llamar y no dejar ninguna cotización olvidada.",
    bullets: ["Estados por prospecto", "Recordatorios", "Reporte de origen de cada cliente"],
  },
];
