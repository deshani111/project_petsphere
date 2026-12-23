"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  WalletCards,
  CalendarCheck,
  Clock,
  Download,
  Search,
  Building2,
  PawPrint,
  ChevronRight,
  AlertCircle,
  FileText,
} from "lucide-react";
import { ModalDialog } from "../../../components/shared/modal-dialog";
import styles from "./overview.module.css";

const money = (n) =>
  `Rs. ${Number(n || 0).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function LoadingSkeleton() {
  return (
    <div className={styles.page} data-petsphere-theme="brand">
      <div className={styles.content}>
        <div style={{ marginBottom: 24 }}>
          <div className={styles.skeleton} style={{ width: 160, height: 28, marginBottom: 8 }} />
          <div className={styles.skeleton} style={{ width: "min(100%, 320px)", height: 16 }} />
        </div>

        <div className={styles.statsGrid}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={styles.skeleton} style={{ height: 120, borderRadius: 16 }} />
          ))}
        </div>

        <div className={styles.midGrid}>
          <div className={styles.skeleton} style={{ height: 260, borderRadius: 18 }} />
          <div className={styles.skeleton} style={{ height: 260, borderRadius: 18 }} />
        </div>

        <div className={styles.skeleton} style={{ height: 320, borderRadius: 18 }} />
      </div>
    </div>
  );
}

export default function EarningsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [replyBusy, setReplyBusy] = useState(false);
  const [financeBusy, setFinanceBusy] = useState(false);
  const [bankAccountForm, setBankAccountForm] = useState({ accountHolderName: "", bankName: "", branchName: "", accountNumber: "" });
  const [payoutAmount, setPayoutAmount] = useState("");
  const [financeSuccess, setFinanceSuccess] = useState("");
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const payoutRequestKey = useRef(null);
  const payoutSubmitting = useRef(false);

  // Filters
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadEarnings = useCallback(async () => {
    const response = await fetch("/api/sitter/earnings", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.message || "Unable to load earnings.");
    setData(payload);
    setBankAccountForm(current => ({
      ...current,
      accountHolderName: payload.bankAccount?.accountHolderName || current.accountHolderName,
      bankName: payload.bankAccount?.bankName || current.bankName,
      branchName: payload.bankAccount?.branchName || current.branchName,
    }));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEarnings()
        .catch((cause) => setError(cause.message || "Unable to load earnings data."))
        .finally(() => setLoading(false));
    }, 0);
    return () => clearTimeout(timer);
  }, [loadEarnings]);

  const summary = data?.summary || {};
  const totalRevenue = summary.totalEarnings || 0;
  const monthRevenue = summary.monthEarnings || 0;
  const pendingPayout = summary.pendingPayout || 0;
  const completedCount =
    summary.completedCount ??
    (data?.transactions?.filter((t) => t.status === "completed").length || 0);

  const monthlyData = data?.monthly || [];
  async function saveBankAccount(event) {
    event.preventDefault();
    setFinanceBusy(true);
    setError("");
    setFinanceSuccess("");
    try {
      const response = await fetch("/api/sitter/finance/bank-account", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(bankAccountForm),
      });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.message || "Unable to save bank account.");
      setBankAccountForm(current => ({ ...current, accountNumber: "" }));
      setFinanceSuccess("Bank account saved securely.");
      try {
        await loadEarnings();
      } catch {
        setError("Your bank account was saved, but the updated details could not be loaded. Refresh the page to see them.");
      }
      return true;
    } catch (cause) {
      setError(cause.message || "Unable to save bank account.");
      return false;
    } finally {
      setFinanceBusy(false);
    }
  }
  async function submitPayout(event) {
    event.preventDefault();
    if (payoutSubmitting.current || financeBusy) return;
    payoutSubmitting.current = true;
    setFinanceBusy(true);
    setError("");
    setFinanceSuccess("");
    try {
      const requestSignature = `${payoutAmount}:${data?.bankAccount?.bankAccountId}`;
      if (payoutRequestKey.current?.signature !== requestSignature) {
        payoutRequestKey.current = { signature: requestSignature, key: window.crypto.randomUUID() };
      }
      const response = await fetch("/api/sitter/finance/payouts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount: payoutAmount,
          bankAccountId: data?.bankAccount?.bankAccountId,
          idempotencyKey: payoutRequestKey.current.key,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.message || "Unable to request payout.");
      setFinanceSuccess(`Payout request #${payload.payout.payout_id} for ${money(payload.payout.amount)} submitted.`);
      payoutRequestKey.current = null;
      setPayoutAmount("");
      try {
        await loadEarnings();
      } catch {
        setError("Your payout request was submitted, but the latest balance could not be loaded. Refresh the page to see the updated balance.");
      }
    } catch (cause) {
      setError(cause.message || "Unable to request payout.");
    } finally {
      payoutSubmitting.current = false;
      setFinanceBusy(false);
    }
  }
  async function replyToDispute(id) {
    const response = window.prompt('Your response to this complaint');
    if (!response?.trim()) return;
    setReplyBusy(true);
    try {
      const result = await fetch(`/api/sitter/disputes/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ response }) });
      const payload = await result.json();
      if (!result.ok) throw Error(payload.message || 'Could not send response.');
      setData(current => ({ ...current, disputes: current.disputes.map(row => row.dispute_id === id ? { ...row, sitter_response: response, status: 'UNDER_REVIEW' } : row) }));
    } catch (cause) { setError(cause.message); }
    finally { setReplyBusy(false); }
  }
  const maxMonthly = Math.max(0, ...monthlyData.map(m => Math.abs(m.amount)));

  // Filtered transactions
  const filteredTransactions = (() => {
    if (!data?.transactions) return [];

    let list = [...data.transactions];

    if (activeTab === "completed") {
      list = list.filter((t) => t.status === "completed");
    } else if (activeTab === "in_progress") {
      list = list.filter(
        (t) => t.status === "in_progress"
      );
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (t) =>
          (t.pet && t.pet.toLowerCase().includes(q)) ||
          (t.owner && t.owner.toLowerCase().includes(q)) ||
          (t.service && t.service.toLowerCase().includes(q))
      );
    }

    return list;
  })();

  // Real CSV Export
  const handleExportCSV = () => {
    if (!data?.transactions || !data.transactions.length) return;

    const headers = [
      "Booking ID",
      "Date",
      "Pet",
      "Owner",
      "Service",
      "Total Amount (LKR)",
      "Booking Status",
      "Payment Status",
    ];

    const rows = data.transactions.map((t) => [
      t.id,
      t.date ? new Date(t.date).toISOString().split("T")[0] : "",
      `"${(t.pet || "").replaceAll('"', '""')}"`,
      `"${(t.owner || "").replaceAll('"', '""')}"`,
      `"${(t.service || "").replaceAll('"', '""')}"`,
      Number(t.total || 0).toFixed(2),
      t.status || "",
      t.paymentStatus || "",
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `petsphere-earnings-${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) return <LoadingSkeleton />;
  if (!data) return <div className={styles.page}><div className={styles.content}>
    <h1 className={styles.headTitle}>Earnings</h1>
    <p role="alert" className={styles.errorBanner}>{error}</p>
    <button className={styles.secondaryAction} onClick={() => window.location.reload()}>Try again</button>
  </div></div>;

  return (
    <div className={styles.page} data-petsphere-theme="brand">
      <div className={styles.content}>
        {/* Header */}
        <header className={styles.head}>
          <div>
            <h1 className={styles.headTitle}>Earnings</h1>
          </div>

          <div>
            <button
              type="button"
              className={styles.exportBtn}
              onClick={handleExportCSV}
              disabled={!data?.transactions?.length}
            >
              <Download size={14} aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </header>

        {error && !bankModalOpen && (
          <div className={styles.errorBanner} role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {financeSuccess && <p className={styles.successBanner} role="status">{financeSuccess}</p>}
        <section className={styles.statsGrid} aria-label="Earnings overview">
          {[
            [WalletCards, "Net earnings", money(totalRevenue), "After fees and adjustments"],
            [CalendarCheck, "This month", money(monthRevenue), "Net earnings this month"],
            [Clock, "Awaiting payout", money(pendingPayout), "Pending, available and reserved"],
            [FileText, "Completed bookings", completedCount, "Across all earnings records"],
          ].map(([Icon, label, value, detail]) => (
            <article className={styles.stat} key={label}>
              <div><i><Icon size={18} /></i>{label}</div>
              <strong>{value}</strong>
              <small>{detail}</small>
            </article>
          ))}
        </section>

        <div className={styles.midGrid}>
          <section className={styles.wallet} aria-label="Bank account and withdrawal">
            <div className={styles.balance}>
              <h2><WalletCards size={20} />Available to withdraw</h2>
              <strong>{money(summary.available)}</strong>
              <p>Released earnings from completed bookings</p>
            </div>
            <div className={styles.bank}>
              <Building2 size={20} />
              <div>
                <strong>{data.bankAccount?.bankName || "Bank account"}</strong>
                <small>{data.bankAccount
                  ? [data.bankAccount.branchName, data.bankAccount.accountNumberMasked].filter(Boolean).join(" · ")
                  : "Add an account to request a payout."}</small>
              </div>
              <button type="button" disabled={financeBusy} onClick={() => { setError(""); setBankModalOpen(true); }}>
                {data.bankAccount ? "Edit account" : "Add account"}
              </button>
            </div>
            <form onSubmit={submitPayout} className={styles.payoutForm}>
              <label>Amount (LKR)
                <input required type="number" placeholder="0.00" min="0.01" max={summary.available} step="0.01"
                  value={payoutAmount} onChange={event => setPayoutAmount(event.target.value)}
                  disabled={financeBusy || !data.bankAccount || Number(summary.available) <= 0} />
              </label>
              <button type="submit" className={styles.primaryAction}
                disabled={financeBusy || !data.bankAccount || Number(summary.available) <= 0}>Request payout</button>
            </form>
          </section>

          <section className={styles.panel}>
            <div className={styles.sectionHeading}>
              <h2>Monthly earnings</h2><small>Last 6 months · LKR</small>
            </div>
            {maxMonthly ? <ul className={styles.chart}>
              {monthlyData.map(m => (
                <li key={m.label}>
                  <span>{m.label}</span>
                  <div aria-hidden="true">
                    <i data-negative={m.amount < 0} style={{ width: Math.abs(m.amount) / maxMonthly * 100 + "%" }} />
                  </div>
                  <strong>{money(m.amount)}</strong>
                </li>
              ))}
            </ul> : <p className={styles.emptyMessage}>No earnings recorded in the last six months.</p>}
          </section>
        </div>

        <section className={styles.panel} aria-label="Earnings balances">
          <h2>Balance breakdown</h2>
          <dl className={styles.breakdown}>
            {[
              ["Pending release", summary.pending],
              ["Reserved for payout", summary.reserved],
              ["On hold", summary.onHold],
              ["Paid out", summary.paidOut],
            ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>)}
          </dl>
          <div className={styles.adjustments}>
            <span>Refunds <strong>{money(summary.refunded)}</strong></span>
            <span>Chargebacks <strong>{money(summary.chargebacks)}</strong></span>
            <span>Potential recovery <strong>{money(summary.payoutRecovery)}</strong></span>
          </div>
          {Number(summary.payoutRecovery) > 0 && <p className={styles.errorBanner} role="alert">
            A prior transfer exceeds your adjusted earnings. The difference requires administrator review. Completed transfers are not automatically reversed.
          </p>}
        </section>

        <ModalDialog open={bankModalOpen} title={data.bankAccount ? "Update bank account" : "Add bank account"}
          onClose={() => { if (!financeBusy) setBankModalOpen(false); }}>
          <p className={styles.modalIntro}>Only the last four digits will be visible after saving. Existing payout requests keep their original bank details.</p>
          {error && <p className={styles.errorBanner} role="alert">{error}</p>}
          <form onSubmit={async event => { if (await saveBankAccount(event)) setBankModalOpen(false); }} className={styles.financeForm}>
            <label>Account holder name<input required maxLength={120} value={bankAccountForm.accountHolderName} onChange={event => setBankAccountForm(current => ({ ...current, accountHolderName: event.target.value }))} /></label>
            <label>Bank name<input required maxLength={120} value={bankAccountForm.bankName} onChange={event => setBankAccountForm(current => ({ ...current, bankName: event.target.value }))} /></label>
            <label>Branch name<input required maxLength={120} value={bankAccountForm.branchName} onChange={event => setBankAccountForm(current => ({ ...current, branchName: event.target.value }))} /></label>
            <label>Account number<input required type="password" inputMode="numeric" autoComplete="new-password" maxLength={40} value={bankAccountForm.accountNumber} onChange={event => setBankAccountForm(current => ({ ...current, accountNumber: event.target.value }))} placeholder="Enter full number to save" /></label>
            <div className={styles.modalActions}><button type="button" className={styles.secondaryAction} onClick={() => setBankModalOpen(false)}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={financeBusy}>{financeBusy ? "Saving…" : "Save bank account"}</button></div>
          </form>
        </ModalDialog>
        <div className={styles.activityGrid}>
        <section className={styles.activityPanel} aria-label="Payout history">
          <div className={styles.sectionHeading}>
            <div>
              <h2>Payout history</h2>
            </div>
          </div>
          {data?.payouts?.length ? data.payouts.map(row => (
            <article className={styles.activityItem} key={row.payout_id}>
              <span className={styles.activityIcon}><WalletCards size={17} /></span>
              <div className={styles.activityDetails}>
                <div className={styles.activityTopline}>
                  <strong>{money(row.amount)}</strong>
                  <span className={styles.activityStatus} data-status={row.status}>{row.status}</span>
                </div>
                <p>{row.bank_reference || "Reference pending"} · {row.bank_name_snapshot || "Bank"} · •••• {row.account_last4_snapshot || "—"}</p>
                {row.review_reason && <p className={styles.reviewNote} role="status">Admin review: {row.review_reason}</p>}
                <div className={styles.allocationList}>
                  {row.allocations.map(item => <small key={item.earning_id}>Booking #{item.booking_id}: {money(item.amount)}</small>)}
                </div>
              </div>
            </article>
          )) : <p className={styles.emptyMessage}>No payout requests yet.</p>}
        </section>
        <section className={styles.activityPanel} aria-label="Disputes">
          <div className={styles.sectionHeading}>
            <div>
              <h2>Service complaints</h2>
            </div>
          </div>
          {data?.disputes?.length ? data.disputes.map(row => (
            <article className={styles.disputeItem} key={row.dispute_id}>
              <div className={styles.activityTopline}>
                <strong>Booking #{row.booking_id}</strong>
                <span className={styles.activityStatus} data-status={row.status}>{row.status.replaceAll("_", " ")}</span>
              </div>
              <p className={styles.disputeReason}>{row.reason}</p>
              <p className={styles.disputeDescription}>{row.description}</p>
              {row.sitter_response ? (
                <p className={styles.reviewNote}>Your response: {row.sitter_response}</p>
              ) : ["OPEN", "UNDER_REVIEW"].includes(row.status) && (
                <button className={styles.secondaryAction} disabled={replyBusy} onClick={() => replyToDispute(row.dispute_id)}>Respond</button>
              )}
            </article>
          )) : <p className={styles.emptyMessage}>No service complaints.</p>}
        </section>
        </div>
        {/* Transactions Table Panel */}
        <section className={styles.tablePanel}>
          <div className={styles.tablePanelHead}>
            <div>
              <h2>Booking transactions</h2>
              <p className={styles.panelSubtitle}>
                {filteredTransactions.length} {filteredTransactions.length === 1 ? "record" : "records"} found
              </p>
            </div>
            <Link
              href="/sitter/earnings/transactions"
              className={styles.viewLink}
            >
              View full history <ChevronRight size={14} />
            </Link>
          </div>

          {/* Filter Bar */}
          <div className={styles.filterRow}>
            <div className={styles.segmentedControl}>
              <button
                type="button"
                className={`${styles.segmentBtn} ${activeTab === "all" ? styles.active : ""}`}
                aria-pressed={activeTab === "all"} onClick={() => setActiveTab("all")}
              >
                All ({data?.transactions?.length || 0})
              </button>
              <button
                type="button"
                className={`${styles.segmentBtn} ${activeTab === "completed" ? styles.active : ""}`}
                aria-pressed={activeTab === "completed"} onClick={() => setActiveTab("completed")}
              >
                Completed ({completedCount})
              </button>
              <button
                type="button"
                className={`${styles.segmentBtn} ${activeTab === "in_progress" ? styles.active : ""}`}
                aria-pressed={activeTab === "in_progress"} onClick={() => setActiveTab("in_progress")}
              >
                In Progress ({data.transactions.filter(t => t.status === "in_progress").length})
              </button>
            </div>

            <div className={styles.searchWrap}>
              <Search size={16} aria-hidden="true" />
              <input
                type="search" aria-label="Search transactions"
                className={styles.searchInput}
                placeholder="Search pet, owner, service..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {filteredTransactions.length ? (
            <ul className={styles.transactions}>
              {filteredTransactions.map(t => (
                <li key={t.earningId ?? t.id}>
                  <Link href={`/sitter/bookings/${t.id}`}>
                    <div className={styles.pet}>
                      <i><PawPrint size={18} /></i>
                      <div><strong>{t.pet || "Pet"} · #{t.id}</strong>
                        <small>{[t.service, t.owner].filter(Boolean).join(" · ")}</small>
                      </div>
                    </div>
                    <div>
                      <span className={styles.activityStatus} data-status={t.status}>{t.status.replaceAll("_", " ")}</span>
                      <small>{t.date && new Date(t.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</small>
                    </div>
                    <div className={styles.amount}>
                      <strong>{money(t.total)}</strong>
                      <small>{t.availabilityReason && t.availabilityReason + " · "}Withdrawable {money(t.withdrawableAmount)}</small>
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <div className={styles.emptyBlock}>
            <p>{searchQuery || activeTab !== "all" ? "No transactions match your filters." : "Your transactions will appear here as you earn."}</p>
          </div>}
        </section>
      </div>
    </div>
  );
}
