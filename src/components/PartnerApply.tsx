"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { submitPartnerApplication } from "@/lib/savora-api";

type Tab = "vendor" | "rider";

type VendorForm = {
  name: string;
  business: string;
  phone: string;
  email: string;
  city: string;
  food: string;
};

const EMPTY_VENDOR: VendorForm = { name: "", business: "", phone: "", email: "", city: "", food: "" };

export default function PartnerApply() {
  const [tab, setTab] = useState<Tab>("vendor");
  const [vendor, setVendor] = useState<VendorForm>(EMPTY_VENDOR);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await submitPartnerApplication(vendor);
      setDone(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit your application.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="part-apply">
      <div className="part-tabs" role="tablist" aria-orientation="horizontal">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "vendor"}
          className={tab === "vendor" ? "selected" : undefined}
          onClick={() => {
            setTab("vendor");
            setDone(false);
            setError("");
          }}
        >
          Vendor
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "rider"}
          className={tab === "rider" ? "selected" : undefined}
          onClick={() => {
            setTab("rider");
            setDone(false);
            setError("");
          }}
        >
          Rider
        </button>
      </div>

      {done ? (
        <div className="part-done">
          <CheckCircle2 className="part-done-ico" aria-hidden="true" />
          <h3>Application received</h3>
          <p>
            Thanks, {vendor.name.split(" ")[0] || "there"}! Our team will review your application and reach out by
            email within 2&ndash;3 business days.
          </p>
          <button onClick={() => setDone(false)}>Submit another application</button>
        </div>
      ) : tab === "vendor" ? (
        <form className="part-form" onSubmit={submit}>
          <div className="part-grid">
            <div className="part-field">
              <label htmlFor="vendor-name">Full name</label>
              <input id="vendor-name" name="name" required value={vendor.name} onChange={(event) => setVendor({ ...vendor, name: event.target.value })} />
            </div>
            <div className="part-field">
              <label htmlFor="vendor-business">Business name</label>
              <input id="vendor-business" name="business" required value={vendor.business} onChange={(event) => setVendor({ ...vendor, business: event.target.value })} />
            </div>
          </div>
          <div className="part-grid">
            <div className="part-field">
              <label htmlFor="vendor-phone">Phone number</label>
              <input id="vendor-phone" name="phone" type="tel" placeholder="0803 000 0000" required value={vendor.phone} onChange={(event) => setVendor({ ...vendor, phone: event.target.value })} />
            </div>
            <div className="part-field">
              <label htmlFor="vendor-email">Email</label>
              <input id="vendor-email" name="email" type="email" required value={vendor.email} onChange={(event) => setVendor({ ...vendor, email: event.target.value })} />
            </div>
          </div>
          <div className="part-field">
            <label htmlFor="vendor-city">City</label>
            <input id="vendor-city" name="city" required value={vendor.city} onChange={(event) => setVendor({ ...vendor, city: event.target.value })} />
          </div>
          <div className="part-field">
            <label htmlFor="vendor-food">What do you cook or bake?</label>
            <textarea id="vendor-food" name="food" rows={3} required value={vendor.food} onChange={(event) => setVendor({ ...vendor, food: event.target.value })} />
          </div>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn part-submit" type="submit" disabled={busy}>
            {busy ? "Submitting..." : "Submit application"}
          </button>
        </form>
      ) : (
        <div className="part-form">
          <p className="muted">
            Rider accounts are created through the normal signup flow so we can collect your vehicle and contact
            details.
          </p>
          <Link className="btn part-submit" href="/auth?tab=up&role=rider">
            Apply as a rider
          </Link>
        </div>
      )}
    </div>
  );
}
