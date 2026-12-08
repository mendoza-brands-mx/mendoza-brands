/**
 * Prefijo de rutas. Vacío en Hostinger/Vercel (sitio en la raíz del dominio).
 * En GitHub Pages el sitio vive en /<repositorio>/, así que el flujo de
 * despliegue define NEXT_PUBLIC_BASE_PATH="/<repositorio>".
 */
export const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");

/** Antepone el prefijo a rutas internas que empiezan con "/". */
export function withBase(path: string) {
  return path.startsWith("/") && !path.startsWith("//") ? `${basePath}${path}` : path;
}
