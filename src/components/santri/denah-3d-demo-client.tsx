"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

function frame(obj: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { box, size, center };
}

function placeOnGround(obj: THREE.Object3D, x: number, z: number, targetHeight: number) {
  const { size, center, box } = frame(obj);
  const s = targetHeight / (size.y || 1);
  obj.scale.multiplyScalar(s);
  obj.position.x += x - center.x * s;
  obj.position.z += z - center.z * s;
  obj.position.y += -box.min.y * s;
}

export default function Denah3DDemoClient() {
  const host = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Memuat model Qoah Baharun…");
  const [immersive, setImmersive] = useState(false);

  async function enterLandscape() {
    try {
      await wrap.current?.requestFullscreen();
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      await orientation.lock?.("landscape");
      setImmersive(true);
    } catch {
      setImmersive(true);
    }
  }

  useEffect(() => {
    const onFs = () => setImmersive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbfd9e8);
    scene.fog = new THREE.Fog(0xbfd9e8, 120, 260);

    const camera = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.1, 500);
    camera.position.set(34, 22, 44);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 4, 0);
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.enableDamping = true;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7b, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(30, 45, 25);
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 48),
      new THREE.MeshStandardMaterial({ color: 0x9db98a })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    scene.add(ground);

    const mixers: THREE.AnimationMixer[] = [];
    const loader = new GLTFLoader();
    let cancelled = false;

    async function load(url: string) {
      const gltf = await loader.loadAsync(url);
      return gltf;
    }

    (async () => {
      try {
        const building = await load("https://res.cloudinary.com/dfc5djh5c/raw/upload/v1798567215/denah3d-demo/qoah-baharun.glb");
        if (cancelled) return;
        const b = building.scene;
        const bf = frame(b);
        const scale = 44 / (Math.max(bf.size.x, bf.size.z) || 1);
        b.scale.multiplyScalar(scale);
        b.position.x -= bf.center.x * scale;
        b.position.z -= bf.center.z * scale;
        b.position.y -= bf.box.min.y * scale;
        scene.add(b);
        const front = (bf.size.z * scale) / 2;
        const height = bf.size.y * scale;

        setStatus("Memuat maskot dan karakter…");
        const [mascot, character] = await Promise.all([
          load("https://res.cloudinary.com/dfc5djh5c/raw/upload/v1798567217/denah3d-demo/maskot-elang.glb"),
          load("https://res.cloudinary.com/dfc5djh5c/raw/upload/v1798567218/denah3d-demo/karakter-peci.glb"),
        ]);
        if (cancelled) return;

        const m = mascot.scene;
        placeOnGround(m, -5.5, front + 4.5, Math.max(3.2, height * 0.42));
        m.rotation.y = Math.PI;
        scene.add(m);

        const c = character.scene;
        placeOnGround(c, 3.5, front + 7.5, Math.max(2.4, height * 0.3));
        c.rotation.y = Math.PI * 0.92;
        scene.add(c);

        const play = (gltf: Awaited<ReturnType<typeof load>>, prefer: string[]) => {
          if (!gltf.animations.length) return;
          const mixer = new THREE.AnimationMixer(gltf.scene);
          const clip =
            gltf.animations.find((a) => prefer.some((p) => a.name.toLowerCase().includes(p))) ??
            gltf.animations[0];
          mixer.clipAction(clip).play();
          mixers.push(mixer);
        };
        play(mascot, ["lambaikan", "bicara"]);
        play(character, ["salam", "melambai", "berkedip"]);

        setStatus("");
      } catch {
        if (!cancelled) setStatus("Model belum berhasil dimuat. Periksa koneksi lalu muat ulang halaman.");
      }
    })();

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = clock.getDelta();
      mixers.forEach((m) => m.update(dt));
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    const onResize = () => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div ref={wrap} className="relative h-[100dvh] w-full overflow-hidden bg-sky-100">
      <div ref={host} className="absolute inset-0" />
      {!immersive ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-slate-950/45 px-6 text-center backdrop-blur-[2px]">
          <p className="text-2xl font-bold text-white">Qoah Abu Bakar Baharun</p>
          <p className="max-w-sm text-sm text-white/85">
            Demo denah 3D Siakad. Di HP, tampilan akan menjadi landscape dan bersih dari papan informasi.
          </p>
          <button
            type="button"
            onClick={enterLandscape}
            className="rounded-full bg-white px-6 py-3 text-base font-bold text-slate-900 shadow-lg active:scale-95"
          >
            Masuk Denah 3D
          </button>
        </div>
      ) : null}
      {status ? (
        <div className="absolute inset-x-0 bottom-6 mx-auto w-fit rounded-full bg-slate-900/80 px-4 py-2 text-sm text-white">
          {status}
        </div>
      ) : null}
    </div>
  );
}
