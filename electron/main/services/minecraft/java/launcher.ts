import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'
import { readSettings } from '../../settings/store'
import type { AccountManager } from '../../auth/accountManager'

export async function launchMinecraft(accounts: AccountManager): Promise<never> {
  await accounts.requireActiveJavaAccount()
  const settings = await readSettings()
  const versionDirectory = join(settings.gameDirectory, 'versions')
  try {
    await access(versionDirectory, constants.R_OK)
  } catch {
    throw new Error('Minecraft is not installed in the selected game directory. Install support is not available yet.')
  }
  throw new Error('Game launching requires an authenticated Minecraft account and an installed, configured profile.')
}
