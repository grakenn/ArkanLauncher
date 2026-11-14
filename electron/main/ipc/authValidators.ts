import { authFailure } from '../services/auth/types'
import { validateAccountId } from '../services/auth/accountStore'

export function validateArgumentCount(args: unknown[], minimum: number, maximum = minimum): void {
  if (args.length < minimum || args.length > maximum) throw authFailure('INVALID_REQUEST')
}

export function validateVerificationCode(input: unknown): string {
  if (typeof input !== 'string' || !/^[A-Z0-9-]{4,16}$/.test(input)) {
    throw authFailure('INVALID_REQUEST')
  }
  return input
}

export function validateOptionalAccountId(input: unknown): string | undefined {
  return input === undefined ? undefined : validateAccountId(input)
}
