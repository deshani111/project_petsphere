import { prisma } from '../../../../lib/prisma';
import { endpoint, json, owner } from '../../../../modules/bookings/booking-http';

const statuses = {
  All: null,
  Paid: ['paid', 'completed'],
  Pending: ['pending'],
  Processing: ['processing'],
  Refunded: ['refunded'],
  Failed: ['failed'],
  Cancelled: ['cancelled'],
  Chargeback: ['chargeback'],
};
const pageSize = 6;

export const GET = endpoint(async (request) => {
  const ownerId = await owner();
  const query = new URL(request.url).searchParams;
  const page = query.has('page') ? Number(query.get('page')) : 1;
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return json({ message: 'Invalid payment page.' }, 400);
  const status = query.get('status') || 'All';
  if (!Object.hasOwn(statuses, status)) return json({ message: 'Invalid payment status filter.' }, 400);
  const search = (query.get('search') || '').trim().slice(0, 100);
  const searchId = /^\d{1,18}$/.test(search) ? BigInt(search) : null;
  const where = {
    booking: { owner_id: ownerId },
    ...(statuses[status] ? { status: { in: statuses[status] } } : {}),
    ...(search ? { OR: [
      ...(searchId ? [{ payment_id: searchId }, { booking_id: searchId }] : []),
      { transaction_ref: { contains: search, mode: 'insensitive' } },
      { invoice_number: { contains: search, mode: 'insensitive' } },
      { gateway_order_id: { contains: search, mode: 'insensitive' } },
      { booking: { service_type: { name: { contains: search, mode: 'insensitive' } } } },
      { booking: { booking_services: { some: { service_name: { contains: search, mode: 'insensitive' } } } } },
    ] } : {}),
  };
  const [rows, total, allStatuses] = await Promise.all([
    prisma.payment.findMany({
      where,
      select: {
        payment_id: true, booking_id: true, gateway_order_id: true, payment_method: true,
        transaction_ref: true, invoice_number: true, payment_date: true, amount: true, status: true,
        booking: { select: { booking_id: true, service_type: { select: { name: true } }, booking_services: { select: { service_name: true } } } },
      },
      orderBy: [{ payment_date: 'desc' }, { payment_id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({ by: ['status'], where: { booking: { owner_id: ownerId } }, _sum: { amount: true }, _count: { _all: true } }),
  ]);
  const sum = (values) => allStatuses
    .filter((group) => values.includes(group.status))
    .reduce((totalAmount, group) => totalAmount + Number(group._sum.amount || 0), 0);
  const count = (value) => allStatuses.find((group) => group.status === value)?._count._all || 0;
  const totalCount = allStatuses.reduce((total, group) => total + group._count._all, 0);
  const paid = count('paid') + count('completed');
  const pending = count('pending') + count('processing');
  const refunded = count('refunded');
  const chargebacks = count('chargeback');
  return json({
    payments: rows.map((payment) => ({
      id: String(payment.payment_id),
      bookingId: String(payment.booking.booking_id),
      order: payment.gateway_order_id,
      description: (payment.booking.booking_services.map((service) => service.service_name).join(', ') || payment.booking.service_type?.name || 'Pet care') + ' · Booking #' + payment.booking.booking_id,
      method: payment.payment_method ?? 'PayHere Sandbox',
      reference: payment.transaction_ref ?? 'Awaiting gateway',
      date: payment.payment_date.toISOString(),
      amount: payment.amount.toString(),
      status: payment.status,
      invoice: ['paid', 'completed'].includes(payment.status) ? payment.invoice_number : null,
    })),
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    summary: {
      paidAmount: sum(['paid', 'completed']),
      pendingAmount: sum(['pending', 'processing']),
      refundedAmount: sum(['refunded']),
      chargebackAmount: sum(['chargeback']),
    },
    statusCounts: { total: totalCount, paid, pending, refunded, chargebacks },
  });
});
