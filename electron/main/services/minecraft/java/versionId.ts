export function isMinecraftVersionId(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 64
    && value.trim() === value
    && /^[A-Za-z0-9][A-Za-z0-9._ -]*$/.test(value)
}
