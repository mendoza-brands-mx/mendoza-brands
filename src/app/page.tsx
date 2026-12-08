import Nav from "@/components/landing/Nav";
import Hero from "@/components/landing/Hero";
import Marquee from "@/components/landing/Marquee";
import Problems from "@/components/landing/Problems";
import Services from "@/components/landing/Services";
import GrowthSystem from "@/components/landing/GrowthSystem";
import AdsShowcase from "@/components/landing/AdsShowcase";
import Results from "@/components/landing/Results";
import Diagnostic from "@/components/landing/Diagnostic";
import Faq from "@/components/landing/Faq";
import FinalCta from "@/components/landing/FinalCta";
import Footer from "@/components/landing/Footer";
import WhatsAppFloat from "@/components/landing/WhatsAppFloat";
import Motion from "@/components/motion/Motion";
import { site } from "@/config/site";
import { seo } from "@/content/seo";
import { faqs } from "@/content/copy";
import { services } from "@/content/services";

export default function Home() {
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "ProfessionalService",
      name: site.name,
      description: seo.description,
      url: site.url,
      email: site.contact.email,
      ...(site.contact.whatsapp ? { telephone: `+${site.contact.whatsapp}` } : {}),
      areaServed: "MX",
      knowsAbout: seo.keywords,
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Servicios de marketing para pintores",
        itemListElement: services
          .filter((s) => s.enabled)
          .map((s) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: s.title, description: s.description } })),
      },
      sameAs: Object.values(site.social).filter(Boolean),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Nav />
      <main id="contenido">
        <Hero />
        <Marquee />
        <Problems />
        <Services />
        <GrowthSystem />
        <AdsShowcase />
        <Results />
        <Diagnostic />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <WhatsAppFloat />
      <Motion />
    </>
  );
}
