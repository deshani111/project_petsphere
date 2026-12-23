import { prisma } from '../../lib/prisma';
import { BookingError, cents, money, identifier } from '../bookings/booking-rules.mjs';
import { commissionBps, splitCents, adjustmentCents, disputeDays, disputeWindowOpen, releaseBlockReason, refundWithinBalance } from './finance-rules.mjs';
import { decryptBankAccountNumber, encryptBankAccountNumber } from './bank-account-crypto.mjs';

const activeDispute = { status: { in: ['OPEN', 'UNDER_REVIEW'] } };
const reservedPayoutStatuses = ['REQUESTED', 'PROCESSING'];
const balancePayoutStatuses = [...reservedPayoutStatuses, 'COMPLETED'];
const payoutBlockReason = ({ bookingStatus, completedAt, paymentStatus, verifiedAt, earningStatus, activeDisputes, pendingRefunds }) => {
  if (earningStatus !== 'AVAILABLE') return 'Earnings are not available for payout.';
  if (bookingStatus !== 'completed' || !completedAt) return 'Booking must be completed before payout.';
  if (paymentStatus !== 'completed' || !verifiedAt) return 'A verified successful payment is required.';
  if (activeDisputes > 0) return 'Resolve the active dispute before payout.';
  if (pendingRefunds > 0) return 'Resolve the pending refund before payout.';
  return null;
};
const display = value => JSON.parse(JSON.stringify(value, (_, item) => typeof item === 'bigint' ? String(item) : item));
const audit = (tx, actor, action, entityType, entityId, details = {}) => tx.finance_audit.create({ data: { actor_user_id: actor, action, entity_type: entityType, entity_id: entityId, details } });
const requireText = (value, max, label) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new BookingError(`Enter a valid ${label}.`);
  return value.trim();
};
const amount = value => {
  try { const n = cents(value); if (n <= 0 || n > 9999999999) throw Error(); return n; }
  catch { throw new BookingError('Enter a valid positive amount.'); }
};
const totalCents = values => {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(total)) throw new Error('Financial total exceeds the supported precision.');
  return total;
};
const lkr = value => Number(money(value));
const safeText = (value, max, label) => {
  const text = requireText(value, max, label);
  if (/[<>]/.test(text)) throw new BookingError(`Enter a valid ${label}.`);
  return text;
};
const bankAccountView = row => row && ({
  bankAccountId: String(row.bank_account_id),
  accountHolderName: row.account_holder_name,
  bankName: row.bank_name,
  branchName: row.branch_name,
  accountNumberMasked: `•••• ${row.account_last4}`,
  accountLast4: row.account_last4,
  updatedAt: row.updated_at,
});
const payoutView = row => ({
  payout_id: String(row.payout_id),
  earning_id: String(row.earning_id),
  sitter_id: String(row.sitter_id),
  amount: String(row.amount),
  currency: row.currency,
  status: row.status,
  bank_reference: row.bank_reference,
  transfer_date: row.transfer_date,
  notes: row.notes,
  review_required: row.review_required,
  review_reason: row.review_reason,
  bank_account_id: row.bank_account_id == null ? null : String(row.bank_account_id),
  account_holder_snapshot: row.account_holder_snapshot,
  bank_name_snapshot: row.bank_name_snapshot,
  branch_name_snapshot: row.branch_name_snapshot,
  account_last4_snapshot: row.account_last4_snapshot,
  allocations: row.allocations?.map(item => ({
    earning_id: String(item.earning_id),
    booking_id: item.earning?.booking_id == null ? null : String(item.earning.booking_id),
    amount: String(item.amount),
  })) || [],
  created_at: row.created_at,
  updated_at: row.updated_at,
});

async function financialSnapshot(tx, sitterId = null) {
  const earningWhere = sitterId ? { sitter_id: sitterId } : {};
  const payoutWhere = sitterId ? { sitter_id: sitterId } : {};
  const [earnings, payouts, allocations, verifiedPayments, chargebackPayments, unledgeredPayments, completedRefunds] = await Promise.all([
    tx.sitter_earning.findMany({
      where: earningWhere,
      select: {
        earning_id: true, sitter_id: true, gross_amount: true, commission_amount: true, sitter_amount: true,
        earning_adjustment: true, refunded_amount: true, status: true, released_at: true, available_at: true,
        payment: {
          select: {
            payment_id: true, status: true, amount: true, verified_at: true,
            refunds: { where: { status: { in: ['APPROVED', 'PROCESSING'] } }, select: { refund_id: true } },
          },
        },
        booking: {
          select: {
            status: true, completed_at: true,
            disputes: { where: activeDispute, select: { dispute_id: true } },
          },
        },
      },
    }),
    tx.sitter_payout.findMany({ where: payoutWhere, select: { payout_id: true, amount: true, status: true, review_required: true } }),
    tx.sitter_payout_allocation.findMany({
      where: sitterId ? { earning: { sitter_id: sitterId } } : {},
      select: { earning_id: true, amount: true, payout: { select: { status: true } } },
    }),
    tx.payment.aggregate({
      where: {
        verified_at: { not: null },
        status: { in: ['completed', 'refunded', 'chargeback'] },
        ...(sitterId ? { booking: { sitter_id: sitterId } } : {}),
      },
      _sum: { amount: true },
    }),
    tx.payment.aggregate({
      where: {
        verified_at: { not: null }, status: 'chargeback',
        ...(sitterId ? { booking: { sitter_id: sitterId } } : {}),
      },
      _sum: { amount: true },
    }),
    tx.payment.count({
      where: {
        status: { in: ['completed', 'refunded', 'chargeback'] }, verified_at: { not: null }, earnings: null,
        booking: { sitter_id: sitterId || { not: null } },
      },
    }),
    tx.payment_refund.aggregate({
      where: { status: 'COMPLETED', ...(sitterId ? { payment: { booking: { sitter_id: sitterId } } } : {}) },
      _sum: { amount: true },
    }),
  ]);
  const allocatedByEarning = new Map();
  for (const allocation of allocations) {
    let balances = allocatedByEarning.get(allocation.earning_id);
    if (!balances) {
      balances = { reserved: 0, completed: 0, all: 0 };
      allocatedByEarning.set(allocation.earning_id, balances);
    }
    const allocated = cents(allocation.amount);
    if (reservedPayoutStatuses.includes(allocation.payout.status)) {
      balances.all += allocated;
      balances.reserved += allocated;
    }
    if (allocation.payout.status === 'COMPLETED') {
      balances.all += allocated;
      balances.completed += allocated;
    }
  }

  const totals = {
    verifiedPayments: 0, platformCommissions: 0, sitterEarnings: 0, pending: 0, eligibleForRelease: 0,
    released: 0, available: 0, onHold: 0, reserved: 0, pendingPayoutRequests: 0, paidOut: 0,
    payoutRecovery: 0, refunded: cents(completedRefunds._sum.amount || 0), chargebacks: 0,
  };
  totals.verifiedPayments = cents(verifiedPayments._sum.amount || 0);
  totals.chargebacks = cents(chargebackPayments._sum.amount || 0);
  for (const earning of earnings) {
    const net = cents(earning.sitter_amount) - cents(earning.earning_adjustment);
    const released = Boolean(earning.released_at || earning.available_at) || ['AVAILABLE', 'PAID'].includes(earning.status);
    const allocation = allocatedByEarning.get(earning.earning_id) || { reserved: 0, completed: 0, all: 0 };
    if (earning.payment.status !== 'chargeback') {
      totals.platformCommissions += cents(earning.commission_amount) -
        (cents(earning.refunded_amount) - cents(earning.earning_adjustment));
    }
    totals.sitterEarnings += net;
    if (earning.status === 'PENDING') {
      totals.pending += net;
      if (!releaseBlockReason({
        bookingStatus: earning.booking.status,
        completedAt: earning.booking.completed_at,
        paymentStatus: earning.payment.status,
        verifiedAt: earning.payment.verified_at,
        earningStatus: earning.status,
        activeDisputes: earning.booking.disputes.length,
        pendingRefunds: earning.payment.refunds.length,
      })) totals.eligibleForRelease += net;
    }
    if (earning.status === 'ON_HOLD') totals.onHold += net;
    if (released) totals.released += net;
    if (earning.status === 'AVAILABLE') totals.available += Math.max(0, net - allocation.all);
    if (released) totals.payoutRecovery += Math.max(0, allocation.completed - net);
  }
  for (const payout of payouts) {
    const payoutCents = cents(payout.amount);
    if (reservedPayoutStatuses.includes(payout.status)) {
      totals.reserved += payoutCents;
      totals.pendingPayoutRequests += 1;
    }
    if (payout.status === 'COMPLETED') totals.paidOut += payoutCents;
  }
  for (const key of Object.keys(totals)) {
    if (key !== 'pendingPayoutRequests') totals[key] = lkr(totalCents([totals[key]]));
  }
  totals.unledgeredPayments = unledgeredPayments;
  return totals;
}

