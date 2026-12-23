"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ChartNoAxesCombined, CircleDollarSign, Download, Eye, FileText, ListFilter, RefreshCw, UsersRound, Wallet, X } from "lucide-react";
import styles from "./page.module.css";

const periodOptions = [
  { value: "all_time", label: "All Time" },
  { value: "last_30_days", label: "Last 30 Days" },
  { value: "this_month", label: "This Month" },
  { value: "this_year", label: "This Year" },
];

function formatCurrency(value) {
  return `Rs. ${Number(value || 0).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatReceiptDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-LK", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

async function loadLogoDataUrl() {
  const response = await fetch("/petsphere-logo.svg");
  if (!response.ok) {
    throw new Error("PetSphere logo could not be loaded.");
  }

  const logoUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new window.Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("PetSphere logo could not be prepared for the receipt."));
      image.src = logoUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Receipt image rendering is not supported by this browser.");
    }

    context.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(logoUrl);
  }
}

async function createTransactionPdf(transaction) {
  const { jsPDF } = await import("jspdf");
  const logo = await loadLogoDataUrl();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 18;
  const valueX = 77;
  const valueWidth = pageWidth - valueX - margin;
  let cursorY = 54;

  pdf.addImage(logo, "PNG", margin, 13, 61, 15.25);
  pdf.setTextColor(54, 41, 41);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text("TRANSACTION RECEIPT", pageWidth - margin, 20, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(118, 102, 101);
  pdf.text(`Transaction date: ${formatReceiptDate(transaction.createdAt)}`, pageWidth - margin, 27, { align: "right" });
  pdf.setDrawColor(173, 63, 66);
  pdf.setLineWidth(0.7);
  pdf.line(margin, 37, pageWidth - margin, 37);

  function drawSection(title) {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(161, 61, 63);
    pdf.text(title.toUpperCase(), margin, cursorY);
    cursorY += 7;
  }

  function drawField(label, value, { emphasize = false } = {}) {
    const text = value || "—";
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(118, 102, 101);
    pdf.text(label, margin, cursorY);
    pdf.setFont("helvetica", emphasize ? "bold" : "normal");
    pdf.setFontSize(emphasize ? 11 : 9);
    pdf.setTextColor(54, 41, 41);
    const lines = pdf.splitTextToSize(String(text), valueWidth);
    pdf.text(lines, valueX, cursorY);
    cursorY += Math.max(7, lines.length * 4.5 + 2);
  }

  drawSection("Transaction information");
  drawField("Transaction ID", transaction.transactionId, { emphasize: true });
  drawField("Payment status", transaction.statusLabel);
  drawField("Service type", transaction.serviceType);
  drawField("Booking ID", transaction.bookingId ? `#${transaction.bookingId}` : "Not provided");
  drawField("Payment reference", transaction.transactionRef || "Not provided");
  drawField("Invoice number", transaction.invoiceNumber || "Not provided");
  drawField("Payment method", transaction.paymentMethod || "Not provided");
  cursorY += 3;

  drawSection("Customer and sitter");
  drawField("Customer / owner", transaction.ownerName);
  drawField("Sitter", transaction.sitterName);
  cursorY += 3;

  drawSection("Payment breakdown");
  drawField("Total transaction amount", transaction.amountLabel, { emphasize: true });
  drawField("Platform fee", transaction.platformFeeLabel);
  drawField("Net sitter earnings", transaction.netAmountLabel, { emphasize: true });

  const pageHeight = pdf.internal.pageSize.getHeight();
  pdf.setDrawColor(238, 226, 224);
  pdf.line(margin, pageHeight - 28, pageWidth - margin, pageHeight - 28);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(161, 61, 63);
  pdf.text("Thank you for using PetSphere!", margin, pageHeight - 19);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(118, 102, 101);
  pdf.text("This is a system-generated receipt.", margin, pageHeight - 12);

  const fileId = String(transaction.transactionId || transaction.id)
    .replace(/^#/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  pdf.save(`PetSphere_Receipt_${fileId}.pdf`);
}

function initials(name) {
  return String(name || "")
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function statusClass(status) {
  return String(status || "").toLowerCase();
}

function ExportCsv(rows, period) {
  const csv = [
    ["Date", "Transaction ID", "User", "Sitter", "Service Type", "Amount", "Platform Fee", "Net Amount", "Status"],
    ...rows.map((row) => [
      row.displayDate,
      row.transactionId,
      row.ownerName,
      row.sitterName,
      row.serviceType,
      row.amountLabel,
      row.platformFeeLabel,
      row.netAmountLabel,
      row.statusLabel,
    ]),
  ]
    .map((line) => line.map((value) => `"${String(value || "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `petsphere-earnings-${period}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function AdminEarningsPage() {
  const [period, setPeriod] = useState("all_time");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState("");

  const loadEarnings = async (selectedPeriod = period) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ period: selectedPeriod, includeFinancialSummary: "false", page: String(currentPage), status: statusFilter, service: serviceFilter });
      const response = await fetch(`/api/admin/earnings?${params}`, {
        cache: "no-store",
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.message || "Earnings data could not be loaded.");
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError.message || "Earnings data could not be loaded.");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/earnings?${new URLSearchParams({ period, includeFinancialSummary: "false", page: String(currentPage), status: statusFilter, service: serviceFilter })}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Earnings data could not be loaded.");
        return payload;
      })
      .then((payload) => { setData(payload); setError(""); })
      .catch((loadError) => { if (loadError.name !== "AbortError") { setError(loadError.message || "Earnings data could not be loaded."); setData(null); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [period, currentPage, statusFilter, serviceFilter]);

  useEffect(() => {
    if (!selectedTransaction) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSelectedTransaction(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [selectedTransaction]);

  const transactions = data?.transactions || [];

  const filteredTransactions = transactions;
  const services = data?.serviceOptions || [];
  const totalPages = data?.totalPages || 0;
  const firstVisible = data?.totalTransactions ? (currentPage - 1) * (data.pageSize || 12) + 1 : 0;
  const lastVisible = firstVisible + filteredTransactions.length - 1;

  const summary = data?.summary || {};
  const volumeTrend = summary.volumeTrend == null ? (data?.compareLabel || "Past 30 Days") : `${summary.volumeTrend > 0 ? "+" : ""}${summary.volumeTrend.toFixed(1)}%`;
  const feeTrend = summary.feeTrend == null ? (data?.compareLabel || "Past 30 Days") : `${summary.feeTrend > 0 ? "+" : ""}${summary.feeTrend.toFixed(1)}%`;

  const downloadReceipt = async () => {
    if (!selectedTransaction || pdfLoading) return;
    setPdfLoading(true);
    setPdfError("");
    try {
      await createTransactionPdf(selectedTransaction);
    } catch (downloadError) {
      console.error("Transaction receipt PDF could not be generated:", downloadError);
      setPdfError("The PDF could not be generated. Please try again.");
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTitleRow}>
          <Link className={styles.backLink} href="/admin/earnings" aria-label="Back to earnings overview" title="Back to earnings overview">
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <h1>Transaction History</h1>
        </div>
        <strong className={styles.headerCount}>{loading && !data ? "Loading transactions" : `${transactions.length} ${transactions.length === 1 ? "transaction" : "transactions"}`}</strong>
      </header>

      {error && <div className={styles.errorState} role="alert">{error}</div>}

      {loading && !data ? (
        <div className={styles.loadingState}>Loading earnings data…</div>
      ) : (
        <>
          <div className={styles.summaryGrid}>
            <article className={styles.summaryCard}>
              <div className={styles.metricTop}>
                <span className={styles.summaryIcon}><CircleDollarSign size={19} aria-hidden="true" /></span>
                <span className={styles.summaryTrend}>{volumeTrend}</span>
              </div>
              <div className={styles.metricCopy}>
                <small>Total Volume</small>
                <strong>{formatCurrency(summary.totalVolume)}</strong>
              </div>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricTop}>
                <span className={styles.summaryIcon}><ChartNoAxesCombined size={19} aria-hidden="true" /></span>
                <span className={styles.summaryTrend}>{feeTrend}</span>
              </div>
              <div className={styles.metricCopy}>
                <small>Platform Fees</small>
                <strong>{formatCurrency(summary.platformFees)}</strong>
              </div>
            </article>
            <article className={styles.summaryCard}>
              <div className={styles.metricTop}>
                <span className={`${styles.summaryIcon} ${styles.good}`}><Wallet size={19} aria-hidden="true" /></span>
              </div>
              <div className={styles.metricCopy}>
                <small>Successful Payouts</small>
                <strong>{formatCurrency(summary.successfulPayouts)}</strong>
              </div>
            </article>
          </div>

          <article className={styles.tableCard}>
            <div className={styles.sectionHeading}>
              <div>
                <h2>Transaction History</h2>
              </div>
              <div className={styles.headerControls}>
                <label className={styles.periodPicker}>
                  <CalendarDays size={18} aria-hidden="true" />
                  <select value={period} onChange={(event) => { if (event.target.value !== period) { setLoading(true); setError(""); setCurrentPage(1); setPeriod(event.target.value); } }} aria-label="Transaction period">
                    {periodOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <button type="button" className={styles.filterButton} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}>
                  <ListFilter size={18} aria-hidden="true" />
                  Filter
                </button>
                <button type="button" className={styles.refreshButton} onClick={() => loadEarnings(period)}>
                  <RefreshCw size={18} aria-hidden="true" />
                  Refresh
                </button>
              </div>
            </div>

            {filtersOpen && (
              <div className={styles.filterPanel}>
                <label>
                  Status
                  <select value={statusFilter} onChange={(event) => { setLoading(true); setCurrentPage(1); setStatusFilter(event.target.value); }}>
                    <option value="all">All</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                    <option value="refunded">Refunded</option>
                    <option value="chargeback">Chargeback</option>
                  </select>
                </label>
                <label>
                  Service Type
                  <select value={serviceFilter} onChange={(event) => { setLoading(true); setCurrentPage(1); setServiceFilter(event.target.value); }}>
                    <option value="all">All</option>
                    {services.map((service) => (
                      <option key={service} value={service}>{service}</option>
                    ))}
                  </select>
                </label>
                <button type="button" className={styles.clearButton} onClick={() => { setLoading(true); setCurrentPage(1); setStatusFilter("all"); setServiceFilter("all"); }}>
                  Clear filters
                </button>
              </div>
            )}

            <div className={styles.tableWrap}>
              <table>
                <thead>
                  <tr>
                    <th>Transaction</th>
                    <th>Date</th>
                    <th>Service</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th><span className={styles.visuallyHidden}>Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td>
                        <div className={styles.userCell}>
                          <span className={styles.avatar}>{initials(transaction.ownerName || transaction.sitterName)}</span>
                          <div>
                            <strong>{transaction.ownerName}</strong>
                            <small>Sitter: {transaction.sitterName}</small>
                            <span className={styles.transactionId}>{transaction.transactionId}</span>
                          </div>
                        </div>
                      </td>
                      <td className={styles.dateCell}>{transaction.displayDate}</td>
                      <td><span className={styles.serviceBadge}>{transaction.serviceType}</span></td>
                      <td className={styles.amount}>{transaction.amountLabel}</td>
                      <td>
                        <span className={`${styles.statusPill} ${styles[statusClass(transaction.status)]}`}>
                          {transaction.statusLabel}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.viewButton}
                          aria-label={`View transaction ${transaction.transactionId}`}
                          onClick={() => {
                            setSelectedTransaction(transaction);
                            setPdfError("");
                          }}
                        >
                          <Eye size={18} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!filteredTransactions.length && (
                <div className={styles.emptyState}>
                  <strong>No transactions found</strong>
                  <span>Try a different filter or period.</span>
                </div>
              )}
            </div>

            <footer className={styles.footer}>
              <span>Showing {firstVisible}{lastVisible ? ` - ${lastVisible}` : ""} of {data?.totalTransactions || 0} transactions</span>
              <div className={styles.pagination}>
                <button type="button" disabled={currentPage <= 1 || loading} aria-label="Previous page" onClick={() => { setLoading(true); setCurrentPage((page) => Math.max(1, page - 1)); }}>‹</button>
                <button type="button" className={styles.current} aria-current="page" aria-label={`Page ${currentPage} of ${totalPages || 1}`}>{currentPage}</button>
                <span>of {totalPages}</span>
                <button type="button" disabled={currentPage >= totalPages || loading} aria-label="Next page" onClick={() => { setLoading(true); setCurrentPage((page) => Math.min(totalPages, page + 1)); }}>›</button>
              </div>
            </footer>
          </article>
        </>
      )}

      {selectedTransaction && (
        <div
          className={styles.receiptOverlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedTransaction(null);
          }}
        >
          <section
            className={styles.receiptModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="transaction-receipt-title"
          >
            <header className={styles.receiptHeader}>
              <Image className={styles.receiptLogo} src="/petsphere-logo.svg" alt="PetSphere" width={190} height={48} />
              <div className={styles.receiptHeading}>
                <h2 id="transaction-receipt-title">Transaction Receipt</h2>
                <span>{formatReceiptDate(selectedTransaction.createdAt)}</span>
                <small>Transaction date</small>
              </div>
              <button
                type="button"
                className={styles.receiptClose}
                onClick={() => setSelectedTransaction(null)}
                aria-label="Close transaction receipt"
              >
                <X size={19} aria-hidden="true" />
              </button>
            </header>

            <div className={styles.receiptBody}>
              <div className={styles.receiptIdRow}>
                <span>Transaction ID</span>
                <strong>{selectedTransaction.transactionId}</strong>
                <span className={`${styles.statusPill} ${styles[statusClass(selectedTransaction.status)] || styles.unknown} ${selectedTransaction.status === "failed" ? styles.receiptFailed : ""}`}>
                  {selectedTransaction.statusLabel}
                </span>
              </div>

              <div className={styles.receiptContentGrid}>
                <section className={styles.receiptSection} aria-labelledby="receipt-info-title">
                  <h3 id="receipt-info-title"><FileText size={16} aria-hidden="true" /> Transaction information</h3>
                  <div className={styles.receiptDetails}>
                    <div><span>Service type</span><strong>{selectedTransaction.serviceType || "—"}</strong></div>
                    <div><span>Booking ID</span><strong>{selectedTransaction.bookingId ? `#${selectedTransaction.bookingId}` : "Not provided"}</strong></div>
                    <div><span>Payment reference</span><strong>{selectedTransaction.transactionRef || "Not provided"}</strong></div>
                    <div><span>Invoice number</span><strong>{selectedTransaction.invoiceNumber || "Not provided"}</strong></div>
                    <div><span>Payment method</span><strong>{selectedTransaction.paymentMethod || "Not provided"}</strong></div>
                  </div>
                </section>

                <div className={styles.receiptSide}>
                  <section className={styles.receiptSection} aria-labelledby="receipt-people-title">
                    <h3 id="receipt-people-title"><UsersRound size={16} aria-hidden="true" /> Customer and sitter</h3>
                    <div className={styles.receiptPeople}>
                      <div><span>Customer / owner</span><strong>{selectedTransaction.ownerName || "Not provided"}</strong></div>
                      <div><span>Sitter</span><strong>{selectedTransaction.sitterName || "Not provided"}</strong></div>
                    </div>
                  </section>

                  <section className={styles.paymentSection} aria-labelledby="receipt-payment-title">
                    <h3 id="receipt-payment-title">Payment breakdown</h3>
                    <div><span>Total transaction amount</span><strong>{selectedTransaction.amountLabel}</strong></div>
                    <div><span>Platform fee</span><strong>{selectedTransaction.platformFeeLabel}</strong></div>
                    <div className={styles.payoutRow}><span>Net sitter earnings</span><strong>{selectedTransaction.netAmountLabel}</strong></div>
                  </section>
                </div>
              </div>

              <footer className={styles.receiptFooter}>
                <strong>Thank you for using PetSphere!</strong>
                <span>This is a system-generated receipt.</span>
              </footer>
            </div>

            <div className={styles.receiptActions}>
              {pdfError && <p className={styles.pdfError} role="alert">{pdfError}</p>}
              <button type="button" onClick={downloadReceipt} disabled={pdfLoading}>
                <Download size={16} aria-hidden="true" />
                {pdfLoading ? "Preparing PDF…" : "Download PDF"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
