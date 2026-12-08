/**
 * RESULTADOS
 * ------------------------------------------------------------------
 * `demo`: datos FICTICIOS que solo ilustran cómo se ve el reporte.
 *         Se muestran SIEMPRE con la etiqueta "Demostración".
 * `cases`: casos reales y verificables. Llénalo solo con datos que
 *          puedas respaldar y con autorización del cliente; después
 *          cambia site.results.mode a "real".
 */

export type Metric = { label: string; value: number; prefix?: string; suffix?: string; decimals?: number };

export const demoReport = {
  period: "Mes de ejemplo",
  metrics: [
    { label: "Prospectos generados", value: 64 },
    { label: "Solicitudes de cotización", value: 41 },
    { label: "Inversión publicitaria", value: 9500, prefix: "$", suffix: " MXN" },
    { label: "Costo por prospecto", value: 148, prefix: "$", suffix: " MXN" },
    { label: "Alcance", value: 38200 },
    { label: "Trabajos contratados", value: 7 },
  ] satisfies Metric[],
  // Prospectos por semana (ficticio)
  weekly: [6, 9, 8, 13, 12, 16],
};

export type CaseStudy = {
  business: string;
  city: string;
  service: string;
  period: string;
  metrics: Metric[];
  quote?: string; // solo testimonios reales y autorizados
  source?: string; // cómo se puede verificar
};

export const cases: CaseStudy[] = [];