async function restoreEarningAvailability(tx, earningId) {
  const earning = await tx.sitter_earning.findUnique({
    where: { earning_id: earningId },
    select: {
      status: true, booking_id: true, payment_id: true, released_at: true, available_at: true,
      sitter_amount: true, earning_adjustment: true, payment: { select: { status: true } },
    },
  });
  if (!earning || earning.status === 'PAID') return;
  const [activeDisputes, pendingRefunds] = await Promise.all([
    tx.booking_dispute.count({ where: { booking_id: earning.booking_id, ...activeDispute } }),
    tx.payment_refund.count({ where: { payment_id: earning.payment_id, status: { in: ['APPROVED', 'PROCESSING'] } } }),
  ]);
  if (activeDisputes || pendingRefunds) return;
  const net = cents(earning.sitter_amount) - cents(earning.earning_adjustment);
  const status = earning.payment.status === 'chargeback' || earning.payment.status === 'refunded' || net <= 0
    ? 'REVERSED'
    : earning.released_at || earning.available_at ? 'AVAILABLE' : 'PENDING';
  await tx.sitter_earning.update({ where: { earning_id: earningId }, data: { status } });
}

function bankAccountInput(body) {
  const accountHolderName = safeText(body.accountHolderName, 120, 'account holder name');
  const bankName = safeText(body.bankName, 120, 'bank name');
  const branchName = safeText(body.branchName, 120, 'branch name');
  if (typeof body.accountNumber !== 'string') throw new BookingError('Enter a valid account number.');
  const accountNumber = body.accountNumber.replace(/[\s-]/g, '');
  if (!/^\d{6,34}$/.test(accountNumber)) throw new BookingError('Account number must contain 6 to 34 digits.');
  return { accountHolderName, bankName, branchName, accountNumber };
}

export async function financeOverview() {
  return prisma.$transaction(tx => financialSnapshot(tx), { maxWait: 5000, timeout: 20000 });
}

export async function getSitterBankAccount(sitterId) {
  const row = await prisma.sitter_bank_account.findUnique({
    where: { sitter_id: sitterId },
    select: { bank_account_id: true, account_holder_name: true, bank_name: true, branch_name: true, account_last4: true, updated_at: true },
  });
  return bankAccountView(row);
}

