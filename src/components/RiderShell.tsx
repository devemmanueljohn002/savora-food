"use client";

import Link from "next/link";
import PageShell from "@/components/PageShell";
import { naira } from "@/components/VendorShell";
import type { RiderProfile } from "@/lib/savora-api";

export { naira };

export function RiderShell({ profile, title, sub, children }: {
  profile: RiderProfile;
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  const approved = profile.verificationStatus === "APPROVED";

  return (
    <PageShell showSocials={false}>
      <section className="section container rider-shell">
        <div className="row rider-page-head" style={{ alignItems: "flex-start", marginBottom: 6 }}>
          <div>
            <h1 style={{ margin: 0 }}>{title}</h1>
            {sub ? <p className="section-sub" style={{ marginTop: 8, marginBottom: 0 }}>{sub}</p> : null}
          </div>
          {!approved && (
            <span className="badge badge-warning">{profile.verificationStatus.replaceAll("_", " ")}</span>
          )}
        </div>
        {!approved && (
          <p className="auth-success" role="note">
            Your rider application is {profile.verificationStatus.toLowerCase()}.{" "}
            <Link href="/rider/account">Upload your documents</Link> to get verified and start accepting jobs.
          </p>
        )}
        {children}
      </section>
    </PageShell>
  );
}

export function RiderSignIn() {
  return (
    <PageShell showSocials={false}>
      <section className="section container rider-shell">
        <h1>Rider dashboard</h1>
        <p className="muted">Please sign in with your rider account.</p>
        <Link className="btn" href="/auth?next=/rider/dashboard">Sign in</Link>
      </section>
    </PageShell>
  );
}

export function deliveryBadge(status: string): string {
  if (status === "DELIVERED") return "badge-success";
  if (status === "FAILED") return "badge-danger";
  if (status === "ASSIGNED") return "badge-warning";
  return "badge-info";
}
