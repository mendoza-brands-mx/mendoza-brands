import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";
import { site } from "@/config/site";

export const metadata: Metadata = {
  title: "Aviso de privacidad",
  description: `Aviso de privacidad de ${site.name}.`,
  alternates: { canonical: "/aviso-de-privacidad/" },
};

export default function Page() {
  return (
    <LegalPage title="Aviso de privacidad" updated="[FECHA]">
      <p>
        <strong>[RAZÓN SOCIAL O NOMBRE DEL RESPONSABLE]</strong> ({site.name}), con domicilio en <strong>[DOMICILIO]</strong>, es
        responsable del tratamiento de los datos personales que nos proporcionas, conforme a la Ley Federal de Protección de
        Datos Personales en Posesión de los Particulares.
      </p>
      <h2>Datos que recabamos</h2>
      <ul>
        <li>Nombre completo y nombre de tu empresa.</li>
        <li>Correo electrónico y teléfono o WhatsApp.</li>
        <li>Ciudad, tipo de servicio y presupuesto aproximado de publicidad (opcional).</li>
        <li>Datos técnicos de la visita: fuente de tráfico y parámetros de campaña (UTM).</li>
      </ul>
      <p>No recabamos datos personales sensibles ni datos financieros.</p>
      <h2>Finalidades</h2>
      <ul>
        <li>Responder tu solicitud de diagnóstico gratuito y contactarte respecto de ella.</li>
        <li>Preparar propuestas de servicios de marketing.</li>
        <li>Medir, de forma agregada, qué canales publicitarios generan solicitudes.</li>
      </ul>
      <h2>Cookies y tecnologías de seguimiento</h2>
      <p>
        Con tu consentimiento usamos herramientas de Google (Analytics, Tag Manager) y Meta (Pixel) para medir visitas y la
        efectividad de anuncios. Puedes aceptar, rechazar o cambiar tus preferencias en cualquier momento desde el enlace
        «Preferencias de cookies» al pie de la página. No enviamos tu nombre, correo ni teléfono a estas herramientas.
      </p>
      <h2>Transferencias y encargados</h2>
      <p>
        Tus datos se almacenan en servidores de proveedores de infraestructura (por ejemplo, Supabase) que actúan como
        encargados. No vendemos ni compartimos tus datos con terceros para fines propios de ellos.
      </p>
      <h2>Derechos ARCO y revocación</h2>
      <p>
        Puedes acceder, rectificar, cancelar u oponerte al tratamiento de tus datos, o revocar tu consentimiento, escribiendo a{" "}
        <a className="text-glow underline" href={`mailto:${site.contact.email}`}>{site.contact.email}</a>. Responderemos en los
        plazos que marca la ley.
      </p>
      <h2>Cambios</h2>
      <p>Cualquier cambio a este aviso se publicará en esta misma página.</p>
    </LegalPage>
  );
}
