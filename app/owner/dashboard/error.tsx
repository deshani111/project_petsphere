"use client";

export default function OwnerDashboardError({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-[60vh] place-items-center bg-(--ps-dashboard-page) px-6 text-center">
      <section role="alert" className="max-w-md rounded-2xl border border-rose-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">We couldn’t load your dashboard</h1>
        <p className="mt-2 text-sm text-slate-600">Your data may be temporarily unavailable. Try again without leaving this page.</p>
        <button type="button" onClick={() => reset()} className="mt-5 min-h-11 rounded-lg bg-[#a13d3f] px-5 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a13d3f]">Try again</button>
      </section>
    </main>
  );
}
