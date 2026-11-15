"use client";

import PayoutPanel from "@/components/PayoutPanel";
import RiderProfileEditor from "@/components/RiderProfileEditor";
import { RiderShell, RiderSignIn } from "@/components/RiderShell";
import SignOutButton from "@/components/SignOutButton";
import {
  usePayoutBanks,
  useRequestRiderWithdrawal,
  useRequestRiderWithdrawalOtp,
  useRiderProfile,
  useRiderRecipient,
  useRiderWithdrawals,
  useSaveRiderRecipient,
} from "@/lib/api/hooks";
import { resolvePayoutBankAccount } from "@/lib/savora-api";

export default function RiderAccountPage() {
  const profile = useRiderProfile();
  const withdrawals = useRiderWithdrawals();
  const recipient = useRiderRecipient();
  const banks = usePayoutBanks();
  const saveRecipient = useSaveRiderRecipient();
  const requestWithdrawal = useRequestRiderWithdrawal();
  const requestOtp = useRequestRiderWithdrawalOtp();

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
    <RiderShell profile={profile.data} title="Account" sub="Your profile, payout details and verification.">
      <RiderProfileEditor key={profile.data.id} initial={profile.data} />

      <PayoutPanel
        ownerType="RIDER"
        overview={withdrawals.data ?? null}
        account={recipient.data ?? null}
        banks={banks.data ?? null}
        banksLoading={banks.isLoading}
        banksError={banks.isError ? (banks.error instanceof Error ? banks.error.message : "Could not load banks.") : null}
        onRetryBanks={() => void banks.refetch()}
        availableKobo={withdrawals.data?.availableKobo ?? 0}
        pendingKobo={withdrawals.data?.pendingKobo ?? 0}
        subject="rider"
        saving={saveRecipient.isPending}
        withdrawing={requestWithdrawal.isPending}
        onResolveAccount={async (input) =>
          resolvePayoutBankAccount({ account_number: input.accountNumber, bank_code: input.bankCode })
        }
        onSaveAccount={(input) => saveRecipient.mutateAsync(input)}
        onRequestOtp={() => requestOtp.mutateAsync()}
        onWithdraw={(input) => requestWithdrawal.mutateAsync(input)}
      />

      <div className="card card-body rider-signout" style={{ marginTop: 32 }}>
        <div className="row" style={{ flexWrap: "wrap", gap: 16 }}>
          <div>
            <h2 style={{ margin: 0 }}>Sign out</h2>
            <p className="muted" style={{ margin: "6px 0 0" }}>
              You&apos;ll need to sign in again to accept jobs.
            </p>
          </div>
          <SignOutButton />
        </div>
      </div>
    </RiderShell>
  );
}
