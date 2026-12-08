"""
Genera las ILUSTRACIONES DE EJEMPLO de /public/media (SVG ligeros).
Reemplázalas por fotos/videos reales y actualiza src/content/media.ts.
Uso:  python scripts/generar-ilustraciones.py
"""
import os, random

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "media")
os.makedirs(OUT, exist_ok=True)


def house(worn: bool, w=1600, h=1000):
    rnd = random.Random(7)
    if worn:
        sky = ("#3b4252", "#6b6f78")
        wall, wall2, trim, roof, door, glass = "#b3a68e", "#9c8f78", "#7d7a73", "#4b4744", "#5d5246", "#3a3f46"
        grass = "#5b6142"
    else:
        sky = ("#0b1a3a", "#3f6fd8")
        wall, wall2, trim, roof, door, glass = "#F3F1EC", "#1E2B47", "#FFFFFF", "#1a1f29", "#2563FF", "#ffd58a"
        grass = "#2f5a36"
    s = []
    s.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice">')
    s.append(f'''<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{sky[0]}"/><stop offset="1" stop-color="{sky[1]}"/></linearGradient>
<linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{grass}"/><stop offset="1" stop-color="#11160f"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd58a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient>
<pattern id="siding" width="40" height="22" patternUnits="userSpaceOnUse"><rect width="40" height="22" fill="{wall2}"/><rect y="20" width="40" height="2" fill="#000" opacity=".18"/></pattern>
<filter id="rough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
</defs>''')
    s.append(f'<rect width="{w}" height="{h}" fill="url(#sky)"/>')
    if not worn:
        for _ in range(40):
            x, y, r = rnd.randint(0, w), rnd.randint(0, 380), rnd.uniform(.8, 2)
            s.append(f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="#fff" opacity="{rnd.uniform(.3,.8):.2f}"/>')
    # árboles al fondo
    for x in (120, 260, 1380, 1500):
        s.append(f'<ellipse cx="{x}" cy="700" rx="120" ry="190" fill="#0f1a14" opacity=".75"/>')
    # suelo
    s.append(f'<rect y="790" width="{w}" height="{h-790}" fill="url(#ground)"/>')
    s.append(f'<path d="M640 1000 L760 830 L900 830 L1060 1000Z" fill="#9a958c" opacity=".55"/>')
    # cochera
    s.append(f'<rect x="1040" y="560" width="300" height="240" fill="{wall}"/>')
    s.append(f'<path d="M1020 570 L1190 470 L1360 570Z" fill="{roof}"/>')
    s.append(f'<rect x="1080" y="620" width="220" height="180" fill="{trim}"/>')
    for i in range(6):
        s.append(f'<rect x="1088" y="{628+i*29}" width="204" height="24" fill="{"#dfe3ea" if not worn else "#8f8a80"}"/>')
    # cuerpo principal (2 pisos)
    s.append(f'<rect x="420" y="430" width="640" height="370" fill="{wall}"/>')
    s.append(f'<rect x="420" y="250" width="640" height="190" fill="url(#siding)"/>')
    s.append(f'<rect x="410" y="428" width="660" height="16" fill="{trim}"/>')
    s.append(f'<path d="M380 262 L740 90 L1100 262Z" fill="{roof}"/>')
    s.append(f'<path d="M380 262 L740 90 L1100 262" fill="none" stroke="{trim}" stroke-width="12"/>')
    s.append(f'<rect x="420" y="250" width="640" height="550" fill="url(#shade)"/>')
    # ventanas
    def window(x, y, ww, hh):
        out = []
        if not worn:
            out.append(f'<ellipse cx="{x+ww/2}" cy="{y+hh/2}" rx="{ww}" ry="{hh}" fill="url(#glow)"/>')
        out.append(f'<rect x="{x-10}" y="{y-10}" width="{ww+20}" height="{hh+20}" fill="{trim}"/>')
        out.append(f'<rect x="{x}" y="{y}" width="{ww}" height="{hh}" fill="{glass}"/>')
        out.append(f'<rect x="{x+ww/2-3}" y="{y}" width="6" height="{hh}" fill="{trim}"/>')
        out.append(f'<rect x="{x}" y="{y+hh/2-3}" width="{ww}" height="6" fill="{trim}"/>')
        out.append(f'<rect x="{x-16}" y="{y+hh+8}" width="{ww+32}" height="12" fill="{trim}"/>')
        return "".join(out)
    for x in (480, 680, 880):
        s.append(window(x, 300, 120, 100))
    s.append(window(480, 520, 150, 150))
    s.append(window(860, 520, 150, 150))
    # puerta
    s.append(f'<rect x="690" y="560" width="110" height="240" fill="{trim}"/>')
    s.append(f'<rect x="702" y="572" width="86" height="228" fill="{door}"/>')
    s.append(f'<circle cx="772" cy="690" r="6" fill="#e9c46a"/>')
    s.append(f'<rect x="660" y="798" width="170" height="18" fill="#7c776f"/>')
    # arbustos
    for x in (450, 560, 930, 1020):
        c = "#1f3b25" if not worn else "#4a4f35"
        s.append(f'<ellipse cx="{x}" cy="800" rx="70" ry="42" fill="{c}"/>')
    if worn:
        # manchas, humedad y pintura descascarada
        for _ in range(26):
            x, y = rnd.randint(430, 1330), rnd.randint(450, 780)
            if 690 < x < 800 and y > 560:
                continue
            rx, ry = rnd.randint(14, 60), rnd.randint(10, 40)
            s.append(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#5f5444" opacity="{rnd.uniform(.15,.35):.2f}"/>')
        for _ in range(16):
            x, y = rnd.randint(440, 1320), rnd.randint(440, 760)
            pts = " ".join(f"{x+rnd.randint(-28,28)},{y+rnd.randint(-18,18)}" for _ in range(7))
            s.append(f'<polygon points="{pts}" fill="#d8cfbf" opacity=".85"/>')
        for x in (500, 560, 900, 940):  # escurrimientos bajo ventanas
            s.append(f'<rect x="{x}" y="690" width="{rnd.randint(6,14)}" height="{rnd.randint(50,100)}" fill="#4d4436" opacity=".3"/>')
        s.append(f'<rect x="420" y="250" width="920" height="550" filter="url(#rough)" opacity=".5"/>')
        s.append(f'<rect width="{w}" height="{h}" fill="#3a3326" opacity=".18"/>')
    s.append("</svg>")
    return "".join(s)


def nested(worn, x, y, w, h, prefix):
    """Incrusta la casa dentro de otro SVG (un <img> SVG no carga archivos externos)."""
    svg = house(worn)
    for i in ("sky", "shade", "ground", "glow", "siding", "rough"):
        svg = svg.replace(f'id="{i}"', f'id="{prefix}{i}"').replace(f"url(#{i})", f"url(#{prefix}{i})")
    return svg.replace("<svg ", f'<svg x="{x}" y="{y}" width="{w}" height="{h}" ', 1).replace(' xmlns="http://www.w3.org/2000/svg"', "", 1)


def ad(kind: int):
    W, H = 1080, 1920
    bg = ["#0b1222", "#0e1530", "#101a2e"][kind]
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2563FF"/><stop offset="1" stop-color="#60A5FA"/></linearGradient></defs>',
         f'<rect width="{W}" height="{H}" fill="{bg}"/>']
    font = 'font-family="Arial Black,Arial,sans-serif" font-weight="900"'
    if kind == 0:
        s.append(nested(True, -260, 260, 1600, 700, "a"))
        s.append(nested(False, -260, 980, 1600, 700, "b"))
        s.append(f'<rect x="60" y="300" width="230" height="74" rx="37" fill="#080A0F" opacity=".8"/><text x="175" y="350" text-anchor="middle" fill="#fff" font-size="38" {font}>ANTES</text>')
        s.append(f'<rect x="60" y="1020" width="280" height="74" rx="37" fill="#2563FF"/><text x="200" y="1070" text-anchor="middle" fill="#fff" font-size="38" {font}>DESPUÉS</text>')
        s.append(f'<text x="540" y="200" text-anchor="middle" fill="#fff" font-size="76" {font}>¿TU FACHADA</text><text x="540" y="230" dy="60" text-anchor="middle" fill="#60A5FA" font-size="64" {font}>SE VE ASÍ?</text>')
    elif kind == 1:
        s.append(f'<rect x="0" y="0" width="{W}" height="{H}" fill="#c9c2b4"/>')
        s.append(f'<path d="M0 0 H640 C600 400 700 800 620 1200 C560 1500 660 1700 600 1920 H0Z" fill="#F3F1EC"/>')
        s.append(f'<rect x="560" y="820" width="200" height="110" rx="20" fill="url(#g)" transform="rotate(-8 660 875)"/>')
        s.append(f'<rect x="652" y="930" width="22" height="420" rx="10" fill="#222" transform="rotate(-8 660 875)"/>')
        s.append(f'<rect x="0" y="1500" width="{W}" height="420" fill="#080A0F" opacity=".85"/>')
        s.append(f'<text x="70" y="1640" fill="#fff" font-size="74" {font}>DE GRIS A NUEVO</text><text x="70" y="1740" fill="#60A5FA" font-size="56" {font}>EN 15 SEGUNDOS ▶</text>')
    else:
        s.append(nested(False, -300, 0, 1700, 1920, "c"))
        s.append(f'<rect width="{W}" height="{H}" fill="#080A0F" opacity=".55"/>')
        s.append(f'<text x="540" y="760" text-anchor="middle" fill="#fff" font-size="90" {font}>PINTA TU CASA</text><text x="540" y="870" text-anchor="middle" fill="#fff" font-size="90" {font}>ANTES DE</text><text x="540" y="990" text-anchor="middle" fill="#60A5FA" font-size="110" {font}>LAS LLUVIAS</text>')
        s.append(f'<rect x="240" y="1120" width="600" height="110" rx="55" fill="url(#g)"/><text x="540" y="1192" text-anchor="middle" fill="#fff" font-size="46" {font}>COTIZA GRATIS</text>')
    s.append('<text x="540" y="1880" text-anchor="middle" fill="#fff" opacity=".45" font-family="monospace" font-size="28">EJEMPLO ILUSTRATIVO</text></svg>')
    return "".join(s)


def gallery(kind: int):
    W = H = 800
    if kind == 0:  # interior
        body = f'<rect width="{W}" height="{H}" fill="#E9E6E0"/><rect y="560" width="{W}" height="240" fill="#8b6b4f"/><rect x="0" y="0" width="300" height="560" fill="#2B3A55"/><rect x="420" y="140" width="260" height="230" fill="#fff"/><rect x="434" y="154" width="232" height="202" fill="#a7c3ef"/><rect x="380" y="430" width="340" height="140" rx="20" fill="#d9d3c8"/>'
    elif kind == 1:  # comercial
        body = f'<rect width="{W}" height="{H}" fill="#3f6fd8"/><rect x="60" y="200" width="680" height="520" fill="#F3F1EC"/><rect x="60" y="200" width="680" height="90" fill="#2563FF"/><text x="400" y="262" text-anchor="middle" fill="#fff" font-family="Arial Black,Arial" font-size="48">LOCAL</text><rect x="110" y="340" width="260" height="300" fill="#1e2b47"/><rect x="430" y="340" width="260" height="380" fill="#1e2b47"/><rect y="720" width="{W}" height="80" fill="#2a2d33"/>'
    else:  # detalle molduras
        body = f'<rect width="{W}" height="{H}" fill="#1E2B47"/><rect x="100" y="100" width="600" height="600" fill="none" stroke="#fff" stroke-width="40"/><rect x="190" y="190" width="420" height="420" fill="none" stroke="#fff" stroke-width="14"/><rect x="300" y="-20" width="40" height="300" rx="8" fill="#2563FF" transform="rotate(35 320 130)"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">{body}<text x="400" y="780" text-anchor="middle" fill="#fff" opacity=".5" font-family="monospace" font-size="22">EJEMPLO</text></svg>'


files = {
    "casa-antes.svg": house(True),
    "casa-despues.svg": house(False),
    "anuncio-1.svg": ad(0),
    "anuncio-2.svg": ad(1),
    "anuncio-3.svg": ad(2),
    "trabajo-1.svg": gallery(0),
    "trabajo-2.svg": gallery(1),
    "trabajo-3.svg": gallery(2),
}
for name, svg in files.items():
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        f.write(svg)
    print(name, len(svg) // 1024, "KB")
