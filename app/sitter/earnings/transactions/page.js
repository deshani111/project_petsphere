"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft, CheckCircle, ChevronLeft, ChevronRight, Clock, Download,
  PawPrint, ReceiptText, WalletCards,
} from "lucide-react";
import { bookingDate, bookingMoney as money } from "../../../../lib/booking-display";
import ui from "../overview.module.css";
import styles from "./history.module.css";

const ranges = { all: "All time", 30: "Last 30 days", 90: "Last 90 days" };
const statuses = {
  all: "All statuses", pending: "Pending", available: "Available",
  on_hold: "On hold", paid: "Paid out", reversed: "Reversed",
};
const initial = { range: "all", status: "all", page: 1 };

function exportPage(rows, page) {
  const csv = [
    ["Booking", "Date", "Description", "Reference", "Gross (LKR)", "Fee (LKR)", "Net (LKR)", "Status"],
    ...rows.map(row => [
      row.bookingId, bookingDate(row.date), row.description, row.reference || row.id,
      row.amount.toFixed(2), row.fee.toFixed(2), row.netAmount.toFixed(2), statuses[row.status] || row.status,
    ]),
  ].map(row => row.map(value => {
    const text = String(value);
    const safe = /^\s*[=+@-]/.test(text) && !Number.isFinite(Number(text)) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = `transactions-page-${page}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function TransactionsPage() {
  const [filters, setFilters] = useState(initial);
  const [result, setResult] = useState(null);
  const loading = result?.filters !== filters;
  const { data, error } = loading ? {} : result;
  const rows = data?.transactions || [];
  const filtered = filters.status !== "all" || filters.range !== "all";

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/sitter/transactions?${new URLSearchParams(filters)}`, {
          signal: controller.signal, cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Unable to load transactions.");
        if (!controller.signal.aborted) setResult({ filters, data: body });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ filters, error: cause.message || "Unable to load transactions." });
      }
    }
    load();
    return () => controller.abort();
  }, [filters]);

  return (
    <div className={ui.page}>
      <div className={ui.content}>
        <header className={ui.head}>
          <div className={styles.title}>
            <Link href="/sitter/earnings" aria-label="Back to Earnings"><ArrowLeft size={18} /></Link>
            <h1 className={ui.headTitle}>Transaction history</h1>
          </div>
          <button className={ui.exportBtn} disabled={!rows.length} onClick={() => exportPage(rows, filters.page)}>
            <Download size={16} />Export page (CSV)
          </button>
        </header>

        <section className={styles.metrics} aria-label="Totals for selected filters" aria-busy={loading}>
          {[
            [WalletCards, "Net earnings", "totalEarnings", "After fees and adjustments"],
            [CheckCircle, "Paid out", "successfulPayouts", "Transferred to your bank"],
            [Clock, "Awaiting payout", "pendingPayouts", "Pending, available and on hold"],
          ].map(([Icon, label, key, detail]) => (
            <article key={key} className={ui.stat}>
              <div><i><Icon size={18} /></i>{label}</div>
              <strong>{data ? money(data.summary[key]) : "—"}</strong>
              <small>{detail}</small>
            </article>
          ))}
        </section>

        <section className={ui.tablePanel} aria-label="Booking payments">
          <div className={ui.tablePanelHead}>
            <div>
              <h2>Booking payments</h2>
              <small role="status">{loading ? "Loading transactions…" : data &&
                `${data.pagination.total} transaction${data.pagination.total === 1 ? "" : "s"}${filtered ? " matching filters" : ""}`}</small>
            </div>
            <div className={styles.filters}>
              {filtered && <button className={ui.viewLink} onClick={() => setFilters(initial)}>Reset filters</button>}
              {Object.entries({ range: ranges, status: statuses }).map(([key, options]) => (
                <select key={key} aria-label={key === "range" ? "Date range" : "Payout status"}
                  value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value, page: 1 })}>
                  {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              ))}
            </div>
          </div>

          {loading ? <div className={styles.loading} aria-hidden="true" /> : error ? (
            <div className={ui.errorBanner} role="alert">{error}
              <button className={ui.viewLink} onClick={() => setFilters({ ...filters })}>Retry</button>
            </div>
          ) : rows.length ? (
            <table className={styles.table}>
              <thead><tr>
                <th>Booking</th><th>Date &amp; reference</th><th>Gross</th><th>Fee</th><th>Net amount</th><th>Status</th>
              </tr></thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/sitter/bookings/${row.bookingId}`} className={ui.pet}>
                        <i><PawPrint size={17} /></i>
                        <div><strong>{row.description}</strong><small>Booking #{row.bookingId} →</small></div>
                      </Link>
                    </td>
                    <td>{bookingDate(row.date)}<small>{row.reference || `#${row.id}`}</small></td>
                    <td data-label="Gross">{money(row.amount)}</td>
                    <td data-label="Fee">{money(row.fee)}</td>
                    <td data-label="Net amount"><strong>{money(row.netAmount)}</strong></td>
                    <td><span className={styles.badge} data-status={row.status}>{statuses[row.status] || row.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className={styles.empty}>
              <ReceiptText size={28} />
              <strong>{filtered ? "No payments match your filters" : "No transactions yet"}</strong>
              <small>{filtered ? "Try a different status or date range." : "Booking earnings will appear here."}</small>
            </div>
          )}
          {data?.pagination.pages > 1 && (
            <nav className={styles.pages} aria-label="Transaction pages">
              <button disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>
                <ChevronLeft size={16} />Previous
              </button>
              <span>Page {filters.page} of {data.pagination.pages}</span>
              <button disabled={filters.page >= data.pagination.pages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>
                Next<ChevronRight size={16} />
              </button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
