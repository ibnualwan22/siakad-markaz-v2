import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** One Roblox stud; the classic body is five studs tall. */
const S = 0.35;

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}
/** Woven check of a sarong, with the plain darker panel ("tumpal") at the back. */
function sarongTexture() {
  return canvasTexture(256, 256, ctx => {
    ctx.fillStyle = "#14614f"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 64) {
      for (const [offset, width, color] of [[6, 20, "rgba(8,46,40,.6)"], [34, 5, "rgba(244,236,205,.85)"], [44, 3, "rgba(226,178,74,.9)"]] as const) {
        ctx.fillStyle = color; ctx.fillRect(i + offset, 0, width, 256); ctx.fillRect(0, i + offset, 256, width);
      }
    }
  });
}
function faceTexture() {
  return canvasTexture(256, 256, ctx => {
    ctx.fillStyle = "#c98f62"; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#241a15";
    for (const x of [92, 164]) { ctx.beginPath(); ctx.ellipse(x, 112, 11, 18, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#ffffff";
    for (const x of [96, 168]) { ctx.beginPath(); ctx.arc(x, 105, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = "#241a15"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(128, 132, 38, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
  });
}

/** Roblox-style santri: peci, white koko shirt and a checked sarong. Front faces +z. */
export function createCharacter() {
  const avatar = new THREE.Group(), body = new THREE.Group(); avatar.add(body);
  const paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
  const skin = paint(0xc98f62), shirt = paint(0xf5f3ea), trim = paint(0x1f7a68), black = paint(0x1d1f24), sandal = paint(0x4a3324);
  function block(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, parent: THREE.Object3D = body, radius = 0.045) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w * S, h * S, d * S, 2, radius), material);
    mesh.position.set(x * S, y * S, z * S); parent.add(mesh); return mesh;
  }
  block(2, 2, 1, 0, 3, 0, shirt);
  block(0.34, 1.1, 0.06, 0, 3.4, 0.5, trim, body, 0.008);
  for (const y of [3.75, 3.4, 3.05]) block(0.1, 0.1, 0.05, 0, y, 0.545, shirt, body, 0.006);
  block(0.95, 0.16, 0.9, 0, 4.04, 0, trim, body, 0.02);

  const head = new THREE.Group(); head.position.y = 4.08 * S; body.add(head);
  const skull = new THREE.Mesh(new THREE.CylinderGeometry(0.6 * S, 0.6 * S, 1.1 * S, 24), skin);
  skull.position.y = 0.55 * S; head.add(skull);
  // Only the front third of the cylinder carries the face.
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.606 * S, 0.606 * S, 1.02 * S, 16, 1, true, -Math.PI / 3, Math.PI * 2 / 3), new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.75 }));
  face.position.y = 0.55 * S; head.add(face);
  const peci = new THREE.Mesh(new THREE.CylinderGeometry(0.6 * S, 0.66 * S, 0.62 * S, 24), black);
  peci.position.y = 1.24 * S; head.add(peci);

  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group(); arm.position.set(side * 1.5 * S, 3.85 * S, 0); body.add(arm);
    block(0.96, 1.5, 0.96, 0, -0.6, 0, shirt, arm); block(0.98, 0.14, 0.98, 0, -1.3, 0, trim, arm, 0.015);
    block(0.9, 0.5, 0.9, 0, -1.6, 0, skin, arm); return arm;
  });
  const legs = [-1, 1].map(side => {
    const leg = new THREE.Group(); leg.position.set(side * 0.46 * S, 2 * S, 0); body.add(leg);
    block(0.6, 0.6, 0.6, 0, -1.6, 0, skin, leg); block(0.74, 0.16, 1.1, 0, -1.92, 0.14, sandal, leg, 0.02); return leg;
  });

  // The cloth is one closed skirt; its hem stretches to follow the stride.
  const cloth = new THREE.BoxGeometry(2.06 * S, 1.72 * S, 1.08 * S, 4, 6, 2).translate(0, -0.86 * S, 0);
  const rest = Float32Array.from(cloth.getAttribute("position").array);
  const map = sarongTexture(), sarong = new THREE.Mesh(cloth, [0, 1, 2, 3, 4, 5].map(i => new THREE.MeshStandardMaterial({ map, roughness: 0.95, color: i === 5 ? 0xa8b8b0 : 0xffffff })));
  sarong.position.y = 2.1 * S; body.add(sarong);
  block(2.1, 0.24, 1.12, 0, 2.06, 0, trim, body, 0.02);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.52, 24), new THREE.MeshBasicMaterial({ color: 0x152c26, transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.04; avatar.add(shadow);

  // The soft disc above is its own shadow; trees and houses still shade the body.
  body.traverse(node => { node.receiveShadow = true; });
  let blend = 0, time = 0;
  function drape(swing: number) {
    const position = cloth.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2], low = Math.min(1, -y / (1.72 * S));
      // Each half follows its own leg; the front and back stay apart so knees never poke through.
      const stride = -Math.sign(x) * Math.min(1, Math.abs(x) / (0.5 * S)) * swing * 0.62 * S * low * low;
      position.setXYZ(i, x * (1 + 0.08 * low), y, z * (1 + 0.12 * low + Math.abs(swing) * 0.35 * low) + stride);
    }
    position.needsUpdate = true; cloth.computeVertexNormals();
  }
  drape(0);
  return {
    avatar,
    /** The built-in figure, without the soft shadow under its feet. */
    body,
    animate(phase: number, moving: boolean, dt: number, sprinting: boolean) {
      blend += ((moving ? 1 : 0) - blend) * (1 - Math.exp(-12 * dt)); time += dt;
      const swing = Math.sin(phase) * blend, reach = sprinting ? 1.05 : 0.7;
      arms[0].rotation.x = swing * reach; arms[1].rotation.x = -swing * reach;
      arms[0].rotation.z = -0.04 - Math.sin(time * 1.8) * 0.015; arms[1].rotation.z = -arms[0].rotation.z;
      // A sarong shortens the stride, so feet swing less than arms.
      legs[0].rotation.x = -swing * 0.38; legs[1].rotation.x = swing * 0.38;
      body.position.y = Math.abs(Math.sin(phase)) * 0.045 * blend; body.rotation.x = (sprinting ? 0.12 : 0.03) * blend;
      head.rotation.y = Math.sin(time * 0.7) * 0.12 * (1 - blend);
      if (blend > 0.001) drape(swing);
    },
  };
}
