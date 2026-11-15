"use client";

import Link from "next/link";
import { useState } from "react";
import { deliveryBadge, naira } from "@/components/RiderShell";
import {
  useAcceptRiderJob,
  useDeclineRiderJob,
  useRiderDeliveries,
  useRiderJobs,
  useUpdateRiderProfile,
} from "@/lib/api/hooks";
import type { BoardJob, RiderDelivery, RiderProfile } from "@/lib/savora-api";

function riderIsOnline(profile: RiderProfile): boolean {
  return profile.isOnline ?? profile.status === "ACTIVE";
}

export const ACTIVE_DELIVERY_STATUSES = [
  "ASSIGNED",
  "GOING_TO_VENDOR",
  "ARRIVED_AT_VENDOR",
  "PICKED_UP",
  "IN_TRANSIT",
];

function ageLabel(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m ago`;
}

function dropAreaLabel(job: BoardJob): string {
  const parts = [job.dropArea.zone, job.dropArea.city].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Nearby";
}

export function JobCard({
  job,
  hasActiveJob,
  accepting,
  dismissing,
  onAccept,
  onDismiss,
}: {
  job: BoardJob;
  hasActiveJob: boolean;
  accepting: boolean;
  dismissing: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="card card-body">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        style={{
          all: "unset",
          display: "block",
          width: "100%",
          cursor: "pointer",
          boxSizing: "border-box",
        }}
      >
        <div className="row">
          <div>
            <strong>{job.vendor.name}</strong>
            {job.vendor.area ? <span className="muted"> · {job.vendor.area}</span> : null}
            {job.boosted && <span className="badge badge-warning" style={{ marginLeft: 8 }}>Boosted pay</span>}
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Drop-off: {dropAreaLabel(job)} · {job.itemCount} item{job.itemCount === 1 ? "" : "s"} ·{" "}
              {ageLabel(job.ageMinutes)}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <span className="muted" style={{ display: "block", fontSize: 12 }}>
              Rider payout
            </span>
            <strong className="price">{naira(job.payout)}</strong>
          </div>
        </div>
      </button>
      {expanded && (
        <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          <p className="muted" style={{ margin: "0 0 4px" }}>
            Order {job.orderNumber} · Pickup: {job.vendor.name}
            {job.vendor.area ? ` (${job.vendor.area})` : ""} · Drop-off area: {dropAreaLabel(job)}
          </p>
          <p className="muted" style={{ margin: "0 0 12px" }}>
            Full pickup and drop-off details are revealed after you accept.
          </p>
          <span style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-sm" disabled={accepting || hasActiveJob} onClick={onAccept}>
              {accepting ? "Accepting…" : hasActiveJob ? "Finish current first" : "Accept job"}
            </button>
            <button className="btn secondary btn-sm" disabled={dismissing} onClick={onDismiss}>
              Not interested
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

export function DeliveryCard({ delivery }: { delivery: RiderDelivery }) {
  return (
    <div className="card card-body">
      <div className="row">
        <div>
          <Link href={`/rider/jobs/${delivery.id}`}>
            <strong>{delivery.order.orderNumber}</strong>
          </Link>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {delivery.vendor.name} → {delivery.customer.name ?? "Customer"}
            {delivery.address ? ` · ${delivery.address.fullAddress}, ${delivery.address.city ?? ""}` : ""}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <span className={`badge ${deliveryBadge(delivery.status)}`}>
            {delivery.status.replaceAll("_", " ")}
          </span>
          <p style={{ margin: "8px 0 0" }}>
            <strong className="price">{naira(delivery.order.deliveryFee)}</strong>
          </p>
        </div>
      </div>
    </div>
  );
}

export function AvailableJobs({ profile, limit }: { profile: RiderProfile; limit?: number }) {
  const jobs = useRiderJobs();
  const active = useRiderDeliveries({ active: true });
  const accept = useAcceptRiderJob();
  const decline = useDeclineRiderJob();
  const update = useUpdateRiderProfile();
  const [error, setError] = useState("");

  const online = riderIsOnline(profile);
  const current = (active.data ?? [])[0] ?? null;

  async function takeJob(orderId: string) {
    setError("");
    try {
      await accept.mutateAsync(orderId);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not accept this job.";
      if (/already taken/i.test(message)) {
        setError("Another rider took this job — refreshing the list.");
        void jobs.refetch();
      } else {
        setError(message);
      }
    }
  }

  async function passJob(orderId: string) {
    setError("");
    try {
      await decline.mutateAsync(orderId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not decline this job.");
    }
  }

  async function goOnline() {
    setError("");
    try {
      await update.mutateAsync({ status: "ACTIVE" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not go online.");
    }
  }

  if (profile.verificationStatus !== "APPROVED") {
    return (
      <div className="empty-state">
        <p className="empty-state-title">Verification pending</p>
        <p className="empty-state-desc">Jobs unlock once your rider application is approved.</p>
        <Link className="btn" href="/rider/account">Complete verification</Link>
      </div>
    );
  }

  if (!online) {
    return (
      <div className="empty-state">
        <p className="empty-state-title">You&apos;re offline</p>
        <p className="empty-state-desc">You&apos;re offline. Go online to see jobs.</p>
        <button className="btn" type="button" disabled={update.isPending} onClick={() => void goOnline()}>
          {update.isPending ? "Going online…" : "Go online"}
        </button>
        {error && (
          <p className="auth-error" role="alert" style={{ marginTop: 12 }}>
            {error}
          </p>
        )}
      </div>
    );
  }

  if (jobs.isLoading) {
    return (
      <div className="grid" style={{ gridTemplateColumns: "1fr" }} aria-label="Loading jobs">
        {[0, 1, 2].map((key) => (
          <div className="card card-body" key={key}>
            <div className="skeleton" style={{ height: 18, width: "55%", marginBottom: 10 }} />
            <div className="skeleton" style={{ height: 14, width: "80%", marginBottom: 6 }} />
            <div className="skeleton" style={{ height: 14, width: "40%" }} />
          </div>
        ))}
      </div>
    );
  }

  if (jobs.isError) {
    return (
      <div className="empty-state">
        <p className="empty-state-title">Couldn&apos;t load jobs</p>
        <p className="empty-state-desc">
          {jobs.error instanceof Error ? jobs.error.message : "Something went wrong."} Check your connection and
          try again.
        </p>
        <button className="btn secondary btn-sm" type="button" onClick={() => void jobs.refetch()}>
          Retry
        </button>
      </div>
    );
  }

  if ((jobs.data?.length ?? 0) === 0) {
    return (
      <div className="empty-state">
        <p className="empty-state-title">No jobs right now</p>
        <p className="empty-state-desc">New pickup requests will appear here automatically.</p>
      </div>
    );
  }

  const visible = limit ? (jobs.data ?? []).slice(0, limit) : jobs.data ?? [];

  return (
    <>
      {error && (
        <p className="auth-error" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </p>
      )}
      <div className="grid" style={{ gridTemplateColumns: "1fr" }}>
        {visible.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            hasActiveJob={!!current}
            accepting={accept.isPending}
            onAccept={() => void takeJob(job.id)}
            onDismiss={() => void passJob(job.id)}
            dismissing={decline.isPending}
          />
        ))}
      </div>
    </>
  );
}
