import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";
import { site } from "@/config/site";

export const metadata: Metadata = {
  title: "Términos y condiciones",
  description: `Términos y condiciones de uso del sitio de ${site.name}.`,
  alternates: { canonical: "/terminos/" },
};

export default function Page() {
  return (
    <LegalPage title="Términos y condiciones" updated="[FECHA]">
      <p>
        Al usar este sitio aceptas estos términos. El sitio es operado por <strong>[RAZÓN SOCIAL]</strong> ({site.name}).
      </p>
      <h2>Servicios</h2>
      <p>
        Ofrecemos servicios de marketing digital para negocios de pintura: gestión de campañas publicitarias, creación de
        contenido, landing pages y herramientas de seguimiento. Las condiciones específicas de cada servicio (alcance, precio,
        duración) se establecen en una propuesta o contrato por separado.
      </p>
      <h2>Sin garantía de resultados</h2>
      <p>
        Los resultados de la publicidad dependen de factores como el mercado, la competencia, el presupuesto, la oferta y la
        atención comercial del cliente. No garantizamos un número específico de prospectos, ventas ni ingresos. Las cifras
        marcadas como «demostración» en este sitio son ilustrativas.
      </p>
      <h2>Inversión publicitaria</h2>
      <p>
        La inversión en plataformas como Meta o Google la paga el cliente directamente a dichas plataformas y no forma parte de
        nuestros honorarios, salvo acuerdo por escrito.
      </p>
      <h2>Propiedad intelectual</h2>
      <p>Los textos, diseños y elementos gráficos de este sitio pertenecen a {site.name} o a sus respectivos titulares.</p>
      <h2>Contacto</h2>
      <p>
        Para cualquier duda escribe a <a className="text-glow underline" href={`mailto:${site.contact.email}`}>{site.contact.email}</a>.
      </p>
    </LegalPage>
  );
}
