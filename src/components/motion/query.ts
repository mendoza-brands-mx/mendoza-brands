/**
 * Consulta de medios para activar animaciones.
 * Respeta prefers-reduced-motion. Con ?estatico en la URL también se
 * desactivan (útil para capturas de pantalla y revisiones).
 */
export function motionQuery() {
  if (typeof window !== "undefined" && /[?&]estatico/.test(window.location.search)) return "(max-width: 0px)";
  return "(prefers-reduced-motion: no-preference)";
}