export async function saveSitterBankAccount(sitterId, body) {
  const values = bankAccountInput(body);
  const accountNumberCiphertext = encryptBankAccountNumber(values.accountNumber);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT sitter_id FROM pet_sitter WHERE sitter_id=${sitterId} FOR UPDATE`;
    const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: sitterId }, select: { user_id: true } });
    if (!sitter) throw new BookingError('Sitter account not found.', 404);
    const account = await tx.sitter_bank_account.upsert({
      where: { sitter_id: sitterId },
      update: {
        account_holder_name: values.accountHolderName,
        bank_name: values.bankName,
        branch_name: values.branchName,
        account_number_ciphertext: accountNumberCiphertext,
        account_last4: values.accountNumber.slice(-4),
      },
      create: {
        sitter_id: sitterId,
        account_holder_name: values.accountHolderName,
        bank_name: values.bankName,
        branch_name: values.branchName,
        account_number_ciphertext: accountNumberCiphertext,
        account_last4: values.accountNumber.slice(-4),
      },
    });
    await audit(tx, sitter.user_id, 'SITTER_BANK_ACCOUNT_SAVED', 'sitter_bank_account', account.bank_account_id, {
      bankName: account.bank_name,
      accountLast4: account.account_last4,
    });
    return bankAccountView(account);
  }, { maxWait: 5000, timeout: 20000 });
}

export async function recordEarning(tx, payment, booking) {
  if (payment.status !== 'completed' || !payment.verified_at || !booking.sitter_id) return;
  const gross = cents(payment.amount), rate = commissionBps(process.env.PLATFORM_COMMISSION_BPS);
  const parts = splitCents(gross, rate);
  const earning = await tx.sitter_earning.upsert({
    where: { payment_id: payment.payment_id },
    update: {},
    create: { payment_id: payment.payment_id, booking_id: booking.booking_id, sitter_id: booking.sitter_id,
      gross_amount: money(gross), commission_bps: rate, commission_amount: money(parts.commission),
      sitter_amount: money(parts.sitter), currency: payment.currency, status: 'PENDING' },
  });
  await audit(tx, null, 'PAYMENT_EARNING_RECORDED', 'sitter_earning', earning.earning_id, { paymentId: String(payment.payment_id), commissionBps: rate });
}

export async function sitterFinance(sitterId) {
  return prisma.$transaction(async tx => {
    const [summary, earnings, payouts, disputes, bankAccount] = await Promise.all([
      financialSnapshot(tx, sitterId),
      tx.sitter_earning.findMany({ where: { sitter_id: sitterId }, include: { booking: { select: { status: true, pet: { select: { pet_name: true } } } }, payment: { select: { gateway_payment_id: true, payment_date: true, status: true } } }, orderBy: { created_at: 'desc' } }),
      tx.sitter_payout.findMany({
        where: { sitter_id: sitterId },
        select: {
          payout_id: true, earning_id: true, sitter_id: true, amount: true, currency: true, status: true,
          bank_reference: true, transfer_date: true, notes: true, review_required: true, review_reason: true,
          bank_account_id: true, account_holder_snapshot: true, bank_name_snapshot: true, branch_name_snapshot: true,
          account_last4_snapshot: true, created_at: true, updated_at: true,
          allocations: { select: { earning_id: true, amount: true, earning: { select: { booking_id: true } } } },
        },
        orderBy: { created_at: 'desc' },
      }),
      tx.booking_dispute.findMany({ where: { sitter_id: sitterId }, orderBy: { created_at: 'desc' } }),
      tx.sitter_bank_account.findUnique({ where: { sitter_id: sitterId }, select: { bank_account_id: true, account_holder_name: true, bank_name: true, branch_name: true, account_last4: true, updated_at: true } }),
    ]);
    const payoutAllocations = new Map();
    for (const payout of payouts) {
      if (!balancePayoutStatuses.includes(payout.status)) continue;
      for (const allocation of payout.allocations || []) {
        payoutAllocations.set(allocation.earning_id, (payoutAllocations.get(allocation.earning_id) || 0) + cents(allocation.amount));
      }
    }
    const earningsWithAvailability = earnings.map(earning => {
      const net = cents(earning.sitter_amount) - cents(earning.earning_adjustment);
      const remaining = earning.status === 'AVAILABLE'
        ? Math.max(0, net - (payoutAllocations.get(earning.earning_id) || 0))
        : 0;
      const availabilityReason = earning.status === 'PENDING' ? 'Awaiting admin release'
        : earning.status === 'ON_HOLD' ? 'Held for dispute or refund review'
          : earning.status === 'REVERSED' ? 'Reversed after refund'
            : earning.status === 'PAID' ? 'Fully paid out'
              : remaining > 0 ? 'Available to withdraw'
                : 'Fully reserved or already transferred';
      return { ...earning, withdrawable_amount: money(remaining), availability_reason: availabilityReason };
    });
    return display({
      summary: { ...summary, totalEarnings: summary.sitterEarnings, pendingPayout: summary.pending + summary.available + summary.reserved },
      earnings: earningsWithAvailability,
      payouts: payouts.map(payoutView),
      disputes,
      bankAccount: bankAccountView(bankAccount),
    });
  }, { maxWait: 5000, timeout: 20000 });
}

export async function adminFinance(filters = {}) {
  return prisma.$transaction(async tx => {
    const page = Number(filters.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new BookingError('Invalid finance page.');
    const pageSize = 50;
    const skip = (page - 1) * pageSize;
    const search = String(filters.search || '').trim().slice(0, 100);
    const searchId = /^\d{1,18}$/.test(search) ? BigInt(search) : null;
    const statusFilter = (value, allowed, label) => {
      if (!value) return null;
      if (!allowed.includes(value)) throw new BookingError(`Invalid ${label} filter.`);
      return value;
    };
    const earningStatus = statusFilter(filters.earningStatus, ['PENDING', 'AVAILABLE', 'ON_HOLD', 'PAID', 'REVERSED'], 'earning status');
    const refundStatus = statusFilter(filters.refundStatus, ['APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED'], 'refund status');
    const disputeStatus = statusFilter(filters.disputeStatus, ['OPEN', 'UNDER_REVIEW', 'REJECTED', 'RESOLVED'], 'dispute status');
    const sitterId = filters.sitterId ? identifier(filters.sitterId) : null;
    const where = { ...(sitterId ? { sitter_id: sitterId } : {}), ...(earningStatus ? { status: earningStatus } : {}), ...(search ? { OR: [
      ...(searchId ? [{ booking_id: searchId }, { payment_id: searchId }, { earning_id: searchId }] : []),
      { payment: { gateway_payment_id: { contains: search, mode: 'insensitive' } } },
      { pet_sitter: { users: { OR: [{ first_name: { contains: search, mode: 'insensitive' } }, { last_name: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } } },
    ] } : {}) };
    const payoutStatus = filters.payoutStatus || null;
    if (payoutStatus && !['REQUESTED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(payoutStatus)) throw new BookingError('Invalid payout status filter.');
    const parseDate = value => {
      if (!value) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BookingError('Invalid payout date filter.');
      const date = new Date(`${value}T00:00:00.000Z`);
      if (date.toISOString().slice(0, 10) !== value) throw new BookingError('Invalid payout date filter.');
      return date;
    };
    const from = parseDate(filters.from), to = parseDate(filters.to);
    if (from && to && from > to) throw new BookingError('Payout date range is invalid.');
    const payoutWhere = { ...(sitterId ? { sitter_id: sitterId } : {}), ...(payoutStatus ? { status: payoutStatus } : {}), ...(search ? { OR: [...(searchId ? [{ payout_id: searchId }, { earning_id: searchId }] : []), { bank_reference: { contains: search, mode: 'insensitive' } }, { pet_sitter: { users: { OR: [{ first_name: { contains: search, mode: 'insensitive' } }, { last_name: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } } }] } : {}), ...(from || to ? { created_at: { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}) } } : {}) };
    const disputeWhere = { ...(sitterId ? { sitter_id: sitterId } : {}), ...(disputeStatus ? { status: disputeStatus } : {}), ...(search ? { OR: [...(searchId ? [{ dispute_id: searchId }, { booking_id: searchId }, { payment_id: searchId }] : []), { reason: { contains: search, mode: 'insensitive' } }] } : {}) };
    const refundWhere = { ...(sitterId ? { payment: { booking: { sitter_id: sitterId } } } : {}), ...(refundStatus ? { status: refundStatus } : {}), ...(search ? { OR: [...(searchId ? [{ refund_id: searchId }, { payment_id: searchId }] : []), { gateway_reference: { contains: search, mode: 'insensitive' } }, { reason: { contains: search, mode: 'insensitive' } }] } : {}) };
    const [earnings, payouts, disputes, refunds, summary, legacyCompletions, earningCount, payoutCount, disputeCount, refundCount] = await Promise.all([
      tx.sitter_earning.findMany({ where, include: { pet_sitter: { select: { users: { select: { first_name: true, last_name: true, email: true } } } }, payment: { select: { gateway_payment_id: true, status: true, verified_at: true, refunds: { where: { status: { in: ['APPROVED', 'PROCESSING'] } }, select: { refund_id: true } } } }, booking: { select: { status: true, completed_at: true, disputes: { where: activeDispute, select: { dispute_id: true } } } } }, orderBy: [{ created_at: 'desc' }, { earning_id: 'desc' }], skip, take: pageSize }),
      tx.sitter_payout.findMany({
        where: payoutWhere,
        select: {
          payout_id: true, earning_id: true, sitter_id: true, amount: true, currency: true, status: true,
          bank_reference: true, transfer_date: true, notes: true, review_required: true, review_reason: true,
          bank_account_id: true, account_holder_snapshot: true, bank_name_snapshot: true, branch_name_snapshot: true,
          account_last4_snapshot: true, created_at: true, updated_at: true,
          pet_sitter: { select: { users: { select: { first_name: true, last_name: true, email: true } } } },
          allocations: { select: { earning_id: true, amount: true, earning: { select: { booking_id: true } } } },
        },
        orderBy: [{ created_at: 'desc' }, { payout_id: 'desc' }], skip, take: pageSize,
      }),
      tx.booking_dispute.findMany({ where: disputeWhere, orderBy: [{ created_at: 'desc' }, { dispute_id: 'desc' }], skip, take: pageSize }),
      tx.payment_refund.findMany({ where: refundWhere, orderBy: [{ created_at: 'desc' }, { refund_id: 'desc' }], skip, take: pageSize }),
      financialSnapshot(tx, sitterId),
      tx.booking.count({ where: { status: 'completed', completed_at: null, ...(sitterId ? { sitter_id: sitterId } : {}) } }),
      tx.sitter_earning.count({ where }),
      tx.sitter_payout.count({ where: payoutWhere }),
      tx.booking_dispute.count({ where: disputeWhere }),
      tx.payment_refund.count({ where: refundWhere }),
    ]);
    for (const earning of earnings) {
      earning.releaseBlockedReason = releaseBlockReason({
        bookingStatus: earning.booking.status,
        completedAt: earning.booking.completed_at,
        paymentStatus: earning.payment.status,
        verifiedAt: earning.payment.verified_at,
        earningStatus: earning.status,
        activeDisputes: earning.booking.disputes.length,
        pendingRefunds: earning.payment.refunds.length,
      });
    }
    return display({
      summary: {
        ...summary,
        legacyCompletions,
        ownerPayments: summary.verifiedPayments,
        platformCommissions: summary.platformCommissions,
        sitterEarnings: summary.sitterEarnings,
        held: summary.pending,
        fundsEligibleForRelease: summary.eligibleForRelease,
        released: summary.released,
        completedPayouts: summary.paidOut,
      },
      earnings,
      payouts: payouts.map(row => ({ ...payoutView(row), sitter: row.pet_sitter.users })),
      disputes,
      refunds,
      pagination: { page, pageSize, counts: { earnings: earningCount, payouts: payoutCount, disputes: disputeCount, refunds: refundCount } },
    });
  }, { maxWait: 5000, timeout: 20000 });
}

export async function adminPayouts(status = null) {
  if (status && !['REQUESTED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(status)) {
    throw new BookingError('Invalid payout status filter.');
  }
  const rows = await prisma.sitter_payout.findMany({
    where: status ? { status } : {},
    select: {
      payout_id: true, earning_id: true, sitter_id: true, amount: true, currency: true, status: true,
      bank_reference: true, transfer_date: true, notes: true, review_required: true, review_reason: true,
      bank_account_id: true, account_holder_snapshot: true, bank_name_snapshot: true, branch_name_snapshot: true,
      account_last4_snapshot: true, created_at: true, updated_at: true,
      pet_sitter: { select: { users: { select: { first_name: true, last_name: true, email: true } } } },
      allocations: { select: { earning_id: true, amount: true, earning: { select: { booking_id: true } } } },
    },
    orderBy: { created_at: 'desc' },
    take: 500,
  });
  return display({ payouts: rows.map(row => ({ ...payoutView(row), sitter: row.pet_sitter.users })) });
}

export async function releaseEarning(adminId, earningId) {
  const id = identifier(earningId);
  return prisma.$transaction(async tx => {
    const existing = await tx.sitter_earning.findUnique({ where: { earning_id: id }, select: { booking_id: true } });
    if (!existing) throw new BookingError('Earning not found.', 404);
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${existing.booking_id} FOR UPDATE`;
    const earning = await tx.sitter_earning.findUnique({
      where: { earning_id: id },
      include: {
        booking: { include: { disputes: { where: activeDispute, select: { dispute_id: true } } } },
        payment: { include: { refunds: { where: { status: { in: ['APPROVED', 'PROCESSING'] } }, select: { refund_id: true } } } },
        pet_sitter: { select: { user_id: true } },
      },
    });
    const blockedReason = releaseBlockReason({
      bookingStatus: earning.booking.status,
      completedAt: earning.booking.completed_at,
      paymentStatus: earning.payment.status,
      verifiedAt: earning.payment.verified_at,
      earningStatus: earning.status,
      activeDisputes: earning.booking.disputes.length,
      pendingRefunds: earning.payment.refunds.length,
    });
    if (blockedReason) throw new BookingError(blockedReason, 409);

    const releasedAt = new Date();
    const changed = await tx.sitter_earning.updateMany({
      where: { earning_id: id, status: 'PENDING' },
      data: { status: 'AVAILABLE', available_at: releasedAt, released_at: releasedAt, released_by: adminId },
    });
    if (!changed.count) throw new BookingError('Earnings have already been released.', 409);
    await audit(tx, adminId, 'SITTER_EARNINGS_RELEASED', 'sitter_earning', id, {
      bookingId: String(earning.booking_id),
      amount: money(cents(earning.sitter_amount) - cents(earning.earning_adjustment)),
    });
    await tx.notification.create({
      data: {
        user_id: earning.pet_sitter.user_id,
        type: 'payout',
        message: `Earnings for booking #${earning.booking_id} are now available.`,
        link: '/sitter/earnings',
      },
    });
    return display({ earningId: id, status: 'AVAILABLE', releasedAt });
  }, { maxWait: 5000, timeout: 20000 });
}

