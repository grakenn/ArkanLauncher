export interface GameProfile {
  id: string
  name: string
  edition: 'java' | 'bedrock'
  versionId: string
  gameDirectory: string
  loader: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt'
  createdAt: string
  lastPlayedAt?: string
}
