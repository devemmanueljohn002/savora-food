import { redirect } from "next/navigation";

export default async function RiderDeliveryRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/rider/jobs/${id}`);
}
