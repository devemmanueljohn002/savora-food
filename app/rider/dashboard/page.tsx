"use client";

import Link from "next/link";
import { RiderShell, RiderSignIn, deliveryBadge, naira } from "@/components/RiderShell";
import RoleGuard from "@/components/RoleGuard";
import { AvailableJobs } from "@/components/RiderJobs";
import { useRiderDeliveries, useRiderEarnings, useRiderProfile } from "@/lib/api/hooks";

export default function RiderDashboardPage() {
  const profile = useRiderProfile();
  const active = useRiderDeliveries({ active: true });
  const earnings = useRiderEarnings();

  if (profile.isLoading) {
    return (
      <main className="page-shell">
        <section className="section container rider-shell">
          <p className="muted">Loading your rider dashboard…</p>
        </section>
      </main>
    );
  }
  if (profile.isError || !profile.data) return <RiderSignIn />;

  const me = profile.data;
  const current = (active.data ?? [])[0] ?? null;

  return (
    <RoleGuard allow={["DELIVERY_PARTNER"]}>
      <RiderShell profile={me} title={`Hello, ${me.name.split(" ")[0]}`} sub="Accept jobs, deliver orders and track earnings.">
        {current && (
          <div className="card card-body rider-active-card" style={{ marginBottom: 24 }}>
            <div className="row">
              <div>
                <span className="badge badge-warning" style={{ marginBottom: 8 }}>Active delivery</span>
                <Link href={`/rider/jobs/${current.id}`}>
                  <strong>{current.order.orderNumber}</strong>
                </Link>
                <p className="muted" style={{ margin: "4px 0 0" }}>
                  {current.vendor.name} → {current.customer.name ?? "Customer"} · {naira(current.order.deliveryFee)} fee
                </p>
                {current.address && (
                  <p className="muted" style={{ margin: "4px 0 0" }}>
                    {current.address.fullAddress}, {current.address.city ?? ""}
                  </p>
                )}
              </div>
              <span className={`badge ${deliveryBadge(current.status)}`}>{current.status.replaceAll("_", " ")}</span>
            </div>
            <div style={{ marginTop: 14 }}>
              <Link className="btn" href={`/rider/jobs/${current.id}`}>Continue</Link>
            </div>
          </div>
        )}

        <div className="row rider-jobs-head" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Available jobs</h2>
          <Link className="btn secondary btn-sm" href="/rider/jobs">View all</Link>
        </div>
        <AvailableJobs profile={me} limit={2} />

        <div className="rider-stat-row" aria-label="Rider stats">
          <div className="stat">
            <b>{earnings.data ? naira(earnings.data.last7Days.earned) : "—"}</b>
            <span>Earned · last 7 days</span>
          </div>
          <div className="stat">
            <b>{earnings.data?.delivered ?? "—"}</b>
            <span>Completed trips</span>
          </div>
        </div>
      </RiderShell>
    </RoleGuard>
  );
}
