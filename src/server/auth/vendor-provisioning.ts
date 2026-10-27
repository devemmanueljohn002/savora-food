import { hasUsablePassword } from "./password";

/**
 * Pure approval decision shared by the admin moderation route and its tests.
 *
 * An approved vendor must end up with role VENDOR. Existing CUSTOMER accounts
 * are promoted on approval; admins and riders can never be re-roled into a
 * vendor by approving an application.
 */
export type VendorApprovalDecision =
  | { ok: true; promote: boolean; sendSetPassword: boolean }
  | { ok: false; reason: string };

export function decideVendorApproval(input: {
  role: string;
  passwordHash: string | null | undefined;
}): VendorApprovalDecision {
  if (input.role !== "CUSTOMER" && input.role !== "VENDOR") {
    return { ok: false, reason: "This account cannot be approved as a vendor." };
  }

  return {
    ok: true,
    promote: input.role === "CUSTOMER",
    sendSetPassword: !hasUsablePassword(input.passwordHash),
  };
}

/** Roles allowed to hold (or later be promoted into) a vendor account. */
export function canApplyAsVendor(role: string): boolean {
  return role === "CUSTOMER" || role === "VENDOR";
}
