/** Explicit opt-in for email identity verification, recovery and invitations.
 * The default is password-only self-registration as requested by the client.
 * An unverified email is a login identifier, not proof of mailbox ownership.
 */
export function emailAuthEnabled(env: Record<string,string|undefined> = process.env) {
  return env.EMAIL_AUTH_ENABLED === "true";
}

export function accountMaySignIn(account: {
  status?: string | null;
  platformRole?: string | null;
  verifiedAt?: Date | null;
}, emailEnabled: boolean) {
  if (account.status !== "active") return false;
  const verified=account.verifiedAt instanceof Date&&!Number.isNaN(account.verifiedAt.getTime());
  if (account.platformRole === "super_admin") return verified;
  return account.platformRole === "user" && (!emailEnabled || verified);
}
