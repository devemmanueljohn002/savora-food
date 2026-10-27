import { describe, expect, it } from "vitest";

import { hasUsablePassword } from "@/server/auth/password";
import { canApplyAsVendor, decideVendorApproval } from "@/server/auth/vendor-provisioning";
import { partnerApplicationSchema } from "@/server/partner-application";

describe("hasUsablePassword", () => {
  it("only treats real scrypt hashes as usable passwords", () => {
    expect(hasUsablePassword("scrypt$16384$8$1$salt$digest")).toBe(true);
    expect(hasUsablePassword("")).toBe(false);
    expect(hasUsablePassword(null)).toBe(false);
    expect(hasUsablePassword(undefined)).toBe(false);
    expect(hasUsablePassword("google-oauth$abc123")).toBe(false);
    expect(hasUsablePassword("pending-invite")).toBe(false);
  });
});

describe("decideVendorApproval", () => {
  it("promotes a customer and sends a set-password invite", () => {
    expect(decideVendorApproval({ role: "CUSTOMER", passwordHash: "" })).toEqual({
      ok: true,
      promote: true,
      sendSetPassword: true,
    });
  });

  it("promotes a customer without sending an invite when a password exists", () => {
    expect(decideVendorApproval({ role: "CUSTOMER", passwordHash: "scrypt$16384$8$1$salt$digest" })).toEqual({
      ok: true,
      promote: true,
      sendSetPassword: false,
    });
  });

  it("keeps an existing vendor role and skips the invite when a password exists", () => {
    expect(decideVendorApproval({ role: "VENDOR", passwordHash: "scrypt$16384$8$1$salt$digest" })).toEqual({
      ok: true,
      promote: false,
      sendSetPassword: false,
    });
  });

  it("invites an existing vendor that has no usable password (empty or Google placeholder)", () => {
    expect(decideVendorApproval({ role: "VENDOR", passwordHash: "" })).toEqual({
      ok: true,
      promote: false,
      sendSetPassword: true,
    });
    expect(decideVendorApproval({ role: "VENDOR", passwordHash: "google-oauth$abc123" })).toEqual({
      ok: true,
      promote: false,
      sendSetPassword: true,
    });
  });

  it("refuses to re-role admins, super admins and riders", () => {
    for (const role of ["ADMIN", "SUPER_ADMIN", "DELIVERY_PARTNER"]) {
      expect(decideVendorApproval({ role, passwordHash: "" })).toEqual({
        ok: false,
        reason: "This account cannot be approved as a vendor.",
      });
    }
  });
});

describe("canApplyAsVendor", () => {
  it("allows customers and existing vendors only", () => {
    expect(canApplyAsVendor("CUSTOMER")).toBe(true);
    expect(canApplyAsVendor("VENDOR")).toBe(true);
    expect(canApplyAsVendor("ADMIN")).toBe(false);
    expect(canApplyAsVendor("SUPER_ADMIN")).toBe(false);
    expect(canApplyAsVendor("DELIVERY_PARTNER")).toBe(false);
  });
});

describe("partnerApplicationSchema", () => {
  const valid = {
    name: "  Ada Obi  ",
    business: "  Ada's Kitchen  ",
    phone: " 08030000000 ",
    email: "  ada@example.com ",
    city: "  Lagos ",
    food: "  Jollof rice and grilled chicken ",
  };

  it("accepts and trims a valid application", () => {
    const parsed = partnerApplicationSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Ada Obi");
      expect(parsed.data.business).toBe("Ada's Kitchen");
      expect(parsed.data.email).toBe("ada@example.com");
      expect(parsed.data.city).toBe("Lagos");
    }
  });

  it("rejects invalid email, short phone and missing food", () => {
    expect(partnerApplicationSchema.safeParse({ ...valid, email: "not-an-email" }).success).toBe(false);
    expect(partnerApplicationSchema.safeParse({ ...valid, phone: "123" }).success).toBe(false);
    expect(partnerApplicationSchema.safeParse({ ...valid, food: "" }).success).toBe(false);
  });
});
