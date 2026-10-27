import { NextResponse } from "next/server";
import { ApiError, okMessage, toEnvelope } from "@/server/errors";
import {
  createVendorProfile,
  createVendorUserWithoutPassword,
  getUserByEmail,
  getVendorByUserId,
} from "@/server/auth/store";
import { canApplyAsVendor } from "@/server/auth/vendor-provisioning";
import { partnerApplicationSchema } from "@/server/partner-application";
import { limitByIp, rateLimitedResponse } from "@/server/rate-limit";

/**
 * Public vendor application endpoint (POST /partner).
 *
 * Creates the applicant's account with NO password (an empty hash can never
 * authenticate) plus a PENDING vendor profile so it appears in the admin
 * approval queue. Existing customer accounts are reused and promoted to
 * VENDOR only after an admin approves the application. The set-password email
 * is sent at approval time (see PATCH /api/admin/vendors/[id]).
 */

function uniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

async function assertCanAttachVendorProfile(userId: string): Promise<void> {
  const existing = await getVendorByUserId(userId);
  if (existing) {
    throw ApiError.conflict("An application with this email already exists. We'll be in touch soon.");
  }
}

export async function POST(request: Request) {
  try {
    const limit = limitByIp(request, "partner-apply", 5);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

    const body = await request.json().catch(() => null);
    const parsed = partnerApplicationSchema.safeParse(body);
    if (!parsed.success) {
      throw ApiError.validation("Please fix the errors in your submission.", parsed.error.flatten().fieldErrors);
    }

    const { name, business, phone, email, city, food } = parsed.data;

    let user = await getUserByEmail(email);
    if (user) {
      await assertCanAttachVendorProfile(user.id);
      if (!canApplyAsVendor(user.role)) {
        throw ApiError.conflict("This email is already registered. Sign in with it or use a different email.");
      }
    } else {
      const [firstName, ...rest] = name.split(/\s+/);
      try {
        user = await createVendorUserWithoutPassword({
          email,
          phone,
          firstName: firstName || "",
          lastName: rest.join(" "),
        });
      } catch (error) {
        // Lost the insert race: reuse the row that won, then apply the same
        // role/profile guards as the normal existing-user path.
        if (!uniqueViolation(error)) throw error;
        user = await getUserByEmail(email);
        if (!user) throw error;
        await assertCanAttachVendorProfile(user.id);
        if (!canApplyAsVendor(user.role)) {
          throw ApiError.conflict("This email is already registered. Sign in with it or use a different email.");
        }
      }
    }

    await createVendorProfile({
      userId: user.id,
      businessName: business,
      ownerName: name,
      phone,
      email,
      city,
      description: food,
    });

    return NextResponse.json(okMessage("Application received. We'll review it and email you once approved."));
  } catch (error) {
    const { envelope, status } = toEnvelope(error);
    return NextResponse.json(envelope, { status });
  }
}
