"use client";

import { useState } from "react";
import { RiderShell, RiderSignIn } from "@/components/RiderShell";
import { ACTIVE_DELIVERY_STATUSES, AvailableJobs, DeliveryCard } from "@/components/RiderJobs";
import { useRiderDeliveries, useRiderProfile } from "@/lib/api/hooks";

const TABS = [
  { value: "available", label: "Available" },
  { value: "active", label: "Active" },
  { value: "history", label: "History" },
] as const;

type JobsTab = (typeof TABS)[number]["value"];

export default function RiderJobsPage() {
  const profile = useRiderProfile();
  const [tab, setTab] = useState<JobsTab>("available");
  const active = useRiderDeliveries({ active: true });
  const deliveries = useRiderDeliveries();
  const history = (deliveries.data ?? []).filter(
    (delivery) => !ACTIVE_DELIVERY_STATUSES.includes(delivery.status),
  );

  if (profile.isLoading) {
    return (
      <main className="page-shell">
        <section className="section container rider-shell">
          <p className="muted">Loading…</p>
        </section>
      </main>
    );
  }
  if (profile.isError || !profile.data) return <RiderSignIn />;

  return (
    <RiderShell profile={profile.data} title="Jobs" sub="Available pickups, active trips and your delivery history.">
      <div className="rider-segmented" role="tablist" aria-label="Rider jobs">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={tab === item.value ? "selected" : ""}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "available" && <AvailableJobs profile={profile.data} />}

      {tab === "active" && (
        <>
          {active.isLoading ? (
            <p className="muted">Loading active deliveries…</p>
          ) : (active.data?.length ?? 0) === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">No active delivery</p>
              <p className="empty-state-desc">Accepted jobs appear here until you mark them delivered.</p>
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
              {active.data?.map((delivery) => (
                <DeliveryCard key={delivery.id} delivery={delivery} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "history" && (
        <>
          {deliveries.isLoading ? (
            <p className="muted">Loading delivery history…</p>
          ) : history.length === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">No past deliveries yet</p>
              <p className="empty-state-desc">Completed and closed trips will show up here.</p>
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
              {history.map((delivery) => (
                <DeliveryCard key={delivery.id} delivery={delivery} />
              ))}
            </div>
          )}
        </>
      )}
    </RiderShell>
  );
}
