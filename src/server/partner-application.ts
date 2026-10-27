import { z } from "zod";

/**
 * Public vendor application form contract. Kept outside the route module so
 * validation can be unit-tested without importing Next.js route handlers.
 */
export const partnerApplicationSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  business: z.string().trim().min(2, "Enter your business name").max(160),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(30),
  email: z.string().trim().email("Enter a valid email address").max(254),
  city: z.string().trim().min(2, "Enter your city").max(120),
  food: z.string().trim().min(2, "Tell us what you cook or bake").max(2000),
});

export type PartnerApplicationInput = z.infer<typeof partnerApplicationSchema>;
