import * as THREE from "three";

/** Satu putaran langkah (dua langkah) dalam detik; dipilih agar kaki tidak tampak meluncur. */
const WALK_CYCLE = 0.78, RUN_CYCLE = 0.54;
const LEGS = /paha|lutut|kaki|rok_|pinggul|panggul|pinggang/i;
const degrees = THREE.MathUtils.degToRad;

/** Perbesar atau perkecil sebuah putaran tanpa mengubah porosnya. */
function scaled(q: THREE.Quaternion, factor: number, limit = Math.PI) {
  const w = Math.min(1, Math.abs(q.w)), angle = 2 * Math.acos(w), s = Math.sqrt(1 - w * w);
  if (s < 1e-5) return new THREE.Quaternion();
  const sign = q.w < 0 ? -1 : 1, axis = new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(sign / s).normalize();
  return new THREE.Quaternion().setFromAxisAngle(axis, Math.min(limit, angle * factor));
}
const between = (from: THREE.Quaternion, to: THREE.Quaternion) => from.clone().invert().multiply(to);

function keysOf(track: THREE.KeyframeTrack) { return Array.from(track.times, (_, i) => new THREE.Quaternion().fromArray(track.values, i * 4)); }
function meanOf(keys: THREE.Quaternion[]) {
  const sum = new THREE.Quaternion(0, 0, 0, 0);
  for (const q of keys) { const sign = q.dot(keys[0]) < 0 ? -1 : 1; sum.set(sum.x + q.x * sign, sum.y + q.y * sign, sum.z + q.z * sign, sum.w + q.w * sign); }
  return sum.normalize();
}
function meanVector(track: THREE.KeyframeTrack) {
  const mean = new THREE.Vector3();
  track.times.forEach((_, i) => mean.add(new THREE.Vector3().fromArray(track.values, i * 3)));
  return mean.divideScalar(track.times.length);
}
const nodeOf = (root: THREE.Object3D, track: THREE.KeyframeTrack) => THREE.PropertyBinding.findNode(root, THREE.PropertyBinding.parseTrackName(track.name).nodeName) as THREE.Object3D | undefined;
/** Nama sendi tanpa awalan acak dari editor 3D. */
const jointOf = (track: THREE.KeyframeTrack) => THREE.PropertyBinding.parseTrackName(track.name).nodeName.replace(/^.*__joint_/, "");

/**
 * Model hanya punya pose T dan animasi jalan. Pose berdiri diambil dari
 * sikap tangan rata-rata saat berjalan, dengan kaki lurus seperti aslinya.
 */
export function standClip(root: THREE.Object3D, walk: THREE.AnimationClip) {
  const times = [0, 1.7, 3.4];
  return new THREE.AnimationClip("berdiri", 3.4, walk.tracks.flatMap(track => {
    const node = nodeOf(root, track), legs = LEGS.test(jointOf(track)); if (!node) return [];
    if (track.name.endsWith(".quaternion")) {
      const keys = keysOf(track), mean = meanOf(keys), pose = legs ? node.quaternion.clone() : mean;
      // Tangan dan badan berayun sedikit sekali supaya tidak seperti patung.
      const sway = legs ? new THREE.Quaternion() : scaled(between(mean, keys[0]), 0.07);
      const values = [pose.clone().multiply(sway), pose.clone().multiply(sway.clone().invert()), pose.clone().multiply(sway)];
      return [new THREE.QuaternionKeyframeTrack(track.name, times, values.flatMap(q => q.toArray()))];
    }
    if (track.name.endsWith(".position")) return [new THREE.VectorKeyframeTrack(track.name, [0], (legs ? node.position : meanVector(track)).toArray())];
    return [];
  }));
}

