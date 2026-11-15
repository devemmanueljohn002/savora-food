"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Single source of truth for the community invite. Override in production via
// NEXT_PUBLIC_WHATSAPP_URL (the NEXT_PUBLIC_ prefix is required so the value is
// inlined at build time for this client component).
const WHATSAPP_URL =
  process.env.NEXT_PUBLIC_WHATSAPP_URL ??
  "https://chat.whatsapp.com/Db9H0di2oBEIGjX40OiLyV";

const CARD_ID = "whatsapp-community-card";

/**
 * Floating WhatsApp community button with a tap-to-open popup card, rendered
 * once in the root layout so it is visible on every page. The button itself
 * never navigates; it toggles a small card that holds the "Join on WhatsApp"
 * link (opened in a new tab).
 *
 * Positioning mirrors the existing fixed-layer conventions in globals.css:
 * - sits above the mobile tab bar (.mtab, z-index 40, ~58px tall) but below
 *   toasts (.toast-region, z-index 80) and modals (.modal-backdrop, z-index 60);
 * - lifts above the tab bar on mobile so it never covers navigation;
 * - hides while the footer (.site-footer) is on screen so it never overlaps it;
 * - hidden on admin / dashboard shells where it would be noise.
 */
export default function WhatsAppButton() {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(true);
  const [open, setOpen] = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    const footer = document.querySelector(".site-footer");
    if (!footer || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === footer) setVisible(!entry.isIntersecting);
        }
      },
      { threshold: 0 },
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, [pathname]);

  // Close on outside tap or Escape while the card is open.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/super-admin") ||
    pathname.startsWith("/vendor")
  ) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      className={`whatsapp-fab${visible ? "" : " is-hidden"}`}
      data-open={open ? "true" : undefined}
    >
      {open ? (
        <div
          className="whatsapp-fab-card"
          role="dialog"
          aria-label="Join the Savora community"
          id={CARD_ID}
        >
          <button
            type="button"
            className="whatsapp-fab-close"
            onClick={close}
            aria-label="Close WhatsApp community popup"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
          <strong className="whatsapp-fab-title">Join the Savora community</strong>
          <p className="whatsapp-fab-sub">Get new vendor alerts and special offers first.</p>
          <a
            className="whatsapp-fab-cta"
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={close}
          >
            Join on WhatsApp
          </a>
        </div>
      ) : null}

      <button
        ref={buttonRef}
        type="button"
        className="whatsapp-fab-toggle"
        aria-label={open ? "Close WhatsApp community" : "Open WhatsApp community"}
        aria-expanded={open}
        aria-controls={CARD_ID}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" focusable="false">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        ) : (
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.29.173-1.414-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
        )}
      </button>
    </div>
  );
}