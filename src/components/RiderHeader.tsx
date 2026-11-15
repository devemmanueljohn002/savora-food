"use client";

import Link from "next/link";
import { useNotify } from "@/components/ui/toast";
import { useRiderProfile, useUpdateRiderProfile } from "@/lib/api/hooks";
import type { RiderProfile } from "@/lib/savora-api";

function riderIsOnline(profile: RiderProfile): boolean {
  return profile.isOnline ?? profile.status === "ACTIVE";
}

export default function RiderHeader() {
  const profile = useRiderProfile();
  const update = useUpdateRiderProfile();
  const notify = useNotify();
  const online = profile.data ? riderIsOnline(profile.data) : false;

  async function toggle() {
    try {
      await update.mutateAsync({ status: online ? "OFFLINE" : "ACTIVE" });
    } catch (reason) {
      notify.error(
        "Could not change your status",
        reason instanceof Error ? reason.message : "Please try again.",
      );
    }
  }

  return (
    <header className="site-header">
      <div className="hdr-bar rider-hdr-bar">
        <Link
          className="hdr-logo"
          href="/rider/dashboard"
          aria-label="Savora Food rider dashboard"
        >
          <img src="/savora-logo-wide.png" alt="Savora Food — Your Food. Your Choice. Delivered." />
        </Link>
        {profile.data ? (
          <button
            className={`rider-status-toggle${online ? " is-online" : ""}`}
            type="button"
            aria-pressed={online}
            aria-label={online ? "Go offline" : "Go online"}
            disabled={update.isPending}
            onClick={() => void toggle()}
          >
            <span className="rider-status-track" aria-hidden="true">
              <span className="rider-status-knob" />
            </span>
            <span>{update.isPending ? "Updating…" : online ? "Online" : "Offline"}</span>
          </button>
        ) : null}
      </div>
    </header>
  );
}