export async function openDispute(ownerId, body) {
  const bookingId = identifier(body.bookingId), paymentId = identifier(body.paymentId);
  const reason = requireText(body.reason, 50, 'complaint reason');
  if (!['NO_SHOW', 'REFUSED_SERVICE', 'PARTIAL_SERVICE', 'NOT_AS_AGREED', 'OTHER'].includes(reason)) throw new BookingError('Invalid complaint reason.');
  const description = requireText(body.description, 4000, 'description');
  const evidence = body.evidence ?? [];
  if (!Array.isArray(evidence) || evidence.length > 10 || evidence.some(item => typeof item !== 'string' || item.length > 500)) throw new BookingError('Invalid evidence references.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findFirst({ where: { booking_id: bookingId, owner_id: ownerId }, include: { pet_sitter: true, pet_owner: true } });
    if (!booking?.sitter_id || !['in_progress', 'completed'].includes(booking.status)) throw new BookingError('Booking is not eligible for a dispute.', 409);
    if (!disputeWindowOpen(booking.completed_at, new Date(), disputeDays(process.env.DISPUTE_PERIOD_DAYS))) throw new BookingError('The dispute period has ended.', 409);
    const payment = await tx.payment.findFirst({ where: { payment_id: paymentId, booking_id: bookingId, status: 'completed', verified_at: { not: null } } });
    if (!payment) throw new BookingError('Verified payment not found.', 404);
    if (await tx.booking_dispute.findFirst({ where: { booking_id: bookingId, ...activeDispute } })) throw new BookingError('An active dispute already exists.', 409);
    const dispute = await tx.booking_dispute.create({ data: { booking_id: bookingId, payment_id: paymentId, owner_id: ownerId, sitter_id: booking.sitter_id, reason, description, evidence } });
    await audit(tx, booking.pet_owner?.user_id ?? null, 'DISPUTE_OPENED', 'booking_dispute', dispute.dispute_id, { bookingId: String(bookingId) });
    await tx.sitter_earning.updateMany({ where: { booking_id: bookingId, status: { in: ['PENDING', 'AVAILABLE'] } }, data: { status: 'ON_HOLD' } });
    const earning = await tx.sitter_earning.findUnique({ where: { payment_id: paymentId }, select: { earning_id: true } });
    if (earning) await flagPayoutsForEarnings(tx, booking.pet_owner?.user_id ?? null, [earning.earning_id], 'An active dispute affects an allocated earning.');
    await tx.notification.create({ data: { user_id: booking.pet_sitter.user_id, type: 'dispute', message: `A complaint was opened for booking #${bookingId}.`, link: '/sitter/earnings' } });
    const admins = await tx.admin.findMany({ select: { user_id: true } });
    if (admins.length) await tx.notification.createMany({ data: admins.map(row => ({ user_id: row.user_id, type: 'dispute', message: `A complaint needs review for booking #${bookingId}.`, link: '/admin/finance' })) });
    return display(dispute);
  });
}

