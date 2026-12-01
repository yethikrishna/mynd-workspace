import { isGmailReauthorizationError } from "./sync-core.ts";

export class GmailCredentialError extends Error {
  constructor(options?: ErrorOptions) {
    super("Reconnect Google to continue.", options);
    this.name = "GmailCredentialError";
  }
}

export function requiresGmailReauthorization(error: unknown) {
  return error instanceof GmailCredentialError || isGmailReauthorizationError(error);
}
