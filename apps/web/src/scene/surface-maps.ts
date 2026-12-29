import { resolveMaterialRef } from '@pascal-app/viewer'
import { type MeshStandardMaterial, RepeatWrapping, type Texture, TextureLoader } from 'three'
import { type Finish, FINISHES } from '../model/finishes.ts'
import { litRef, plainAndLit } from './build-scene.ts'

const loaded = new Map<string, Texture>()

function surfaceMap(folder: string, tile: number) {
  const key = `${folder} ${tile}`
  let map = loaded.get(key)
  if (!map) {
    map = new TextureLoader().load(`/textures/${folder}/surface.webp`)
    map.wrapS = map.wrapT = RepeatWrapping
    map.repeat.setScalar(1 / tile)
    map.anisotropy = 8
    loaded.set(key, map)
  }
  return map
}

/**
 * Pascal's own scene materials take a colour and a normal map only. It keeps one material for each finish and
 * hands out the same one everywhere, so the roughness and shade maps are added to that. What a saved design
 * stores, a finish's ID, does not change.
 *
 * Pascal lights up a lamp's own parts only if their material glows a little to begin with, so the lit ones do.
 */
export function addSurfaceMaps(recoloured: Finish[]) {
  for (const f of [...FINISHES, ...recoloured]) {
    for (const made of plainAndLit(f)) {
      const ref = `scene:${made.id}`
      const material = resolveMaterialRef(ref, { [made.id]: made }, 'rendered') as MeshStandardMaterial | null
      if (!material || material.userData.finish) continue
      // Pascal gives each lamp a copy of its material, and what is in here goes with it.
      material.userData.finish = f.id
      if (ref === litRef(f.id)) material.emissive.set('#ffdcb0').multiplyScalar(0.12)
      if (f.texture) {
        material.roughnessMap = material.aoMap = surfaceMap(f.texture, f.tile ?? 1)
        // Half on the map means the finish's own roughness.
        material.roughness = f.roughness * 2
      }
      material.needsUpdate = true
    }
  }
}