export async function respondDispute(sitterId, id, response) {
  const text = requireText(response, 4000, 'response');
  return prisma.$transaction(async tx => {
    const disputeId = identifier(id);
    const result = await tx.booking_dispute.updateMany({ where: { dispute_id: disputeId, sitter_id: sitterId, ...activeDispute, sitter_response: null }, data: { sitter_response: text, status: 'UNDER_REVIEW' } });
    if (!result.count) throw new BookingError('Dispute not found or already answered.', 409);
    const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: sitterId }, select: { user_id: true } });
    await audit(tx, sitter.user_id, 'DISPUTE_RESPONSE', 'booking_dispute', disputeId);
    return { ok: true };
  });
}

export async function decideDispute(adminId, id, body) {
  const disputeId = identifier(id), decision = body.decision;
  if (!['REJECT', 'REFUND'].includes(decision)) throw new BookingError('Invalid decision.');
  const notes = requireText(body.notes, 4000, 'resolution notes');
  return prisma.$transaction(async tx => {
    const dispute = await tx.booking_dispute.findUnique({ where: { dispute_id: disputeId } });
    if (!dispute) throw new BookingError('Dispute not found.', 404);
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${dispute.booking_id} FOR UPDATE`;
    if (!['OPEN', 'UNDER_REVIEW'].includes(dispute.status)) throw new BookingError('Dispute already resolved.', 409);
    let refund = null;
    if (decision === 'REFUND') refund = await approveRefundInTx(tx, adminId, dispute.payment_id, body.amount, notes, disputeId);
    await tx.booking_dispute.update({ where: { dispute_id: disputeId }, data: { status: decision === 'REJECT' ? 'REJECTED' : 'UNDER_REVIEW', admin_decision: decision, resolution_notes: notes, refund_amount: refund?.amount ?? null, resolved_at: decision === 'REJECT' ? new Date() : null } });
    await audit(tx, adminId, 'DISPUTE_DECISION', 'booking_dispute', disputeId, { decision });
    if (decision === 'REJECT') {
      const earning = await tx.sitter_earning.findUnique({ where: { payment_id: dispute.payment_id }, select: { earning_id: true } });
      if (earning) await restoreEarningAvailability(tx, earning.earning_id);
    }
    const owner = await tx.pet_owner.findUnique({ where: { owner_id: dispute.owner_id }, select: { user_id: true } });
    const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: dispute.sitter_id }, select: { user_id: true } });
    await tx.notification.createMany({ data: [owner.user_id, sitter.user_id].map(userId => ({ user_id: userId, type: 'dispute', message: `Booking #${dispute.booking_id} complaint decision: ${decision === 'REJECT' ? 'rejected' : 'refund approved'}.`, link: userId === owner.user_id ? `/owner/bookings/${dispute.booking_id}` : '/sitter/earnings' })) });
    return display({ decision, refund });
  });
}

async function approveRefundInTx(tx, adminId, paymentId, rawAmount, reason, disputeId = null) {
  const requested = amount(rawAmount);
  const payment = await tx.payment.findUnique({ where: { payment_id: paymentId } });
  if (!payment || payment.status !== 'completed' || !payment.verified_at || !payment.gateway_payment_id) throw new BookingError('Verified PayHere payment required.', 409);
  const prior = await tx.payment_refund.findMany({ where: { payment_id: paymentId, status: { in: ['APPROVED', 'PROCESSING', 'COMPLETED'] } } });
  if (prior.some(row => row.status !== 'COMPLETED')) throw new BookingError('A refund is already pending for this payment.', 409);
  if (!refundWithinBalance(requested, cents(payment.amount), prior.reduce((n, row) => n + cents(row.amount), 0))) throw new BookingError('Refund exceeds the unrefunded payment amount.', 409);
  const refund = await tx.payment_refund.create({ data: { payment_id: paymentId, dispute_id: disputeId, amount: money(requested), currency: payment.currency, reason, requested_by: adminId } });
  await audit(tx, adminId, 'REFUND_APPROVED', 'payment_refund', refund.refund_id, { amount: money(requested) });
  await tx.sitter_earning.updateMany({ where: { payment_id: paymentId, status: { in: ['PENDING', 'AVAILABLE'] } }, data: { status: 'ON_HOLD' } });
  const earning = await tx.sitter_earning.findUnique({ where: { payment_id: paymentId }, select: { earning_id: true } });
  if (earning) await flagPayoutsForEarnings(tx, adminId, [earning.earning_id], 'A refund is pending for an allocated earning.');
  return refund;
}

export async function flagPayoutsForEarnings(tx, actorId, earningIds, reason) {
  const payouts = await tx.sitter_payout.findMany({
    where: { status: { in: ['REQUESTED', 'PROCESSING'] }, allocations: { some: { earning_id: { in: earningIds } } } },
    select: { payout_id: true, sitter_id: true, status: true },
  });
  for (const payout of payouts) {
    if (payout.status === 'REQUESTED') {
      await tx.sitter_payout.update({
        where: { payout_id: payout.payout_id },
        data: { status: 'CANCELLED', notes: reason.slice(0, 1000), confirmed_by: actorId },
      });
    } else {
      await tx.sitter_payout.update({
        where: { payout_id: payout.payout_id },
        data: { review_required: true, review_reason: reason.slice(0, 1000) },
      });
    }
    await audit(tx, actorId, payout.status === 'REQUESTED' ? 'PAYOUT_CANCELLED_FOR_REVIEW' : 'PAYOUT_FLAGGED_FOR_REVIEW', 'sitter_payout', payout.payout_id, { reason });
    if (payout.status === 'REQUESTED') {
      const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: payout.sitter_id }, select: { user_id: true } });
      await tx.notification.create({
        data: { user_id: sitter.user_id, type: 'payout', message: `A payout request was cancelled because an allocated earning needs review.`, link: '/sitter/earnings' },
      });
    }
  }
}

