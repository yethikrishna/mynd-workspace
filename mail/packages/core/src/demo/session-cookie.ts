export const DEMO_COOKIE = "redakt_demo";
export const DEMO_SANDBOX_ID_PREFIX = "sandbox_";

const sandboxIdPattern = /^sandbox_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createDemoSandboxId(randomUUID = () => crypto.randomUUID()) {
  return `${DEMO_SANDBOX_ID_PREFIX}${randomUUID()}`;
}

export function isDemoSandboxId(value: string | undefined): value is string {
  return Boolean(value && sandboxIdPattern.test(value));
}