/** Lari: langkah lebih lebar, lutut lebih tinggi, siku menekuk, dan badan lebih memantul. */
export function runClip(root: THREE.Object3D, walk: THREE.AnimationClip) {
  return new THREE.AnimationClip("lari", walk.duration, walk.tracks.flatMap(track => {
    const node = nodeOf(root, track), joint = jointOf(track); if (!node) return [];
    if (track.name.endsWith(".quaternion")) {
      const keys = keysOf(track), mean = meanOf(keys), rest = node.quaternion;
      const values = keys.map(q => {
        if (/siku/i.test(joint)) return rest.clone().multiply(scaled(between(rest, mean), 80 / 20, degrees(85))).multiply(scaled(between(mean, q), 1.4));
        if (/lutut/i.test(joint)) return rest.clone().multiply(scaled(between(rest, q), 1.6, degrees(95)));
        const factor = /bahu|lengan/i.test(joint) ? 1.5 : /paha|pinggul_/i.test(joint) ? 1.5 : /rok_/i.test(joint) ? 1.35 : /kaki/i.test(joint) ? 1.1 : 1.2;
        return mean.clone().multiply(scaled(between(mean, q), factor));
      });
      return [new THREE.QuaternionKeyframeTrack(track.name, Array.from(track.times), values.flatMap(q => q.toArray()))];
    }
    if (track.name.endsWith(".position")) {
      const mean = meanVector(track), bounce = /pinggul|panggul/i.test(joint) ? 1.8 : 1;
      return [new THREE.VectorKeyframeTrack(track.name, Array.from(track.times), Array.from(track.times).flatMap((_, i) => new THREE.Vector3().fromArray(track.values, i * 3).sub(mean).multiplyScalar(bounce).add(mean).toArray()))];
    }
    return [];
  }));
}

export interface CharacterMotion { update: (dt: number, moving: boolean, running: boolean) => void; stop: () => void }

/** Berdiri, berjalan, dan berlari dengan perpindahan halus. Mengembalikan null bila model tidak punya animasi jalan. */
export function createCharacterMotion(model: THREE.Object3D, clips: THREE.AnimationClip[], lean: THREE.Object3D): CharacterMotion | null {
  const walk = clips.find(c => /jalan/i.test(c.name)); if (!walk) return null;
  const mixer = new THREE.AnimationMixer(model);
  const actions = [standClip(model, walk), walk, runClip(model, walk)].map(clip => mixer.clipAction(clip).play());
  // Kedipan dan napas berjalan terus, asalkan tidak berebut sendi dengan gerak utama.
  const taken = new Set(walk.tracks.map(t => t.name)), ambient = clips.find(c => /berkedip|loop/i.test(c.name));
  const free = ambient?.tracks.filter(t => !taken.has(t.name)) ?? [];
  if (ambient && free.length) mixer.clipAction(new THREE.AnimationClip("latar", ambient.duration, free)).play();
  const weights = [1, 0, 0];
  const apply = () => actions.forEach((action, i) => action.setEffectiveWeight(weights[i]));
  apply(); mixer.update(0);
  return {
    update(dt, moving, running) {
      const target = !moving ? 0 : running ? 2 : 1, ease = 1 - Math.exp(-11 * dt);
      for (let i = 0; i < 3; i++) weights[i] += ((i === target ? 1 : 0) - weights[i]) * ease;
      apply();
      // Jalan dan lari selalu di langkah yang sama, jadi perpindahannya tidak tersandung.
      const share = weights[1] + weights[2], run = share > 1e-3 ? weights[2] / share : 0;
      const pace = walk.duration / THREE.MathUtils.lerp(WALK_CYCLE, RUN_CYCLE, run);
      actions[1].setEffectiveTimeScale(pace); actions[2].setEffectiveTimeScale(pace);
      if (!moving && share < 0.02) { actions[1].time = 0; actions[2].time = 0; }
      lean.rotation.x = weights[2] * 0.16;
      mixer.update(dt);
    },
    stop() { mixer.stopAllAction(); mixer.uncacheRoot(model); },
  };
}
