"use client";
import { useState } from "react";

export function PayHereButton({ bookingId, billingNames }: { bookingId: string; billingNames?: { firstName: string; lastName: string } }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const controller = new AbortController();
    const request = fetch("/api/payments/payhere/initiate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId, ...Object.fromEntries(new FormData(event.currentTarget)) }), signal: controller.signal });
    const timeout = new Promise<never>((_, reject) => window.setTimeout(() => { controller.abort(); reject(new Error("Payment setup timed out after 20 seconds. Check that Next.js and the database are running.")); }, 20000));
    try {
      const response = await Promise.race([request, timeout]);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.message || `Payment setup failed (${response.status}).`);
      if (data?.action !== "https://sandbox.payhere.lk/pay/checkout" || !data?.fields) throw Error("PayHere sandbox response was incomplete.");
      const form = document.createElement("form"); form.method = "POST"; form.action = data.action; form.target = "_self";
      for (const [name, value] of Object.entries(data.fields)) { const input = document.createElement("input"); input.type = "hidden"; input.name = name; input.value = String(value ?? ""); form.append(input); }
      document.body.append(form);
      setError("Redirecting to PayHere Sandbox…");
      window.setTimeout(() => form.submit(), 0);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not open PayHere."); setBusy(false); }
  }
  const fields = ["first_name", "last_name", "phone", "address", "city", "country"];
  return <form onSubmit={pay}>
    <p className="mt-4 rounded-lg bg-[#fff1df] p-3 text-xs text-[#84632d]">Test Payment — PayHere Sandbox. No real money will be charged.</p>
    <p className="mt-3 text-xs text-[#88767a]">Enter billing contact details. Card details are entered only on PayHere.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">{fields.map(name => <label key={name} className="text-xs capitalize">{name.replace(/_/g, " ")}<input required name={name} defaultValue={name === "first_name" ? billingNames?.firstName : name === "last_name" ? billingNames?.lastName : undefined} maxLength={255} className="mt-1 w-full rounded-lg border border-[#ead7d5] bg-[#fffafa] p-2 text-sm" /></label>)}</div>
    {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    <button disabled={busy} className="mt-6 h-10 w-full rounded-[7px] bg-[#a13d3f] text-sm font-bold text-white disabled:opacity-50">{busy ? "Opening sandbox…" : "Pay with PayHere"}</button>
    {busy && <p role="status" className="mt-2 text-center text-xs text-[#88767a]">Contacting PetSphere payment server…</p>}
  </form>;
}
