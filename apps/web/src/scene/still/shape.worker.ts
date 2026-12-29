import { type RawMesh, shapeOf } from './shape.ts'

const post = postMessage as unknown as (message: unknown, transfer: Transferable[]) => void

onmessage = ({ data }: MessageEvent<{ id: number; mesh: RawMesh }>) => {
  try {
    const shape = shapeOf(data.mesh)
    post({ id: data.id, shape }, [shape.nodes, shape.corners.buffer, shape.surface.buffer])
  } catch (error) {
    post({ id: data.id, error: String(error) }, [])
  }
}
