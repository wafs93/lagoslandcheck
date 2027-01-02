/**
 * Where satellites have seen open water since 1984, at about 30m detail.
 * Free and keyless. Source: EC JRC/Google (Pekel et al., Nature 540, 418-422, 2016).
 */
import { PNG } from 'pngjs'

const Z = 13 // the finest level published, about 19m a pixel in Lagos

/** Distance in metres to the nearest pixel where water was ever seen, within 45m, or null. */
export async function pastWaterDistance(lat: number, lng: number): Promise<number | null> {
  const n = 2 ** Z * 256
  const rad = (lat * Math.PI) / 180
  const gx = ((lng + 180) / 360) * n
  const gy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  const metres = (40075016.686 * Math.cos(rad)) / n
  const reach = Math.ceil(45 / metres)

  const tiles = new Map<string, Promise<PNG>>()
  const load = (tx: number, ty: number) => {
    const key = `${tx}/${ty}`
    if (!tiles.has(key)) {
      tiles.set(key, (async () => {
        const res = await fetch(`https://storage.googleapis.com/water-world/tiles2024/occurrence/${Z}/${key}.png`, { signal: AbortSignal.timeout(8000) })
        if (!res.ok) throw new Error(`Water history ${res.status}`)
        return PNG.sync.read(Buffer.from(await res.arrayBuffer()))
      })())
    }
    return tiles.get(key)!
  }

  let best: number | null = null
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const px = Math.floor(gx) + dx, py = Math.floor(gy) + dy
    const d = dx === 0 && dy === 0 ? 0 : Math.hypot(px + 0.5 - gx, py + 0.5 - gy) * metres
    if (d > 45 || (best !== null && d >= best)) continue
    const png = await load(Math.floor(px / 256), Math.floor(py / 256))
    if (png.data[((py % 256) * 256 + (px % 256)) * 4 + 3] > 0) best = d
  }
  return best
}
