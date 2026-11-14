export type ModPlatform = 'modrinth' | 'curseforge'
export type ModLoader = 'fabric' | 'forge' | 'neoforge' | 'quilt'

export interface ModSearchQuery {
  text: string
  gameVersion?: string
  loader?: ModLoader
  page?: number
}

export interface ModSearchResult {
  id: string
  title: string
  description: string
  projectUrl: string
  supportedVersions: string[]
  supportedLoaders: ModLoader[]
}

export interface ModCatalogProvider {
  readonly platform: ModPlatform
  search(query: ModSearchQuery): Promise<ModSearchResult[]>
}