export async function approveRefund(adminId, body) {
  const paymentId = identifier(body.paymentId), reason = requireText(body.reason, 1000, 'refund reason');
  return prisma.$transaction(async tx => {
    const payment = await tx.payment.findUnique({ where: { payment_id: paymentId } });
    if (!payment?.booking_id) throw new BookingError('Payment not found.', 404);
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${payment.booking_id} FOR UPDATE`;
    return display(await approveRefundInTx(tx, adminId, paymentId, body.amount, reason));
  });
}

export async function finishRefund(adminId, id, body) {
  if (body.status !== 'COMPLETED') throw new BookingError('Choose a valid refund status.');
  const refundId = identifier(id), reference = requireText(body.gatewayReference, 150, 'PayHere refund reference');
  return prisma.$transaction(async tx => {
    const current = await tx.payment_refund.findUnique({ where: { refund_id: refundId }, include: { payment: true } });
    if (!current?.payment.booking_id) throw new BookingError('Refund not found.', 404);
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${current.payment.booking_id} FOR UPDATE`;
    const refund = await tx.payment_refund.findUnique({ where: { refund_id: refundId } });
    if (!['APPROVED', 'PROCESSING'].includes(refund.status)) throw new BookingError('Refund is already finalized.', 409);
    const updated = await tx.payment_refund.update({ where: { refund_id: refundId }, data: { status: 'COMPLETED', gateway_reference: reference, confirmed_by: adminId, completed_at: new Date() } });
    await audit(tx, adminId, 'REFUND_CONFIRMED', 'payment_refund', refundId, { reference });
    const earning = await tx.sitter_earning.findUnique({ where: { payment_id: refund.payment_id } });
    let remaining = false;
    if (earning) {
      const totalRefunded = await tx.payment_refund.aggregate({ where: { payment_id: refund.payment_id, status: 'COMPLETED' }, _sum: { amount: true } });
      const refunded = cents(totalRefunded._sum.amount ?? 0), adjustment = adjustmentCents(refunded, cents(earning.gross_amount), cents(earning.sitter_amount));
      remaining = adjustment < cents(earning.sitter_amount);
      await tx.sitter_earning.update({ where: { earning_id: earning.earning_id }, data: { refunded_amount: money(refunded), earning_adjustment: money(adjustment), status: earning.status === 'PAID' ? 'PAID' : adjustment >= cents(earning.sitter_amount) ? 'REVERSED' : 'ON_HOLD' } });
    }
    if (cents((await tx.payment_refund.aggregate({ where: { payment_id: refund.payment_id, status: 'COMPLETED' }, _sum: { amount: true } }))._sum.amount ?? 0) === cents(current.payment.amount)) await tx.payment.update({ where: { payment_id: refund.payment_id }, data: { status: 'refunded' } });
    if (refund.dispute_id) await tx.booking_dispute.update({ where: { dispute_id: refund.dispute_id }, data: { status: 'RESOLVED', resolved_at: new Date() } });
    const booking = await tx.booking.findUnique({ where: { booking_id: current.payment.booking_id }, select: { pet_owner: { select: { user_id: true } } } });
    await tx.notification.create({ data: { user_id: booking.pet_owner.user_id, type: 'refund', message: `PayHere refund ${reference} for booking #${current.payment.booking_id} was recorded.`, link: '/owner/payments' } });
    if (earning && earning.status !== 'PAID' && remaining) await restoreEarningAvailability(tx, earning.earning_id);
    return display(updated);
  });
}

export async function processRefund(adminId, id) {
  const refundId = identifier(id);
  return prisma.$transaction(async tx => {
    const current = await tx.payment_refund.findUnique({ where: { refund_id: refundId } });
    if (!current) throw new BookingError('Refund not found.', 404);
    const result = await tx.payment_refund.updateMany({ where: { refund_id: refundId, status: 'APPROVED' }, data: { status: 'PROCESSING' } });
    if (!result.count) throw new BookingError('Refund is already processing or finalized.', 409);
    await audit(tx, adminId, 'REFUND_PROCESSING', 'payment_refund', refundId);
    return { ok: true };
  });
}

