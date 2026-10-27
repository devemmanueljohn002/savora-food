import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, ok, toEnvelope } from "@/server/errors";
import { hashPassword } from "@/server/auth/password";
import {
  consumeSetPasswordToken,
  getUserById,
  getVendorByUserId,
  peekSetPasswordToken,
  promoteCustomerToVendor,
  revokeAllSessionsForUser,
  updatePassword,
} from "@/server/auth/store";
import { hashToken } from "@/server/auth/tokens";
import { startSession, toPublicUser } from "@/server/auth/session-flow";
import { getPostLoginRouteForRole } from "@/lib/role-routes";
import { limitByIp, rateLimitedResponse } from "@/server/rate-limit";

/**
 * Vendor set-password flow.
 *
 * GET  /api/auth/set-password?token=…  → validates the token WITHOUT consuming
 *      it (so a refresh doesn't burn the link) and returns the account email.
 * POST /api/auth/set-password          → consumes the single-use token, hashes
 *      the new password, revokes old sessions and starts a fresh session so the
 *      vendor lands straight in onboarding to finish their kitchen profile.
 */

const setPasswordSchema = z.object({
  token: z.string().min(1, "Set-password token is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

export async function GET(request: NextRequest) {
  try {
    const limit = limitByIp(request, "set-password-validate", 20);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

    const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
    if (!token) {
      throw ApiError.validation("This set-password link is missing its token.");
    }

    const user = await peekSetPasswordToken(hashToken(token));
    if (!user) {
      throw ApiError.unauthorized("This set-password link is invalid or has expired. Ask us to resend it.");
    }

    return NextResponse.json(ok({ email: user.email }));
  } catch (error) {
    const { envelope, status } = toEnvelope(error);
    return NextResponse.json(envelope, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const limit = limitByIp(request, "set-password", 10);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

    const body = await request.json().catch(() => null);
    const parsed = setPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw ApiError.validation("Please fix the errors in your submission.", parsed.error.flatten().fieldErrors);
    }

    const { token, password } = parsed.data;
    const user = await consumeSetPasswordToken(hashToken(token));
    if (!user) {
      throw ApiError.unauthorized("This set-password link is invalid or has expired. Ask us to resend it.");
    }

    // Safety net for invites issued before approval-time promotion: an account
    // that already owns a vendor profile must end up with the VENDOR role so
    // the proxy lets it into the vendor portal.
    if (user.role !== "VENDOR") {
      const vendor = await getVendorByUserId(user.id);
      if (vendor) await promoteCustomerToVendor(user.id);
    }

    const passwordHash = await hashPassword(password);
    await updatePassword(user.id, passwordHash);
    // Any pre-existing sessions for a reused account are signed out. This bumps
    // token_version, so re-read the row before minting the new session or its
    // access token would carry the stale version and be rejected immediately.
    await revokeAllSessionsForUser(user.id);
    const freshUser = (await getUserById(user.id)) ?? user;

    const redirectTo = freshUser.role === "VENDOR" ? "/vendor/onboarding" : getPostLoginRouteForRole(freshUser.role);
    const response = NextResponse.json(
      ok(toPublicUser(freshUser), { message: "Password set. Welcome to Savora Food.", redirectTo }),
    );
    await startSession(response, freshUser, request);
    return response;
  } catch (error) {
    const { envelope, status } = toEnvelope(error);
    return NextResponse.json(envelope, { status });
  }
}
