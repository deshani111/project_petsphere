'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowDownLeft,
  BadgeCheck,
  Banknote,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  FileCheck2,
  ListFilter,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import styles from './page.module.css';

const currency = value => `Rs. ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fullName = user => [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'Unknown sitter';

function MetricCard({ icon: Icon, label, value, detail, tone }) {
  return (
    <article className={`${styles.metricCard} ${styles[`metric${tone}`]}`}>
      <div className={styles.metricTop}>
        <span className={styles.metricIcon}><Icon size={18} aria-hidden="true" /></span>
        <span className={styles.metricLabel}>{label}</span>
      </div>
      <strong>{currency(value)}</strong>
      <small>{detail}</small>
    </article>
  );
}

function Status({ value }) {
  const status = String(value || 'Unknown');
  return <span className={`${styles.statusBadge} ${styles[`status${status}`] || ''}`}>{status.replaceAll('_', ' ')}</span>;
}

function EmptyState({ title, detail }) {
  return <div className={styles.emptyState}><span><FileCheck2 size={20} aria-hidden="true" /></span><strong>{title}</strong><small>{detail}</small></div>;
}

export default function FinancePage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealedDetails, setRevealedDetails] = useState(null);
  const [releaseEarning, setReleaseEarning] = useState(null);
  const [transferPayout, setTransferPayout] = useState(null);
  const [transferReference, setTransferReference] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const revealTimeout = useRef(null);
  const [sitterId, setSitterId] = useState('');
  const [payoutStatus, setPayoutStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [earningStatus, setEarningStatus] = useState('');
  const [refundStatus, setRefundStatus] = useState('');
  const [disputeStatus, setDisputeStatus] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const load = useCallback(async () => {
    const query = new URLSearchParams({
      page: String(page),
      ...(sitterId ? { sitterId } : {}),
      ...(search ? { search } : {}),
      ...(earningStatus ? { earningStatus } : {}),
      ...(refundStatus ? { refundStatus } : {}),
      ...(disputeStatus ? { disputeStatus } : {}),
      ...(payoutStatus ? { payoutStatus } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    });
    const response = await fetch(`/api/admin/finance?${query}`, { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.message || 'Unable to load finance records.');
    setData(payload);
    setError('');
  }, [sitterId, payoutStatus, earningStatus, refundStatus, disputeStatus, search, from, to, page]);

  useEffect(() => {
    const timer = setTimeout(() => { load().catch(cause => setError(cause.message)); }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => () => clearTimeout(revealTimeout.current), []);

  async function submit(path, method, body) {
    if (busy) return false;
    clearTimeout(revealTimeout.current);
    setRevealedDetails(null);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.message || 'Action failed.');
      setSuccess('Finance record updated.');
      try { await load(); } catch { setSuccess('The change was saved, but the latest finance records could not be loaded. Refresh this page before taking another action.'); }
      return true;
    } catch (cause) {
      setError(cause.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function hideBankDetails() {
    clearTimeout(revealTimeout.current);
    setRevealedDetails(null);
  }

  async function confirmTransfer(event) {
    event.preventDefault();
    if (!transferPayout || !transferReference.trim() || !transferDate) return;
    const saved = await submit(`/api/admin/payouts/${transferPayout.payout_id}`, 'PATCH', {
      status: 'COMPLETED', bankReference: transferReference.trim(), transferDate,
    });
    if (saved) { setTransferPayout(null); setTransferReference(''); setTransferDate(''); }
  }

  async function confirmEarningRelease() {
    if (!releaseEarning) return;
    const saved = await submit(`/api/admin/earnings/${releaseEarning.earning_id}/release`, 'POST', {});
    if (saved) setReleaseEarning(null);
  }

  async function revealBankDetails(payoutId) {
    if (!window.confirm('Reveal this payout’s full bank account number? This access is recorded in the finance audit log.')) return;
    clearTimeout(revealTimeout.current);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`/api/admin/payouts/${payoutId}/bank-details`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.message || 'Unable to reveal bank details.');
      setRevealedDetails(payload.bankDetails);
      revealTimeout.current = setTimeout(() => setRevealedDetails(null), 30000);
      setSuccess('Bank details revealed and access audited.');
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  const summary = data?.summary;
  const counts = data?.pagination?.counts || {};
  const showPayoutActions = Boolean(data?.payouts?.some(row => ['REQUESTED', 'PROCESSING'].includes(row.status)));
  const hasFilters = Boolean(search || sitterId || earningStatus || refundStatus || disputeStatus || payoutStatus || from || to);
  const clearFilters = () => {
    setSearch(''); setSitterId(''); setEarningStatus(''); setRefundStatus('');
    setDisputeStatus(''); setPayoutStatus(''); setFrom(''); setTo(''); setPage(1);
  };

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div className={styles.titleBlock}>
          <div className={styles.headerTitleRow}>
            <Link className={styles.backLink} href="/admin/earnings" aria-label="Back to earnings overview" title="Back to earnings overview"><ArrowLeft size={18} aria-hidden="true" /></Link>
            <div><h1>Finance operations</h1></div>
          </div>
        </div>
      </header>

      {error && <div role="alert" className={styles.error}><AlertTriangle size={17} aria-hidden="true" /><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
      {success && <div role="status" className={styles.success}><ShieldCheck size={17} aria-hidden="true" /><span>{success}</span><button type="button" aria-label="Dismiss notification" onClick={() => setSuccess('')}><X size={16} /></button></div>}

      {!data && !error && <section className={styles.loadingPanel} aria-label="Loading finance records"><RefreshCw size={18} /><span>Loading finance workspace…</span></section>}

      {summary && <>
        <section className={styles.metrics} aria-label="Finance overview">
          <MetricCard icon={CircleDollarSign} label="Owner payments" value={summary.ownerPayments} detail="Verified payment volume" tone="Volume" />
          <MetricCard icon={BadgeCheck} label="Platform commissions" value={summary.platformCommissions} detail="Commission earned" tone="Commission" />
          <MetricCard icon={Wallet} label="Sitter earnings" value={summary.sitterEarnings} detail="Net earnings recorded" tone="Earnings" />
          <MetricCard icon={Banknote} label="Bank payouts" value={summary.paidOut} detail="Transfers confirmed" tone="Payout" />
        </section>

        <section className={styles.balanceOverview} aria-label="Finance balances">
          <div className={styles.balanceGroup}>
            <div className={styles.balanceHeading}><span className={styles.balanceIcon}><Wallet size={16} /></span><div><h2>Balance by status</h2></div></div>
            {[
              ['Held earnings', summary.pending, 'pending'],
              ['Release eligible', summary.eligibleForRelease, 'eligible'],
              ['Available', summary.available, 'available'],
              ['Reserved payouts', summary.reserved, 'reserved'],
              ['On hold', summary.onHold, 'hold'],
            ].map(([label, value, tone]) => <div className={`${styles.balanceItem} ${styles[`balance${tone}`]}`} key={label}><small>{label}</small><strong>{currency(value)}</strong></div>)}
          </div>
          <div className={`${styles.balanceGroup} ${styles.reconciliationGroup}`}>
            <div className={styles.balanceHeading}><span className={`${styles.balanceIcon} ${styles.reconcileIcon}`}><RefreshCw size={15} /></span><div><h2>Adjustments & recovery</h2></div></div>
            {[
              ['Payout recovery', summary.payoutRecovery, ArrowDownLeft],
              ['Confirmed refunds', summary.refunded, RefreshCw],
              ['Chargebacks', summary.chargebacks, AlertTriangle],
            ].map(([label, value, Icon]) => <div className={styles.reconcileItem} key={label}><span><Icon size={14} aria-hidden="true" />{label}</span><strong>{currency(value)}</strong></div>)}
          </div>
        </section>

        <section className={styles.filterPanel} aria-label="Filter finance records">
          <div className={styles.filterHeader}>
            <div className={styles.filterTitle}><span className={styles.filterIcon}><Search size={17} /></span><div><h2>Find finance activity</h2></div></div>
          </div>
          <div className={styles.filterToolbar}>
            <label className={styles.searchFilter}><span className={styles.visuallyHidden}>Search records</span><div className={styles.inputWithIcon}><Search size={15} aria-hidden="true" /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search booking, payment, reference, or sitter" /></div></label>
            <div className={styles.filterActions}>
              {hasFilters && <span className={styles.activeFilters}>Filters active</span>}
              <button className={styles.filterToggle} type="button" aria-expanded={filtersOpen} aria-controls="finance-extra-filters" onClick={() => setFiltersOpen(open => !open)}><ListFilter size={15} aria-hidden="true" />Filters</button>
              <button className={styles.refreshButton} type="button" onClick={() => load().catch(cause => setError(cause.message))} disabled={busy}><RefreshCw size={15} aria-hidden="true" /> Refresh</button>
              {hasFilters && <button className={styles.clearButton} type="button" onClick={clearFilters}>Clear</button>}
            </div>
          </div>
          {filtersOpen && <div className={styles.filters} id="finance-extra-filters">
            <label><span>Sitter ID</span><input inputMode="numeric" value={sitterId} onChange={event => { setSitterId(event.target.value.replace(/\D/g, '')); setPage(1); }} placeholder="All sitters" /></label>
            <label><span>Earning status</span><select value={earningStatus} onChange={event => { setEarningStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['PENDING','AVAILABLE','ON_HOLD','PAID','REVERSED'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
            <label><span>Refund status</span><select value={refundStatus} onChange={event => { setRefundStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['APPROVED','PROCESSING','COMPLETED','FAILED'].map(value => <option key={value}>{value}</option>)}</select></label>
            <label><span>Dispute status</span><select value={disputeStatus} onChange={event => { setDisputeStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['OPEN','UNDER_REVIEW','REJECTED','RESOLVED'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
            <label><span>Payout status</span><select value={payoutStatus} onChange={event => { setPayoutStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['REQUESTED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].map(value => <option key={value}>{value}</option>)}</select></label>
            <label><span>From date</span><div className={styles.inputWithIcon}><CalendarDays size={15} aria-hidden="true" /><input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} /></div></label>
            <label><span>To date</span><div className={styles.inputWithIcon}><CalendarDays size={15} aria-hidden="true" /><input type="date" value={to} onChange={event => { setTo(event.target.value); setPage(1); }} /></div></label>
          </div>}
        </section>

        <nav className={styles.sectionNav} aria-label="Finance work areas">
          <a href="#earnings"><CreditCard size={15} aria-hidden="true" /> Earnings <span>{counts.earnings || 0}</span></a>
          <a href="#payouts"><Banknote size={15} aria-hidden="true" /> Payouts <span>{counts.payouts || 0}</span></a>
          <a href="#disputes"><AlertTriangle size={15} aria-hidden="true" /> Disputes <span>{counts.disputes || 0}</span></a>
          <a href="#refunds"><RefreshCw size={15} aria-hidden="true" /> Refunds <span>{counts.refunds || 0}</span></a>
        </nav>

        <section className={styles.panel} id="earnings">
          <div className={styles.panelHeading}><div><h2>Earnings & release eligibility</h2></div><span className={styles.sectionCount}>{counts.earnings || 0} records</span></div>
          {!data.earnings.length ? <EmptyState title="No earnings found" detail="Verified payment earnings will appear here." /> : <div className={styles.scroll}><table><thead><tr><th>Booking / payment</th><th>Sitter</th><th>Owner paid</th><th>Commission</th><th>Sitter balance</th><th>Status</th><th>Action</th></tr></thead><tbody>
            {data.earnings.map(row => <tr key={row.earning_id}>
              <td data-label="Booking / payment"><strong>Booking #{row.booking_id}</strong><small>Payment {row.payment.gateway_payment_id || '—'}</small></td>
              <td data-label="Sitter"><strong>{fullName(row.pet_sitter.users)}</strong><small>{row.pet_sitter.users.email}</small></td>
              <td data-label="Owner paid" className={styles.moneyCell}>{currency(row.gross_amount)}</td>
              <td data-label="Commission" className={styles.moneyCell}>{currency(row.commission_amount)}<small>{(row.commission_bps / 100).toFixed(2)}% rate</small></td>
              <td data-label="Sitter balance" className={styles.moneyCell}>{currency(Number(row.sitter_amount) - Number(row.earning_adjustment))}</td>
              <td data-label="Status"><Status value={row.status} /></td>
              <td data-label="Action" className={styles.actionCell}>{row.status === 'PENDING' ? <><button className={styles.primaryAction} disabled={busy || Boolean(row.releaseBlockedReason)} title={row.releaseBlockedReason || 'Release held sitter earnings'} onClick={() => { setError(''); setReleaseEarning(row); }}><Check size={14} />Release funds</button>{row.releaseBlockedReason && <small className={styles.actionHint}>{row.releaseBlockedReason}</small>}</> : <span className={styles.mutedText}>No action needed</span>}
              </td>
            </tr>)}
          </tbody></table></div>}
        </section>

        <section className={styles.panel} id="payouts">
          <div className={styles.panelHeading}><div><h2>Sitter payout requests</h2></div><span className={styles.sectionCount}>{counts.payouts || 0} records</span></div>
          {revealedDetails && <aside role="status" className={styles.bankReveal}><div><ShieldCheck size={17} /><strong>Audited bank details · payout #{revealedDetails.payoutId}</strong></div><p>{revealedDetails.accountHolderName} · {revealedDetails.bankName}, {revealedDetails.branchName}</p><p>Account: <strong>{revealedDetails.accountNumber}</strong></p><button className={styles.secondaryAction} onClick={hideBankDetails}>Hide account number</button></aside>}
          {!data.payouts.length ? <EmptyState title="No payout requests" detail="Sitter payout requests will appear here." /> : <div className={`${styles.scroll} ${styles.responsiveTable}`}><table><thead><tr><th>Request</th><th>Sitter / bank snapshot</th><th>Amount</th><th>Status / review</th><th>Reference</th>{showPayoutActions && <th>Action</th>}</tr></thead><tbody>
            {data.payouts.map(row => <tr key={row.payout_id}>
              <td data-label="Request"><strong>Payout #{row.payout_id}</strong>{row.allocations.map(item => <small key={item.earning_id}>Booking #{item.booking_id}: {currency(item.amount)}</small>)}</td>
              <td data-label="Sitter / bank snapshot"><strong>{fullName(row.sitter)}</strong><small>{row.sitter.email}</small><small>{row.account_holder_snapshot} · {row.bank_name_snapshot || 'Historical account'} · •••• {row.account_last4_snapshot || '—'}</small><button className={styles.inlineAction} disabled={busy || !row.account_last4_snapshot || !['REQUESTED', 'PROCESSING'].includes(row.status)} onClick={() => revealBankDetails(row.payout_id)}>Reveal bank details</button></td>
              <td data-label="Amount" className={styles.moneyCell}>{currency(row.amount)}</td>
              <td data-label="Status / review"><Status value={row.status} />{row.review_required && <><small className={styles.reviewWarning} role="alert">Review required: {row.review_reason}</small><button className={styles.secondaryAction} disabled={busy} onClick={() => { const notes = prompt('Explain why the refund or dispute no longer blocks this payout'); if (notes) submit(`/api/admin/payouts/${row.payout_id}/review`, 'POST', { notes }); }}>Clear review</button></>}</td>
              <td data-label="Reference">{row.bank_reference || '—'}</td>
              {showPayoutActions && <td data-label="Action" className={styles.actionCell}>{row.status === 'REQUESTED' && <><button className={styles.primaryAction} disabled={busy || row.review_required} onClick={() => submit(`/api/admin/payouts/${row.payout_id}`, 'PATCH', { status: 'PROCESSING' })}>Mark processing</button><button className={styles.dangerAction} disabled={busy} onClick={() => { const notes = prompt('Reason for rejecting this payout request'); if (notes) submit(`/api/admin/payouts/${row.payout_id}`, 'PATCH', { status: 'REJECTED', notes }); }}>Reject</button></>}
                {row.status === 'PROCESSING' && <><button className={styles.primaryAction} disabled={busy || row.review_required} onClick={() => { setTransferPayout(row); setTransferReference(''); setTransferDate(new Date().toISOString().slice(0, 10)); }}>Confirm transfer</button><button className={styles.secondaryAction} disabled={busy} onClick={() => { const notes = prompt('Reason for cancelling this in-progress payout'); if (notes) submit(`/api/admin/payouts/${row.payout_id}`, 'PATCH', { status: 'CANCELLED', notes }); }}>Cancel</button><button className={styles.dangerAction} disabled={busy} onClick={() => { const notes = prompt('Reason the bank transfer failed'); if (notes) submit(`/api/admin/payouts/${row.payout_id}`, 'PATCH', { status: 'FAILED', notes }); }}>Mark failed</button></>}
                {!['REQUESTED', 'PROCESSING'].includes(row.status) && <span className={styles.mutedText}>No action needed</span>}
              </td>}
            </tr>)}
          </tbody></table></div>}
        </section>

        <section className={styles.panel} id="disputes">
          <div className={styles.panelHeading}><div><h2>Disputes</h2></div><span className={styles.sectionCount}>{counts.disputes || 0} records</span></div>
          {!data.disputes.length ? <EmptyState title="No disputes to review" detail="Disputes connected to payment activity will appear here." /> : <div className={`${styles.scroll} ${styles.responsiveTable}`}><table><thead><tr><th>Booking</th><th>Reason and evidence</th><th>Sitter response</th><th>Status</th><th>Decision</th></tr></thead><tbody>
            {data.disputes.map(row => <tr key={row.dispute_id}>
              <td data-label="Booking / payment"><strong>Booking #{row.booking_id}</strong><small>Payment #{row.payment_id}</small></td>
              <td data-label="Reason and evidence"><strong>{row.reason}</strong><small>{row.description}</small><small>{Array.isArray(row.evidence) && row.evidence.join(', ')}</small></td>
              <td data-label="Sitter response">{row.sitter_response || <span className={styles.mutedText}>Awaiting response</span>}</td>
              <td data-label="Status"><Status value={row.status} /></td>
              <td data-label="Decision" className={styles.actionCell}>{['OPEN', 'UNDER_REVIEW'].includes(row.status) && <><button className={styles.secondaryAction} disabled={busy} onClick={() => { const notes = prompt('Resolution notes'); if (notes) submit(`/api/admin/disputes/${row.dispute_id}`, 'PATCH', { decision: 'REJECT', notes }); }}>Reject</button><button className={styles.primaryAction} disabled={busy} onClick={() => { const notes = prompt('Refund reason and resolution notes'); const amount = prompt('Refund amount (LKR)'); if (notes && amount) submit(`/api/admin/disputes/${row.dispute_id}`, 'PATCH', { decision: 'REFUND', notes, amount }); }}>Approve refund</button></>}</td>
            </tr>)}
          </tbody></table></div>}
        </section>

        <section className={styles.panel} id="refunds">
          <div className={styles.panelHeading}><div><h2>Refunds</h2></div><span className={styles.sectionCount}>{counts.refunds || 0} records</span></div>
          <form onSubmit={async event => { event.preventDefault(); if (busy) return; const formElement = event.currentTarget; const form = new FormData(formElement); if (await submit('/api/admin/refunds', 'POST', Object.fromEntries(form))) formElement.reset(); }} className={styles.refundForm}><div><strong>Approve a manual refund</strong><small>Use the verified payment ID and confirmed amount.</small></div><input name="paymentId" required placeholder="Verified payment ID" aria-label="Verified payment ID" /><input name="amount" required placeholder="Amount (LKR)" aria-label="Refund amount in LKR" /><input name="reason" required placeholder="Refund reason" aria-label="Refund reason" /><button className={styles.primaryAction} disabled={busy}>Approve refund</button></form>
          {!data.refunds.length ? <EmptyState title="No refund requests" detail="Refund requests will appear here after approval." /> : <div className={`${styles.scroll} ${styles.responsiveTable}`}><table><thead><tr><th>Refund</th><th>Payment</th><th>Amount</th><th>Reason</th><th>Status</th><th>PayHere reference</th><th>Action</th></tr></thead><tbody>
            {data.refunds.map(row => <tr key={row.refund_id}>
              <td data-label="Refund"><strong>Refund #{row.refund_id}</strong></td><td data-label="Payment">Payment #{row.payment_id}</td><td data-label="Amount" className={styles.moneyCell}>{currency(row.amount)}</td><td data-label="Reason">{row.reason}</td><td data-label="Status"><Status value={row.status} /></td><td data-label="PayHere reference">{row.gateway_reference || '—'}</td>
              <td data-label="Action" className={styles.actionCell}>{['APPROVED', 'PROCESSING'].includes(row.status) && <>{row.status === 'APPROVED' && <button className={styles.primaryAction} disabled={busy} onClick={() => submit(`/api/admin/refunds/${row.refund_id}`, 'PATCH', { status: 'PROCESSING' })}>Processing in PayHere</button>}<button className={styles.secondaryAction} disabled={busy} onClick={() => { const gatewayReference = prompt('Confirmed PayHere refund reference'); if (gatewayReference) submit(`/api/admin/refunds/${row.refund_id}`, 'PATCH', { status: 'COMPLETED', gatewayReference }); }}>Record confirmed refund</button><button className={styles.dangerAction} disabled={busy} onClick={() => { const notes = prompt('Failure notes'); if (notes) submit(`/api/admin/refunds/${row.refund_id}`, 'PATCH', { status: 'FAILED', notes }); }}>Mark failed</button></>}</td>
            </tr>)}
          </tbody></table></div>}
        </section>

        <nav className={styles.pagination} aria-label="Finance records pagination">
          <span>Page {data.pagination?.page || 1} <i aria-hidden="true">·</i> {counts.earnings || 0} earnings <i aria-hidden="true">·</i> {counts.payouts || 0} payouts <i aria-hidden="true">·</i> {counts.disputes || 0} disputes <i aria-hidden="true">·</i> {counts.refunds || 0} refunds</span>
          <div><button type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)} aria-label="Previous page"><ChevronLeft size={17} /></button><button type="button" disabled={!data.pagination || Object.values(data.pagination.counts).every(count => page * data.pagination.pageSize >= count)} onClick={() => setPage(value => value + 1)} aria-label="Next page"><ChevronRight size={17} /></button></div>
        </nav>
      </>}

      {releaseEarning && <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setReleaseEarning(null); }}><section className={`${styles.transferModal} ${styles.releaseModal}`} role="dialog" aria-modal="true" aria-labelledby="release-dialog-title" onKeyDown={event => { if (event.key === 'Escape' && !busy) setReleaseEarning(null); }}><header><div><small>Sitter earnings</small><h2 id="release-dialog-title">Release funds?</h2></div><button type="button" aria-label="Close" disabled={busy} onClick={() => setReleaseEarning(null)}><X size={18} /></button></header><p>Confirm this release to make the sitter balance available in PetSphere.</p><dl className={styles.releaseDetails}><div><dt>Booking</dt><dd>#{releaseEarning.booking_id}</dd></div><div><dt>Sitter</dt><dd>{fullName(releaseEarning.pet_sitter.users)}</dd></div><div className={styles.releaseAmount}><dt>Amount to release</dt><dd>{currency(Number(releaseEarning.sitter_amount) - Number(releaseEarning.earning_adjustment))}</dd></div></dl>{error && <p className={styles.modalError} role="alert">{error}</p>}<footer className={styles.releaseActions}><button type="button" className={styles.secondaryAction} autoFocus disabled={busy} onClick={() => setReleaseEarning(null)}>Cancel</button><button type="button" className={styles.primaryAction} disabled={busy} onClick={confirmEarningRelease}>{busy ? 'Releasing…' : 'Release funds'}</button></footer></section></div>}
      {transferPayout && <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setTransferPayout(null); }}><section className={styles.transferModal} role="dialog" aria-modal="true" aria-labelledby="transfer-dialog-title"><header><div><small>Manual bank payout</small><h2 id="transfer-dialog-title">Confirm transfer</h2></div><button type="button" aria-label="Close" disabled={busy} onClick={() => setTransferPayout(null)}><X size={18} /></button></header><p>Enter the bank reference and date after the transfer has been sent.</p><form onSubmit={confirmTransfer}><label>Bank transfer reference<input required maxLength={150} autoFocus value={transferReference} onChange={event => setTransferReference(event.target.value)} placeholder="e.g. bank transaction reference" /></label><label>Actual transfer date<input required type="date" max={new Date().toISOString().slice(0, 10)} value={transferDate} onChange={event => setTransferDate(event.target.value)} /></label><footer><button type="button" className={styles.secondaryAction} disabled={busy} onClick={() => setTransferPayout(null)}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={busy || !transferReference.trim() || !transferDate}>{busy ? 'Saving…' : 'Confirm transfer'}</button></footer></form></section></div>}
    </main>
  );
}
