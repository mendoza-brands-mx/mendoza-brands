// Pruebas de validateLead, deriveSource y del generador CSV.
// Uso: node scripts/test-validation.ts
import { deriveSource, validateLead } from "../supabase/functions/_shared/lead-validation.ts";
import { csvCell, toCsv } from "../src/components/admin/csv.ts";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra: unknown = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}`, extra);
  }
}

const valid = {
  full_name: "  Juan   Pérez ",
  company: "Pinturas del Norte",
  email: "  Juan.Perez@Ejemplo.COM ",
  phone: "+52 (81) 1234-5678",
  city: "Monterrey",
  service_type: "residencial",
  budget: "5000-10000",
  message: "Hola,\r\n\r\n\r\n\r\nquiero más clientes.",
  consent: true,
  website: "",
  started_at: Date.now() - 20000,
  attribution: { utm_source: "facebook", utm_campaign: " invierno ", gclid: "x".repeat(400), foo: "bar" },
};

console.log("validateLead");
const r = validateLead(valid);
check("válido pasa", r.ok, r);
if (r.ok) {
  check("trim + colapsa espacios en nombre", r.data.full_name === "Juan Pérez");
  check("email en minúsculas", r.data.email === "juan.perez@ejemplo.com");
  check("teléfono solo dígitos", r.data.phone === "528112345678");
  check("mensaje normaliza saltos", r.data.message === "Hola,\n\nquiero más clientes.");
  check("atribución recortada a 300", r.data.attribution.gclid?.length === 300);
  check("atribución trim", r.data.attribution.utm_campaign === "invierno");
  check("atribución ignora claves desconocidas", !("foo" in r.data.attribution));
  check("budget conservado", r.data.budget === "5000-10000");
}

const minimal = validateLead({ ...valid, budget: "", message: undefined, attribution: undefined });
check("budget y message opcionales", minimal.ok && minimal.data.budget === null && minimal.data.message === null, minimal);
check("teléfono 10 dígitos MX", validateLead({ ...valid, phone: "55 1234 5678" }).ok);

function errs(input: unknown): Record<string, string> {
  const res = validateLead(input);
  return res.ok ? {} : res.errors;
}
check("no-objeto rechazado", "form" in errs(null) && "form" in errs("hola") && "form" in errs([]));
check("vacío → todos los obligatorios", (() => {
  const e = errs({});
  return ["full_name", "company", "email", "phone", "city", "service_type", "consent"].every((k) => k in e);
})());
check("nombre corto", "full_name" in errs({ ...valid, full_name: "J" }));
check("nombre sin letras", "full_name" in errs({ ...valid, full_name: "12345" }));
check("nombre largo", "full_name" in errs({ ...valid, full_name: "a".repeat(121) }));
check("email inválido", "email" in errs({ ...valid, email: "juan@" }));
check("email sin dominio válido", "email" in errs({ ...valid, email: "juan@ejemplo" }));
check("email con doble punto", "email" in errs({ ...valid, email: "ju..an@ejemplo.com" }));
check("teléfono corto", "phone" in errs({ ...valid, phone: "12345" }));
check("teléfono largo", "phone" in errs({ ...valid, phone: "1234567890123456" }));
check("teléfono con letras", "phone" in errs({ ...valid, phone: "55-1234-ABCD" }));
check("servicio fuera de lista", "service_type" in errs({ ...valid, service_type: "hackeo" }));
check("presupuesto fuera de lista", "budget" in errs({ ...valid, budget: "1000000" }));
check("mensaje > 1000", "message" in errs({ ...valid, message: "a".repeat(1001) }));
check("mensaje = 1000 ok", validateLead({ ...valid, message: "a".repeat(1000) }).ok);
check("consent false", "consent" in errs({ ...valid, consent: false }));
check("consent 'true' string no vale", "consent" in errs({ ...valid, consent: "true" }));
check("tipos incorrectos no truenan", "full_name" in errs({ ...valid, full_name: 42 }));
check("mensajes en español", errs({ ...valid, email: "x" }).email.includes("correo"));

console.log("deriveSource");
const cases: [Parameters<typeof deriveSource>[0], string][] = [
  [{ utm_source: "facebook" }, "facebook"],
  [{ utm_source: "FB" }, "facebook"],
  [{ utm_source: "ig" }, "instagram"],
  [{ utm_source: "Instagram_Stories" }, "instagram"],
  [{ utm_source: "google", utm_medium: "cpc" }, "google_ads"],
  [{ utm_source: "google" }, "google_organico"],
  [{ utm_source: "whatsapp" }, "whatsapp"],
  [{ utm_source: "TikTok" }, "tiktok"],
  [{ utm_source: "Boletín Mayo" }, "boletin_mayo"],
  [{ gclid: "abc" }, "google_ads"],
  [{ fbclid: "abc" }, "facebook"],
  [{ fbclid: "abc", referrer: "https://l.instagram.com/" }, "instagram"],
  [{ source: "whatsapp" }, "whatsapp"],
  [{ referrer: "https://www.google.com.mx/" }, "google_organico"],
  [{ referrer: "https://m.facebook.com/" }, "facebook"],
  [{ referrer: "https://wa.me/" }, "whatsapp"],
  [{ referrer: "https://blog.ejemplo.com/post" }, "referido"],
  [{ referrer: "https://www.misitio.com/", landing_page: "https://misitio.com/?x=1" }, "directo"],
  [{ referrer: "no es url" }, "directo"],
  [{}, "directo"],
  [undefined, "directo"],
];
for (const [input, expected] of cases) {
  const got = deriveSource(input);
  check(`${JSON.stringify(input)} → ${expected}`, got === expected, got);
}

console.log("CSV");
check("fórmula = neutralizada", csvCell("=HYPERLINK(\"x\")") === `"'=HYPERLINK(""x"")"`);
check("fórmula + - @ neutralizadas", csvCell("+1") === "'+1" && csvCell("-2") === "'-2" && csvCell("@SUM") === "'@SUM");
check("comas y saltos entre comillas", csvCell("a,b\nc") === `"a,b\nc"`);
check("null vacío", csvCell(null) === "" && csvCell(undefined) === "");
const csv = toCsv(["Nombre", "Ciudad"], [["Ana", "Mérida"]]);
check("BOM + CRLF", csv.startsWith(String.fromCharCode(0xfeff) + "Nombre,Ciudad\r\nAna,Mérida\r\n"));

console.log(`\nValidación: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
