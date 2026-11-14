export interface MinecraftVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'
  url: string
  releaseTime: string
}

interface VersionManifest {
  versions: Array<{ id: string; type: MinecraftVersion['type']; url: string; releaseTime: string }>
}

const MANIFEST_URL = 'https://launchermeta.mojang.com/mc/game/version_manifest_v2.json'

export async function discoverMinecraftVersions(): Promise<MinecraftVersion[]> {
  const response = await fetch(MANIFEST_URL, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Minecraft version metadata request failed (${response.status}).`)
  const manifest = await response.json() as VersionManifest
  if (!Array.isArray(manifest.versions)) throw new Error('Minecraft version metadata had an unexpected format.')
  return manifest.versions.map(({ id, type, url, releaseTime }) => ({ id, type, url, releaseTime }))
}
