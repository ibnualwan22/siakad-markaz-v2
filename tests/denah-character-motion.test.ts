import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { WebIO, getBounds } from "@gltf-transform/core";
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureTransform } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { createCharacterMotion, runClip, standClip } from "../src/components/santri/denah-character-motion";

const turn = (axis: [number, number, number], deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis), THREE.MathUtils.degToRad(deg));
/** Tiruan rangka: pose asli T, animasi jalan menurunkan tangan 64° lalu mengayun. */
function rig() {
  const model = new THREE.Group(), names = ["bahu_L", "siku_L", "pinggul_L", "lutut_L", "mata_L"];
  for (const name of names) { const joint = new THREE.Object3D(); joint.name = `item_x__joint_${name}`; model.add(joint); }
  const times = [0, 0.3, 0.6, 0.9, 1.2], swing = [0, 1, 0, -1, 0];
  const track = (name: string, at: (s: number) => THREE.Quaternion) => new THREE.QuaternionKeyframeTrack(`item_x__joint_${name}.quaternion`, times, swing.flatMap(s => at(s).toArray()));
  const walk = new THREE.AnimationClip("item_x: Berjalan", 1.2, [
    track("bahu_L", s => turn([0, 0, 1], -64).multiply(turn([1, 0, 0], s * 24))), track("siku_L", s => turn([1, 0, 0], -20 - s * 8)),
    track("pinggul_L", s => turn([1, 0, 0], s * 25)), track("lutut_L", s => turn([1, 0, 0], 24 + s * 20)),
  ]);
  const blink = new THREE.AnimationClip("item_x: Berkedip", 4, [new THREE.QuaternionKeyframeTrack("item_x__joint_mata_L.quaternion", [0, 2, 4], [0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1])]);
  const angle = (name: string) => THREE.MathUtils.radToDeg(model.getObjectByName(`item_x__joint_${name}`)!.quaternion.angleTo(new THREE.Quaternion()));
  return { model, walk, blink, angle };
}

test("standing lowers the arms from the T-pose and keeps the legs straight", () => {
  const { model, walk, blink, angle } = rig(), motion = createCharacterMotion(model, [blink, walk], new THREE.Group())!;
  for (let i = 0; i < 60; i++) motion.update(1 / 30, false, false);
  assert.ok(Math.abs(angle("bahu_L") - 64) < 4, `tangan ${angle("bahu_L")}`);
  assert.ok(angle("lutut_L") < 0.5 && angle("pinggul_L") < 0.5);
});

test("running bends the elbows and lifts the knees more than walking, and leans forward", () => {
  const peak = (running: boolean) => {
    const { model, walk, angle } = rig(), lean = new THREE.Group(), motion = createCharacterMotion(model, [walk], lean)!;
    let elbow = 0, knee = 0;
    for (let i = 0; i < 120; i++) { motion.update(1 / 60, true, running); if (i > 60) { elbow = Math.max(elbow, angle("siku_L")); knee = Math.max(knee, angle("lutut_L")); } }
    return { elbow, knee, lean: lean.rotation.x };
  };
  const walk = peak(false), run = peak(true);
  assert.ok(walk.elbow < 30 && run.elbow > 75, `siku ${walk.elbow} / ${run.elbow}`);
  assert.ok(run.knee > walk.knee * 1.3); assert.ok(walk.lean < 0.01 && run.lean > 0.12);
});

test("generated clips stay finite, and a model without a walk is left alone", () => {
  const { model, walk, blink } = rig();
  for (const clip of [standClip(model, walk), runClip(model, walk)]) for (const track of clip.tracks) assert.ok(Array.from(track.values).every(Number.isFinite));
  assert.equal(createCharacterMotion(model, [blink], new THREE.Group()), null);
});

test("bundled characters carry no editor floor and stay light", async () => {
  await MeshoptDecoder.ready;
  const io = new WebIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureTransform]).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  for (const [name, clip] of [["santri-peci", "jalan"], ["santri-hijab", "jalan"], ["maskot-elang", "lambaikan"]]) {
    const data = readFileSync(`public/models/markaz/karakter/${name}.glb`), doc = await io.readBinary(new Uint8Array(data)), { min, max } = getBounds(doc.getRoot().listScenes()[0]);
    assert.ok(data.length < 800_000); assert.ok(max[0] - min[0] < 2 && max[2] - min[2] < 2, `${name} masih membawa alas`);
    assert.ok(doc.getRoot().listAnimations().some(a => a.getName().toLowerCase().includes(clip)));
  }
});
