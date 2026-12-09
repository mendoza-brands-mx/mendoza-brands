"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Pintor 3D (three.js) que pinta una pared por franjas con un rodillo.
 * - three.js se descarga solo cuando la escena se acerca a la pantalla.
 * - Se detiene fuera de pantalla y en pestañas ocultas.
 * - Con "reducir movimiento" se muestra un único cuadro estático.
 */
export default function PainterScene({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        import("three").then((THREE) => {
          if (cancelled) return;
          cleanup = mount(THREE, host, () => setReady(true));
        });
      },
      { rootMargin: "300px" },
    );
    io.observe(host);

    return () => {
      cancelled = true;
      io.disconnect();
      cleanup?.();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label="Animación 3D: un pintor pinta una pared con rodillo"
      className={`relative ${className}`}
    >
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 grid place-items-center transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
      >
        <span className="size-10 animate-pulse rounded-full bg-electric/40 blur-md" />
      </div>
    </div>
  );
}

type Three = typeof import("three");

// Colores de pintura que se van alternando: la pared pintada pasa a ser la base de la siguiente pasada.
const PAINTS = ["#4b5160", "#2563FF", "#EDE8DD", "#60A5FA"];

function mount(THREE: Three, host: HTMLDivElement, onReady: () => void) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  const target = new THREE.Vector3(0.1, 1.4, 0.3);
  const camBase = new THREE.Vector3(4.4, 2.3, 7.4);

  // Luces
  scene.add(new THREE.HemisphereLight("#cfe0ff", "#0b0e15", 1.1));
  const sun = new THREE.DirectionalLight("#ffffff", 2.2);
  sun.position.set(4, 7, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -5;
  sun.shadow.camera.right = 5;
  sun.shadow.camera.top = 5;
  sun.shadow.camera.bottom = -2;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rim = new THREE.PointLight("#2563FF", 18, 12);
  rim.position.set(-3.5, 2.5, 3);
  scene.add(rim);

  const mat = (color: string, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
  const add = <T extends import("three").Mesh>(m: T, parent: import("three").Object3D = scene) => {
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Piso
  // Piso transparente: solo recibe sombras, así se funde con el fondo de la sección
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.ShadowMaterial({ opacity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Pared
  const WALL_W = 4.2;
  const WALL_H = 3;
  const COLS = 7;
  const COL_W = WALL_W / COLS;
  const LEFT = -WALL_W / 2;
  const wallMat = mat(PAINTS[0], 0.95);
  const wall = add(new THREE.Mesh(new THREE.BoxGeometry(WALL_W, WALL_H, 0.12), wallMat));
  wall.position.set(0, WALL_H / 2, -0.06);
  // Zoclo
  const trim = add(new THREE.Mesh(new THREE.BoxGeometry(WALL_W + 0.04, 0.12, 0.16), mat("#e7e3da", 0.6)));
  trim.position.set(0, 0.06, -0.02);

  // Pintura: lo ya pintado + la franja en curso (planos anclados abajo a la izquierda)
  const paintGeo = new THREE.PlaneGeometry(1, 1);
  paintGeo.translate(0.5, 0.5, 0);
  const paintMat = new THREE.MeshStandardMaterial({ color: PAINTS[1], roughness: 0.55 });
  const done = new THREE.Mesh(paintGeo, paintMat);
  done.position.set(LEFT, 0, 0.004);
  done.receiveShadow = true;
  scene.add(done);
  const stripe = new THREE.Mesh(paintGeo, paintMat);
  stripe.position.set(LEFT, 0, 0.006);
  stripe.receiveShadow = true;
  scene.add(stripe);

  // Cubeta de pintura
  const bucket = add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.36, 24), mat("#d9dde6", 0.4)));
  bucket.position.set(-2.55, 0.18, 1.1);
  const bucketPaint = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), paintMat);
  bucketPaint.rotation.x = -Math.PI / 2;
  bucketPaint.position.set(-2.55, 0.355, 1.1);
  scene.add(bucketPaint);

  // Pintor
  const painter = new THREE.Group();
  scene.add(painter);
  const skin = mat("#c98d66", 0.7);
  const overall = mat("#f1efe9", 0.9);
  const pants = mat("#1e2430", 0.9);
  const blue = mat("#2563FF", 0.6);
  for (const x of [-0.13, 0.13]) {
    const leg = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.5, 6, 12), pants), painter);
    leg.position.set(x, 0.4, 0);
    const boot = add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.32), mat("#2a2a2a", 0.7)), painter);
    boot.position.set(x, 0.05, -0.04);
  }
  const torso = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.42, 6, 16), overall), painter);
  torso.position.set(0, 1.06, 0);
  for (const x of [-0.12, 0.12]) {
    const strap = add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.54), blue), painter);
    strap.position.set(x, 1.22, 0);
  }
  const head = add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), skin), painter);
  head.position.set(0, 1.62, 0);
  const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.215, 0.13, 24), blue), painter);
  cap.position.set(0, 1.75, 0);
  const brim = add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.2), blue), painter);
  brim.position.set(0, 1.7, -0.25);

  // Brazos y palo del rodillo: cilindros que se estiran entre dos puntos
  const limbGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  const armR = add(new THREE.Mesh(limbGeo, overall));
  const armL = add(new THREE.Mesh(limbGeo, overall));
  const pole = add(new THREE.Mesh(limbGeo, mat("#a7744a", 0.6)));
  const handR = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), skin));
  const handL = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), skin));
  const roller = new THREE.Group();
  scene.add(roller);
  const rollerBody = add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, COL_W * 0.92, 20), paintMat), roller);
  rollerBody.rotation.z = Math.PI / 2;
  const frame = add(new THREE.Mesh(new THREE.BoxGeometry(COL_W * 0.95, 0.02, 0.02), mat("#9aa3b5", 0.3)), roller);
  frame.position.z = 0.1;

  const UP = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  const limb = (m: import("three").Mesh, a: import("three").Vector3, b: import("three").Vector3, r: number) => {
    tmp.subVectors(b, a);
    const len = tmp.length();
    m.position.copy(a).addScaledVector(tmp, 0.5);
    m.scale.set(r, len, r);
    m.quaternion.setFromUnitVectors(UP, tmp.normalize());
  };

  // Estado de la animación
  const STROKE = 2.3; // s por franja
  const HOLD = 1.4; // s de pausa con la pared terminada
  let paintIndex = 1;
  let elapsed = reduce ? STROKE * 3.4 : 0;

  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const R = new THREE.Vector3();
  const S = new THREE.Vector3();
  const SL = new THREE.Vector3();
  const H = new THREE.Vector3();
  const HL = new THREE.Vector3();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function nextColors() {
    wallMat.color.set(PAINTS[paintIndex]);
    paintIndex = (paintIndex + 1) % PAINTS.length;
    paintMat.color.set(PAINTS[paintIndex]);
  }

  function update(dt: number) {
    elapsed += dt;
    const cycle = COLS * STROKE + HOLD;
    if (elapsed >= cycle) {
      elapsed -= cycle;
      nextColors();
    }

    const col = Math.min(COLS, Math.floor(elapsed / STROKE));
    const t = col >= COLS ? 1 : (elapsed - col * STROKE) / STROKE;
    const lowY = 0.32;
    const highY = WALL_H - 0.28;
    let ry = lowY;
    let shift = 0;
    let z = 0.09;
    if (col < COLS) {
      if (t < 0.45) ry = lerp(lowY, highY, ease(t / 0.45));
      else if (t < 0.85) ry = lerp(highY, lowY, ease((t - 0.45) / 0.4));
      else {
        shift = ease((t - 0.85) / 0.15);
        z = 0.09 + Math.sin(shift * Math.PI) * 0.25;
      }
    }

    // Pintura
    const painted = Math.min(col, COLS);
    done.scale.set(Math.max(0.0001, painted * COL_W), WALL_H, 1);
    done.visible = painted > 0;
    if (col < COLS) {
      const reached = t < 0.45 ? ry + 0.08 : WALL_H;
      stripe.visible = true;
      stripe.position.x = LEFT + col * COL_W;
      stripe.scale.set(COL_W, Math.min(WALL_H, reached), 1);
    } else stripe.visible = false;

    // Rodillo: centro de la franja actual (desliza a la siguiente al final)
    const colX = LEFT + (Math.min(col, COLS - 1) + 0.5) * COL_W;
    const rx = col < COLS ? colX + shift * COL_W * (col < COLS - 1 ? 1 : 0) : colX;
    R.set(rx, ry, z);
    roller.position.copy(R);
    roller.rotation.x = -elapsed * 6 * (t < 0.45 ? 1 : -1);

    // Pintor: sigue al rodillo, un poco a la derecha, con balanceo al caminar
    const px = rx + 0.32;
    painter.position.set(px, Math.abs(Math.sin(shift * Math.PI)) * 0.05, 1.15);
    const crouch = (1 - (ry - lowY) / (highY - lowY)) * 0.06;
    painter.position.y -= crouch;
    painter.rotation.y = Math.sin(elapsed * 0.9) * 0.06;

    painter.updateMatrixWorld();
    S.set(0.33, 1.34, 0).applyMatrix4(painter.matrixWorld);
    SL.set(-0.33, 1.34, 0).applyMatrix4(painter.matrixWorld);
    H.copy(S).lerp(R, 0.42);
    H.y = Math.min(H.y, 1.75);
    HL.copy(H).lerp(R, 0.28);
    limb(armR, S, H, 0.075);
    limb(armL, SL, HL, 0.075);
    limb(pole, H.clone().addScaledVector(tmp.subVectors(H, R).normalize(), 0.12), R, 0.022);
    handR.position.copy(H);
    handL.position.copy(HL);
  }

  // Tamaño
  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // En pantallas angostas alejamos la cámara para que quepa la pared completa
    const fit = Math.max(1, 0.9 / camera.aspect);
    camera.position.copy(camBase).sub(target).multiplyScalar(fit).add(target);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const onPointer = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
  };
  if (!reduce) window.addEventListener("pointermove", onPointer, { passive: true });

  const render = () => {
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    const fit = Math.max(1, 0.9 / camera.aspect);
    camera.position.copy(camBase).sub(target).multiplyScalar(fit).add(target);
    camera.position.x += pointer.x * 0.6;
    camera.position.y -= pointer.y * 0.35;
    camera.lookAt(target);
    renderer.render(scene, camera);
  };

  // Bucle: solo cuando es visible
  let raf = 0;
  let last = 0;
  let visible = false;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    update(dt);
    render();
  };
  const start = () => {
    if (reduce || raf || !visible || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const vis = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) start();
    else stop();
  });
  vis.observe(host);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVis);

  update(0);
  render();
  onReady();

  return () => {
    stop();
    vis.disconnect();
    ro.disconnect();
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pointermove", onPointer);
    scene.traverse((o) => {
      const m = o as import("three").Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((x) => x.dispose());
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
  };
}
