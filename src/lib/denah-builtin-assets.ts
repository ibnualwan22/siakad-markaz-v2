import manifest from "../../public/models/markaz/manifest.json";
import type { SceneAsset } from "./denah-scene";

export const BUILTIN_ASSETS = manifest as SceneAsset[];

export function withBuiltinAssets(assets: SceneAsset[]) {
  return [...BUILTIN_ASSETS, ...assets.filter(asset => !BUILTIN_ASSETS.some(b => b.id === asset.id))];
}
