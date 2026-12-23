"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

type PaymentResult = { status: string; invoice: string | null; bookingId: string };
const terminalStates = new Set(["paid", "completed", "failed", "cancelled", "refunded", "chargeback"]);

function Result() {
  const query = useSearchParams();
  const order = query.get("order");
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  const [error, setError] = useState("");
  const terminal = useRef(false);

  useEffect(() => {
    let gone = false;
    terminal.current = false;
    async function load() {
      try {
        const response = await fetch("/api/owner/payments", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw Error(data.message || "Unable to load payment status.");
        const row = data.payments.find((item: { order: string }) => item.order === order);
        if (!row) throw Error("Payment attempt not found.");
        if (!gone) {
          terminal.current = terminalStates.has(row.status);
          setPayment(row);
          setError("");
        }
      } catch (cause) {
        if (!gone) setError((cause as Error).message);
      }
    }
    void load();
    const timer = setInterval(() => { if (!terminal.current) void load(); }, 3000);
    return () => { gone = true; clearInterval(timer); };
  }, [order]);

  const success = payment && ["paid", "completed"].includes(payment.status);
  const ended = payment && ["failed", "cancelled", "refunded", "chargeback"].includes(payment.status);
  const heading = error ? "Unable to verify payment" : success ? "Sandbox payment confirmed" : ended
    ? payment.status === "chargeback" ? "Payment chargeback" : `Payment ${payment.status}`
    : payment?.status === "pending" ? "Payment confirmation pending" : "Verifying payment";

  return <main className="mx-auto max-w-xl p-8"><section className="rounded-2xl border bg-white p-6">
    <h1 className="text-xl font-bold">{heading}</h1>
    <p className="mt-3 text-sm">{error || (payment?.status === "chargeback"
      ? "This payment was reversed by the payment provider. Contact PetSphere support if you need help."
      : payment?.status === "pending"
        ? "PayHere has not confirmed this payment yet. You can leave this page and check your booking later."
        : "This status comes from the saved server-verified payment record. No real money is charged.")}</p>
    {query.get("cancelled") && payment?.status === "pending" && <p className="mt-3 text-sm">You returned from checkout. Awaiting gateway confirmation; returning here does not change payment status.</p>}
    {payment && <div className="mt-5 flex flex-wrap gap-4 text-sm text-[#a13d3f]">
      <Link href={`/owner/bookings/${payment.bookingId}`}>View booking</Link>
      {success && payment.invoice && <Link href={`/owner/payments/${payment.invoice}`}>View invoice</Link>}
      {!success && !ended && <Link href="/owner/payments">Payment history</Link>}
    </div>}
    {error && <button type="button" className="mt-5 rounded-lg border border-[#a13d3f] px-4 py-2 text-sm text-[#a13d3f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a13d3f]" onClick={() => window.location.reload()}>Try again</button>}
  </section></main>;
}

export default function Page() {
  return <Suspense fallback={<p className="p-6">Verifying payment…</p>}><Result /></Suspense>;
}
