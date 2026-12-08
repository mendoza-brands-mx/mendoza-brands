import type { NextConfig } from "next";

// Exportación estática: `npm run build` genera la carpeta `out/`,
// que se sube tal cual a `public_html` en Hostinger (o a Vercel/Netlify).
// El backend (base de datos, CRM, validación, anti-spam y notificaciones)
// vive en Supabase, así que no hace falta un servidor Node.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");

const nextConfig: NextConfig = {
  output: "export",
  basePath, // "" en Hostinger; "/<repo>" en GitHub Pages
  trailingSlash: true, // /admin/ -> /admin/index.html (Apache de Hostinger lo sirve sin reglas extra)
  images: { unoptimized: true }, // sin servidor de imágenes; los medios ya se entregan optimizados
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
