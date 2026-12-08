/** Textos de las secciones (problemas, pasos, FAQ, demo de notificaciones). */

export const problems = [
  {
    title: "Dependes de recomendaciones",
    body: "Si nadie te recomienda este mes, el teléfono no suena. Tu agenda depende de la suerte.",
  },
  {
    title: "Semanas sin trabajos nuevos",
    body: "Terminas una obra y no sabes cuándo llegará la siguiente. El flujo de dinero se vuelve impredecible.",
  },
  {
    title: "Publicaciones sin resultados",
    body: "Subes fotos de tus trabajos, recibes algunos likes… y ninguna solicitud de cotización.",
  },
  {
    title: "Competidores más visibles",
    body: "Pintores con menos experiencia aparecen primero en Google y en Facebook. Se llevan los trabajos.",
  },
  {
    title: "Dinero perdido en anuncios",
    body: "Le diste “promocionar” a una publicación, se gastó el presupuesto y nadie escribió.",
  },
  {
    title: "Pocas solicitudes de cotización",
    body: "Sin cotizaciones no hay ventas. Y sin un sistema, no sabes de dónde sacar más.",
  },
] as const;

export const steps = [
  { title: "Analizamos tu negocio y tu mercado", body: "Zona de trabajo, tipo de obra que más te conviene, ticket promedio y competencia local.", tag: "Diagnóstico" },
  { title: "Diseñamos anuncios profesionales", body: "Creatividades con tus trabajos reales: antes y después, procesos y acabados.", tag: "Creatividad" },
  { title: "Lanzamos campañas en tu zona", body: "Facebook, Instagram y Google, segmentados a las colonias y ciudades donde sí trabajas.", tag: "Lanzamiento" },
  { title: "Captamos solicitudes de cotización", body: "Formularios y mensajes con las preguntas clave: tipo de obra, metros y fecha.", tag: "Captación" },
  { title: "Recibes los datos del prospecto", body: "Nombre, teléfono y detalle del trabajo llegan a tu WhatsApp o a tu panel.", tag: "Entrega" },
  { title: "Optimizamos con datos medibles", body: "Revisamos costo por solicitud y calidad de cada prospecto para invertir mejor cada semana.", tag: "Optimización" },
] as const;

export const faqs = [
  {
    q: "¿Trabajan exclusivamente con empresas de pintura?",
    a: "Sí. Nos enfocamos en pintores independientes, contratistas y empresas de pintura residencial y comercial, además de negocios de remodelación relacionados. Eso nos permite conocer cómo busca un cliente a un pintor, qué preguntas hace y qué anuncios funcionan en el sector.",
  },
  {
    q: "¿Cómo consiguen prospectos para mi negocio?",
    a: "Creamos anuncios en Facebook, Instagram y/o Google dirigidos a personas de tu zona que necesitan pintar su casa o negocio. Quien está interesado deja sus datos en un formulario o te escribe por WhatsApp, y tú recibes esa información para cotizar.",
  },
  {
    q: "¿Cuánto necesito invertir en publicidad?",
    a: "Depende de tu ciudad, la competencia y cuántos trabajos puedes atender. En el diagnóstico gratuito te proponemos un presupuesto inicial realista y prudente. Puedes empezar con poco y aumentar solo si los números tienen sentido para ti.",
  },
  {
    q: "¿Cuándo puedo comenzar a recibir solicitudes?",
    a: "Una vez aprobados los anuncios, las campañas suelen comenzar a mostrar actividad en pocos días. Sin embargo, la cantidad y calidad de las solicitudes varía según el mercado, el presupuesto y la oferta, por lo que no garantizamos un número específico de prospectos ni de ventas.",
  },
  {
    q: "¿Necesito tener una página web?",
    a: "No es indispensable. Podemos usar formularios dentro de Facebook e Instagram o mensajes de WhatsApp. Si te conviene, también creamos una landing page para tu negocio.",
  },
  {
    q: "¿Puedo contratar sus servicios desde otra ciudad?",
    a: "Sí. Trabajamos de forma remota y configuramos las campañas para la ciudad o zona donde tú prestas tus servicios.",
  },
  {
    q: "¿La inversión publicitaria está incluida en el servicio?",
    a: "No. Lo que pagas a Meta o Google por mostrar los anuncios se cobra directamente a tu tarjeta en esas plataformas. Nuestro servicio de gestión se cobra por separado. Así siempre ves exactamente cuánto se invierte en publicidad.",
  },
  {
    q: "¿Cómo puedo medir los resultados?",
    a: "Te compartimos reportes con inversión, alcance, solicitudes recibidas y costo por solicitud. Con tu ayuda también registramos cuáles prospectos se convirtieron en trabajos para conocer el retorno real.",
  },
] as const;

/** Notificaciones de ejemplo (DEMO). Se muestran etiquetadas como ilustrativas. */
export const demoLeads = [
  { name: "Mariana R.", job: "Fachada de casa · 2 pisos", place: "Zona norte", channel: "Formulario Facebook" },
  { name: "Carlos M.", job: "Interiores · 3 recámaras", place: "Centro", channel: "WhatsApp" },
  { name: "Oficinas Delta", job: "Local comercial · 180 m²", place: "Zona industrial", channel: "Google" },
  { name: "Laura G.", job: "Impermeabilizar y pintar", place: "Zona sur", channel: "Instagram" },
  { name: "Roberto P.", job: "Departamento completo", place: "Poniente", channel: "Landing page" },
] as const;
