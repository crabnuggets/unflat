import { resolveMaterialRef } from '@pascal-app/viewer'
import { type MeshStandardMaterial, RepeatWrapping, type Texture, TextureLoader, type WebGLRenderer } from 'three'
import type { Finish } from '../model/finishes.ts'
import { useStore } from '../state/store.ts'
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

/** Pictures being decoded in the background, by the texture that they are for. Null until one is done. */
const decoding = new Map<Texture, ImageBitmap | null>()

/**
 * Decodes a texture's picture in the background. The page would otherwise do it itself, one after another, when it
 * first draws with them. That held up the first picture by about 2 seconds.
 */
async function decode(map: Texture | null, name: string) {
  if (!map || map.image || decoding.has(map)) return
  decoding.set(map, null)
  try {
    const file = await fetch(`/textures/${name}.webp`)
    decoding.set(map, await createImageBitmap(await file.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  } catch {
    decoding.delete(map)
  }
}

/**
 * Sends the decoded pictures to the graphics card, or drops them if they are not `wanted`. Returns whether there is
 * nothing left to wait for. They are not kept, because each takes up to 16 MB.
 */
export function sendDecoded(gl: WebGLRenderer, wanted: boolean) {
  for (const [map, picture] of decoding) {
    // Pascal loads the picture as well, and would put its own over this one.
    if (!picture || (wanted && !map.image)) continue
    decoding.delete(map)
    if (wanted) {
      const own = map.image
      map.image = picture
      map.needsUpdate = true
      gl.initTexture(map)
      map.image = own
    }
    picture.close()
  }
  return !wanted || decoding.size === 0
}

/**
 * Pascal's own scene materials take a colour and a normal map only. It keeps one material for each finish and
 * hands out the same one everywhere, so the roughness and shade maps are added to that. What a saved design
 * stores, a finish's ID, does not change.
 *
 * Pascal lights up a lamp's own parts only if their material glows a little to begin with, so the lit ones do.
 */
export function addSurfaceMaps(finishes: Finish[]) {
  // Later pictures do not wait for a finish, so the page has already decoded it by then.
  const first = useStore.getState().drawn === null
  for (const f of finishes) {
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
        if (first) {
          void decode(material.map, `${f.texture}/color`)
          void decode(material.normalMap, `${f.texture}/normal`)
          void decode(material.roughnessMap, `${f.texture}/surface`)
        }
      }
      material.needsUpdate = true
    }
  }
}
