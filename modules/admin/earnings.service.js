import { prisma } from "../../lib/prisma";

const PERIOD_CONFIG = {
  all_time: {
    label: "All Time",
    compareLabel: "All Time",
    days: null,
  },
  last_30_days: {
    label: "Last 30 Days",
    compareLabel: "Past 30 Days",
    days: 30,
  },
  this_month: {
    label: "This Month",
    compareLabel: "Past Month",
    days: null,
  },
  this_year: {
    label: "This Year",
    compareLabel: "Past Year",
    days: null,
  },
};

function clampPeriod(period) {
  return PERIOD_CONFIG[period] ? period : "last_30_days";
}

function toStringId(value) {
  return typeof value === "bigint" ? value.toString() : String(value);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function subtractDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() - days);
  return next;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function getCurrentPeriodRange(period, now = new Date()) {
  const today = startOfDay(now);

  if (period === "all_time") {
    return {
      start: new Date(0),
      end: addDays(today, 1),
    };
  }

  if (period === "this_year") {
    return {
      start: new Date(today.getFullYear(), 0, 1),
      end: addDays(today, 1),
    };
  }

  if (period === "this_month") {
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: addDays(today, 1),
    };
  }

  return {
    start: subtractDays(addDays(today, 1), 30),
    end: addDays(today, 1),
  };
}

function getComparisonRange(start, end) {
  const duration = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
  return {
    start: subtractDays(start, duration),
    end: start,
  };
}

function formatCurrency(value) {
  return `Rs. ${Number(value || 0).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatShortDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

function formatPerson(user) {
  if (!user) {
    return "Unknown User";
  }

  return `${user.first_name || ""} ${user.last_name || ""}`.trim() || user.full_name || "Unknown User";
}

function getInitials(name) {
  return String(name || "")
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function getPlatformFee(payment) { return Number(payment.earnings?.commission_amount || 0); }

function mapPaymentStatus(status) {
  if (status === "completed") {
    return { key: "paid", label: "Paid" };
  }

  if (status === "pending") {
    return { key: "pending", label: "Pending" };
  }

  if (status === "failed") {
    return { key: "failed", label: "Failed" };
  }

  if (status === "refunded") {
    return { key: "refunded", label: "Refunded" };
  }
  if (status === "chargeback") return { key: "chargeback", label: "Chargeback" };

  return {
    key: String(status || "unknown").toLowerCase(),
    label: String(status || "Unknown").replace(/_/g, " "),
  };
}

function mapTransaction(payment) {
  const booking = payment.booking;
  const owner = booking?.pet_owner?.users;
  const sitter = booking?.pet_sitter?.users;
  const ownerName = formatPerson(owner);
  const sitterName = formatPerson(sitter);
  const amount = Number(payment.amount || 0);
  const platformFee = getPlatformFee(payment);
  const netAmount = Number(payment.earnings?.sitter_amount || 0) - Number(payment.earnings?.earning_adjustment || 0);
  const status = mapPaymentStatus(payment.status);

  return {
    id: toStringId(payment.payment_id),
    transactionId: `#TXN-${String(payment.payment_id).padStart(6, "0")}`,
    displayDate: formatShortDate(payment.payment_date),
    createdAt: payment.payment_date.toISOString(),
    ownerName,
    sitterName,
    userInitials: getInitials(ownerName || sitterName),
    serviceType: booking?.service_type?.name || "Service",
    bookingId: booking?.booking_id == null ? "" : toStringId(booking.booking_id),
    amount,
    amountLabel: formatCurrency(amount),
    platformFee,
    platformFeeLabel: `-Rs. ${platformFee.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`,
    netAmount,
    netAmountLabel: `Rs. ${netAmount.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`,
    status: status.key,
    statusLabel: status.label,
    bookingStatus: booking?.status || "",
    paymentMethod: payment.payment_method || "",
    invoiceNumber: payment.invoice_number || "",
    transactionRef: payment.transaction_ref || "",
  };
}

function trendPercent(current, previous) {
  if (!previous) {
    return null;
  }

  return ((current - previous) / previous) * 100;
}

