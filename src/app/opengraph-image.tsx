import { ImageResponse } from "next/og";
import { readFileSync } from "node:fs";
import { palette, site } from "@/config/site";

const logo = `data:image/png;base64,${readFileSync("public/favicon.png").toString("base64")}`;

export const dynamic = "force-static";
export const alt = `${site.name} — Marketing para pintores`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: `radial-gradient(circle at 15% 20%, ${palette.electric}66, transparent 55%), ${palette.ink}`,
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 800 }}>
          <img src={logo} width={84} height={84} alt="" />
          {site.name}
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 900, lineHeight: 1, letterSpacing: -2 }}>
          <span>TÚ PINTAS CASAS.</span>
          <span style={{ color: palette.glow }}>NOSOTROS TE TRAEMOS CLIENTES.</span>
        </div>
        <div style={{ fontSize: 28, color: palette.muted }}>Publicidad y generación de prospectos para negocios de pintura</div>
      </div>
    ),
    size,
  );
}