export async function failRefund(adminId, id, notes) {
  const refundId = identifier(id), reason = requireText(notes, 1000, 'failure notes');
  return prisma.$transaction(async tx => {
    const row = await tx.payment_refund.findUnique({ where: { refund_id: refundId }, include: { payment: true } });
    if (!row?.payment.booking_id) throw new BookingError('Refund not found.', 404);
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${row.payment.booking_id} FOR UPDATE`;
    const updated = await tx.payment_refund.updateMany({ where: { refund_id: refundId, status: { in: ['APPROVED', 'PROCESSING'] } }, data: { status: 'FAILED', reason: `${row.reason} | Failed: ${reason}`.slice(0, 1000), confirmed_by: adminId } });
    if (!updated.count) throw new BookingError('Refund is already finalized.', 409);
    await audit(tx, adminId, 'REFUND_FAILED', 'payment_refund', refundId, { notes: reason });
    const earning = await tx.sitter_earning.findUnique({ where: { payment_id: row.payment_id }, select: { earning_id: true } });
    if (earning) await restoreEarningAvailability(tx, earning.earning_id);
    return { ok: true };
  });
}

export async function requestPayout(sitterId, sitterUserId, body) {
  const requestedCents = amount(body.amount);
  const bankAccountId = identifier(body.bankAccountId);
  const idempotencyKey = body.idempotencyKey;
  if (typeof idempotencyKey !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    throw new BookingError('A valid payout request key is required.');
  }
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id IN (SELECT booking_id FROM sitter_earning WHERE sitter_id=${sitterId}) ORDER BY booking_id FOR UPDATE`;
    await tx.$queryRaw`SELECT sitter_id FROM pet_sitter WHERE sitter_id=${sitterId} FOR UPDATE`;
    const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: sitterId }, select: { user_id: true } });
    if (!sitter || sitter.user_id !== sitterUserId) throw new BookingError('Sitter account not found.', 404);
    const prior = await tx.sitter_payout.findUnique({ where: { idempotency_key: idempotencyKey }, include: { allocations: { select: { earning_id: true, amount: true, earning: { select: { booking_id: true } } } } } });
    if (prior) {
      if (prior.sitter_id !== sitterId || cents(prior.amount) !== requestedCents || prior.bank_account_id !== bankAccountId) {
        throw new BookingError('This payout request key was already used with different details.', 409);
      }
      return payoutView(prior);
    }
    const account = await tx.sitter_bank_account.findFirst({
      where: { bank_account_id: bankAccountId, sitter_id: sitterId },
    });
    if (!account) throw new BookingError('Save a valid bank account before requesting a payout.', 409);

    const earnings = await tx.sitter_earning.findMany({
      where: {
        sitter_id: sitterId,
        status: 'AVAILABLE',
        booking: { status: 'completed', completed_at: { not: null }, disputes: { none: activeDispute } },
        payment: {
          status: 'completed',
          verified_at: { not: null },
          refunds: { none: { status: { in: ['APPROVED', 'PROCESSING'] } } },
        },
      },
      include: { payment: { select: { currency: true } } },
      orderBy: [{ created_at: 'asc' }, { earning_id: 'asc' }],
    });
    if (!earnings.length) throw new BookingError('There are no released earnings available for withdrawal.', 409);
    if (earnings.some(earning => earning.payment.currency !== earnings[0].payment.currency)) {
      throw new BookingError('Earnings in different currencies cannot be combined into one payout.', 409);
    }
    const allocations = await tx.sitter_payout_allocation.findMany({
      where: { earning_id: { in: earnings.map(row => row.earning_id) }, payout: { status: { in: balancePayoutStatuses } } },
      select: { earning_id: true, amount: true },
    });
    const spent = new Map();
    for (const allocation of allocations) spent.set(allocation.earning_id, (spent.get(allocation.earning_id) || 0) + cents(allocation.amount));
    const availableByEarning = earnings.map(earning => ({
      earning,
      available: Math.max(0, cents(earning.sitter_amount) - cents(earning.earning_adjustment) - (spent.get(earning.earning_id) || 0)),
    })).filter(item => item.available > 0);
    const availableCents = totalCents(availableByEarning.map(item => item.available));
    if (requestedCents > availableCents) throw new BookingError('Requested amount exceeds your available withdrawal balance.', 409);

    let remaining = requestedCents;
    const payoutAllocations = [];
    for (const item of availableByEarning) {
      if (!remaining) break;
      const allocationCents = Math.min(item.available, remaining);
      payoutAllocations.push({ earning_id: item.earning.earning_id, amount: money(allocationCents) });
      remaining -= allocationCents;
    }
    const primaryEarning = availableByEarning.find(item => item.earning.earning_id === payoutAllocations[0].earning_id).earning;
    const payout = await tx.sitter_payout.create({
      data: {
        earning_id: primaryEarning.earning_id,
        sitter_id: sitterId,
        idempotency_key: idempotencyKey,
        amount: money(requestedCents),
        currency: primaryEarning.payment.currency,
        status: 'REQUESTED',
        bank_account_id: account.bank_account_id,
        account_holder_snapshot: account.account_holder_name,
        bank_name_snapshot: account.bank_name,
        branch_name_snapshot: account.branch_name,
        account_number_ciphertext: account.account_number_ciphertext,
        account_last4_snapshot: account.account_last4,
        created_by: sitterUserId,
      },
    });
    await tx.sitter_payout_allocation.createMany({
      data: payoutAllocations.map(allocation => ({ ...allocation, payout_id: payout.payout_id })),
    });
    await audit(tx, sitterUserId, 'PAYOUT_REQUESTED', 'sitter_payout', payout.payout_id, {
      amount: money(requestedCents),
      bankAccountId: String(account.bank_account_id),
      accountLast4: account.account_last4,
      allocations: payoutAllocations.map(item => ({ earningId: String(item.earning_id), amount: item.amount })),
    });
    const admins = await tx.admin.findMany({ select: { user_id: true } });
    if (admins.length) await tx.notification.createMany({
      data: admins.map(row => ({
        user_id: row.user_id,
        type: 'payout',
        message: `A sitter requested a ${money(requestedCents)} LKR payout.`,
        link: '/admin/finance',
      })),
    });
    const created = await tx.sitter_payout.findUnique({
      where: { payout_id: payout.payout_id },
      include: { allocations: { select: { earning_id: true, amount: true, earning: { select: { booking_id: true } } } } },
    });
    return payoutView(created);
  }, { maxWait: 10000, timeout: 30000, isolationLevel: 'Serializable' });
}

export async function recordCharges(adminId, earningId, body) {
  const id = identifier(earningId);
  const parseCharge = value => {
    try { const charge = cents(value); if (!Number.isSafeInteger(charge) || charge > 9999999999) throw Error(); return money(charge); } catch { throw new BookingError('Enter a nonnegative charge with at most two decimals.'); }
  };
  const gatewayFee = parseCharge(body.gatewayFee), otherCharges = parseCharge(body.otherCharges ?? '0.00');
  return prisma.$transaction(async tx => {
    const earning = await tx.sitter_earning.findUnique({ where: { earning_id: id } });
    if (!earning) throw new BookingError('Earning not found.', 404);
    const updated = await tx.sitter_earning.update({ where: { earning_id: id }, data: { gateway_fee: gatewayFee, other_charges: otherCharges } });
    await audit(tx, adminId, 'GATEWAY_CHARGES_RECORDED', 'sitter_earning', id, { gatewayFee, otherCharges });
    return display(updated);
  });
}