async function loadPaymentsForRange(start, end, options = {}) {
  const page = options.page;
  const pageSize = 12;
  const statusMap = { paid: "completed", pending: "pending", failed: "failed", refunded: "refunded", chargeback: "chargeback" };
  const status = options.status && options.status !== "all" ? statusMap[options.status] : null;
  if (options.status && options.status !== "all" && !status) throw new Error("Invalid transaction status filter.");
  const service = typeof options.service === "string" && options.service !== "all"
    ? options.service.trim().slice(0, 100)
    : "";
  const where = {
    payment_date: { gte: start, lt: end },
    ...(status ? { status } : {}),
    ...(service ? { booking: { service_type: { name: service } } } : {}),
  };
  return prisma.payment.findMany({
    where,
    orderBy: {
      payment_date: "desc",
    },
    ...(Number.isInteger(page) ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
    select: {
      payment_id: true, payment_date: true, amount: true, status: true,
      payment_method: true, invoice_number: true, transaction_ref: true,
      earnings: { select: { commission_amount: true, sitter_amount: true, earning_adjustment: true, payout: { where: { status: "COMPLETED" }, select: { amount: true, status: true } } } },
      booking: {
        select: {
          booking_id: true, status: true,
          service_type: {
            select: {
              name: true,
            },
          },
          pet_owner: {
            select: {
              users: {
                select: {
                  first_name: true,
                  last_name: true,
                  full_name: true,
                },
              },
            },
          },
          pet_sitter: {
            select: {
              users: {
                select: {
                  first_name: true,
                  last_name: true,
                  full_name: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

async function loadPaymentTotals(start, end) {
  const paymentWhere = { payment_date: { gte: start, lt: end } };
  const [groups, fees, payouts] = await Promise.all([
    prisma.payment.groupBy({ by: ["status"], where: paymentWhere, _sum: { amount: true }, _count: { _all: true } }),
    prisma.sitter_earning.aggregate({ where: { payment: paymentWhere }, _sum: { commission_amount: true } }),
    prisma.sitter_payout.aggregate({ where: { status: "COMPLETED", earning: { payment: { ...paymentWhere, status: "completed" } } }, _sum: { amount: true } }),
  ]);
  const count = (status) => groups.find((group) => group.status === status)?._count._all || 0;
  return {
    totalVolume: groups.reduce((sum, group) => sum + Number(group._sum.amount || 0), 0),
    platformFees: Number(fees._sum.commission_amount || 0),
    successfulPayouts: Number(payouts._sum.amount || 0),
    successfulCount: count("completed"), pendingCount: count("pending"), refundedCount: count("refunded"),
  };
}

export async function getAdminEarningsData(period = "last_30_days", options = {}) {
  const selectedPeriod = clampPeriod(period);
  const { start, end } = getCurrentPeriodRange(selectedPeriod);
  const previousRange = selectedPeriod === "all_time" ? null : getComparisonRange(start, end);
  const page = options.page == null ? null : Number(options.page);
  if (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > 100000)) {
    throw new Error("Invalid transaction page.");
  }

  const paginationFilters = { status: options.status, service: options.service };
  const transactionsWhere = {
    payment_date: { gte: start, lt: end },
    ...(paginationFilters.status && paginationFilters.status !== "all"
      ? { status: { paid: "completed", pending: "pending", failed: "failed", refunded: "refunded", chargeback: "chargeback" }[paginationFilters.status] }
      : {}),
    ...(paginationFilters.service && paginationFilters.service !== "all"
      ? { booking: { service_type: { name: String(paginationFilters.service).trim().slice(0, 100) } } }
      : {}),
  };
  const [periodPayments, currentTotals, previousTotals, totalTransactions, serviceOptions] = await Promise.all([
    loadPaymentsForRange(start, end, { ...paginationFilters, page }),
    loadPaymentTotals(start, end),
    previousRange ? loadPaymentTotals(previousRange.start, previousRange.end) : Promise.resolve({ totalVolume: 0, platformFees: 0, successfulPayouts: 0 }),
    Number.isInteger(page) ? prisma.payment.count({ where: transactionsWhere }) : Promise.resolve(null),
    Number.isInteger(page)
      ? prisma.service_type.findMany({
          where: { booking: { some: { payment: { some: { payment_date: { gte: start, lt: end } } } } } },
          select: { name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve(null),
  ]);

  const volumeTrend = previousRange ? trendPercent(currentTotals.totalVolume, previousTotals.totalVolume) : null;
  const feeTrend = previousRange ? trendPercent(currentTotals.platformFees, previousTotals.platformFees) : null;
  const payoutTrend = previousRange ? trendPercent(currentTotals.successfulPayouts, previousTotals.successfulPayouts) : null;

  return {
    period: selectedPeriod,
    periodLabel: PERIOD_CONFIG[selectedPeriod].label,
    compareLabel: PERIOD_CONFIG[selectedPeriod].compareLabel,
    summary: {
      totalVolume: currentTotals.totalVolume,
      platformFees: currentTotals.platformFees,
      successfulPayouts: currentTotals.successfulPayouts,
      volumeTrend,
      feeTrend,
      payoutTrend,
      statusLabel: currentTotals.successfulCount > 0 ? "Stable" : "No Activity",
      statusTone: currentTotals.pendingCount > currentTotals.successfulCount ? "watch" : "good",
    },
    transactions: periodPayments.map(mapTransaction),
    totalTransactions: Number.isInteger(page) ? totalTransactions : periodPayments.length,
    ...(Number.isInteger(page) ? {
      page,
      pageSize: 12,
      totalPages: Math.ceil(totalTransactions / 12),
      serviceOptions: serviceOptions.map((serviceType) => serviceType.name),
    } : {}),
  };
}