export async function updatePayout(adminId, id, body) {
  const payoutId = identifier(id), status = body.status;
  if (!['PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(status)) throw new BookingError('Invalid payout status.');
  const reference = status === 'COMPLETED' ? requireText(body.bankReference, 150, 'bank transfer reference') : null;
  const transferDate = status === 'COMPLETED' ? new Date(body.transferDate) : null;
  if (status === 'COMPLETED' && (!/^\d{4}-\d{2}-\d{2}$/.test(body.transferDate) || !Number.isFinite(+transferDate) || transferDate.toISOString().slice(0, 10) !== body.transferDate || transferDate > new Date())) throw new BookingError('Enter the actual bank transfer date.');
  const notes = status === 'REJECTED' ? requireText(body.notes, 1000, 'rejection reason') :
    typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || null : null;
  return prisma.$transaction(async tx => {
    const current = await tx.sitter_payout.findUnique({
      where: { payout_id: payoutId },
      include: { allocations: { select: { earning_id: true, earning: { select: { booking_id: true } } } } },
    });
    if (!current) throw new BookingError('Payout not found.', 404);
    if (!current.allocations.length) throw new BookingError('Payout has no allocation records and cannot be processed.', 409);
    const bookingIds = [...new Set(current.allocations.map(item => String(item.earning.booking_id)))].map(BigInt).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    for (const bookingId of bookingIds) await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${bookingId} FOR UPDATE`;
    const row = await tx.sitter_payout.findUnique({
      where: { payout_id: payoutId },
      include: {
        allocations: {
          include: {
            earning: {
              include: {
                booking: { include: { disputes: { where: activeDispute } } },
                payment: { include: { refunds: { where: { status: { in: ['APPROVED', 'PROCESSING'] } } } } },
              },
            },
          },
        },
      },
    });
    const allowed = row.status === 'REQUESTED'
      ? ['PROCESSING', 'CANCELLED', 'REJECTED']
      : row.status === 'PROCESSING'
        ? ['COMPLETED', 'FAILED', 'CANCELLED']
        : [];
    if (!allowed.includes(status)) throw new BookingError('Payout status transition is not allowed.', 409);
    if (row.review_required && ['PROCESSING', 'COMPLETED'].includes(status)) {
      throw new BookingError(row.review_reason || 'Payout requires admin review before processing.', 409);
    }
    if (['PROCESSING', 'COMPLETED'].includes(status)) {
      const allocated = totalCents(row.allocations.map(item => cents(item.amount)));
      if (allocated !== cents(row.amount)) throw new BookingError('Payout allocations do not match its total.', 409);
      for (const allocation of row.allocations) {
        const earning = allocation.earning;
        if (payoutBlockReason({
            bookingStatus: earning.booking.status,
            completedAt: earning.booking.completed_at,
            paymentStatus: earning.payment.status,
            verifiedAt: earning.payment.verified_at,
            earningStatus: earning.status,
            activeDisputes: earning.booking.disputes.length,
            pendingRefunds: earning.payment.refunds.length,
          })) throw new BookingError('Payout is blocked because an allocated earning is unavailable.', 409);
        const otherAllocations = await tx.sitter_payout_allocation.aggregate({
          where: {
            earning_id: earning.earning_id,
            payout_id: { not: payoutId },
            payout: { status: { in: balancePayoutStatuses } },
          },
          _sum: { amount: true },
        });
        const balance = cents(earning.sitter_amount) - cents(earning.earning_adjustment) - cents(otherAllocations._sum.amount || 0);
        if (cents(allocation.amount) > balance) throw new BookingError('Payout is blocked because the available balance changed.', 409);
      }
    }
    const updated = await tx.sitter_payout.update({
      where: { payout_id: payoutId },
      data: {
        status,
        ...(reference ? { bank_reference: reference, transfer_date: transferDate, confirmed_by: adminId } : {}),
        notes,
        ...(status === 'REJECTED' || status === 'CANCELLED' || status === 'FAILED' ? { confirmed_by: adminId } : {}),
      },
    });
    await audit(tx, adminId, 'PAYOUT_STATUS_CHANGED', 'sitter_payout', payoutId, { status, reference, notes });
    if (status === 'COMPLETED') {
      for (const allocation of row.allocations) {
        const completed = await tx.sitter_payout_allocation.aggregate({
          where: { earning_id: allocation.earning_id, payout: { status: 'COMPLETED' } },
          _sum: { amount: true },
        });
        const net = cents(allocation.earning.sitter_amount) - cents(allocation.earning.earning_adjustment);
        if (cents(completed._sum.amount || 0) >= net) {
          await tx.sitter_earning.updateMany({ where: { earning_id: allocation.earning_id, status: 'AVAILABLE' }, data: { status: 'PAID' } });
        }
      }
      const sitter = await tx.pet_sitter.findUnique({ where: { sitter_id: row.sitter_id }, select: { user_id: true } });
      await tx.notification.create({ data: { user_id: sitter.user_id, type: 'payout', message: `Bank payout ${reference} was recorded for ${money(cents(row.amount))} LKR.`, link: '/sitter/earnings' } });
    }
    return payoutView({ ...updated, allocations: row.allocations });
  }, { maxWait: 10000, timeout: 30000 });
}

export async function revealPayoutBankDetails(adminId, id) {
  const payoutId = identifier(id);
  return prisma.$transaction(async tx => {
    const payout = await tx.sitter_payout.findUnique({
      where: { payout_id: payoutId },
      select: {
        payout_id: true, sitter_id: true, status: true, amount: true, bank_reference: true,
        account_holder_snapshot: true, bank_name_snapshot: true, branch_name_snapshot: true,
        account_number_ciphertext: true, account_last4_snapshot: true,
      },
    });
    if (!payout) throw new BookingError('Payout not found.', 404);
    if (!['REQUESTED', 'PROCESSING'].includes(payout.status)) throw new BookingError('Bank details can only be revealed for an active payout request.', 409);
    if (!payout.account_number_ciphertext) throw new BookingError('Bank details are unavailable for this historical payout.', 409);
    const accountNumber = decryptBankAccountNumber(payout.account_number_ciphertext);
    await audit(tx, adminId, 'PAYOUT_BANK_DETAILS_REVEALED', 'sitter_payout', payoutId, {
      sitterId: String(payout.sitter_id),
      accountLast4: payout.account_last4_snapshot,
      status: payout.status,
    });
    return {
      payoutId: String(payout.payout_id),
      amount: String(payout.amount),
      status: payout.status,
      bankReference: payout.bank_reference,
      accountHolderName: payout.account_holder_snapshot,
      bankName: payout.bank_name_snapshot,
      branchName: payout.branch_name_snapshot,
      accountNumber,
      accountLast4: payout.account_last4_snapshot,
    };
  }, { maxWait: 5000, timeout: 20000 });
}

export async function clearPayoutReview(adminId, id, body) {
  const payoutId = identifier(id);
  const notes = requireText(body.notes, 1000, 'review notes');
  return prisma.$transaction(async tx => {
    const current = await tx.sitter_payout.findUnique({
      where: { payout_id: payoutId },
      include: { allocations: { select: { earning: { select: { booking_id: true } } } } },
    });
    if (!current) throw new BookingError('Payout not found.', 404);
    const bookingIds = [...new Set(current.allocations.map(item => String(item.earning.booking_id)))].map(BigInt).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    for (const bookingId of bookingIds) await tx.$queryRaw`SELECT booking_id FROM booking WHERE booking_id=${bookingId} FOR UPDATE`;
    const payout = await tx.sitter_payout.findUnique({
      where: { payout_id: payoutId },
      include: {
        allocations: {
          include: {
            earning: {
              include: {
                booking: { include: { disputes: { where: activeDispute } } },
                payment: { include: { refunds: { where: { status: { in: ['APPROVED', 'PROCESSING'] } } } } },
              },
            },
          },
        },
      },
    });
    if (payout.status !== 'PROCESSING' || !payout.review_required) throw new BookingError('This payout does not need review.', 409);
    for (const allocation of payout.allocations) {
      const earning = allocation.earning;
      if (payoutBlockReason({
          bookingStatus: earning.booking.status,
          completedAt: earning.booking.completed_at,
          paymentStatus: earning.payment.status,
          verifiedAt: earning.payment.verified_at,
          earningStatus: earning.status,
          activeDisputes: earning.booking.disputes.length,
          pendingRefunds: earning.payment.refunds.length,
        })) throw new BookingError('The allocated earning is still ineligible. Resolve the refund or dispute first.', 409);
      const otherAllocations = await tx.sitter_payout_allocation.aggregate({
        where: {
          earning_id: earning.earning_id,
          payout_id: { not: payoutId },
          payout: { status: { in: balancePayoutStatuses } },
        },
        _sum: { amount: true },
      });
      if (cents(allocation.amount) > cents(earning.sitter_amount) - cents(earning.earning_adjustment) - cents(otherAllocations._sum.amount || 0)) {
        throw new BookingError('The allocated earning no longer has sufficient balance.', 409);
      }
    }
    const updated = await tx.sitter_payout.update({
      where: { payout_id: payoutId },
      data: { review_required: false, review_reason: null, notes: [payout.notes, `Review cleared: ${notes}`].filter(Boolean).join(' | ').slice(0, 1000) },
    });
    await audit(tx, adminId, 'PAYOUT_REVIEW_CLEARED', 'sitter_payout', payoutId, { notes });
    return payoutView({ ...updated, allocations: payout.allocations });
  }, { maxWait: 10000, timeout: 30000 });
}
