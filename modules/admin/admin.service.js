import { prisma } from "../../lib/prisma";
import { authorizeAdmin } from "../../lib/authorization";
import { VERIFICATION_DOCUMENT_TYPES } from "../sitter/verification-documents";

const pendingSitterDocumentFilters = VERIFICATION_DOCUMENT_TYPES.map((documentType) => ({
  verification_documents: { some: { document_type: documentType } },
}));

function toAdminAccount(session) {
  return {
    id: session.sub,
    loginAt: session.loginAt,
    firstName: session.firstName,
    lastName: session.lastName,
    fullName: session.fullName,
    email: session.email,
    role: session.role,
    isVerified: session.isVerified,
    hasAdminProfile: session.hasAdminProfile,
  };
}

export async function resolveCurrentAdmin() {
  const authorization = await authorizeAdmin();
  return {
    status: authorization.status,
    account: authorization.session ? toAdminAccount(authorization.session) : null,
  };
}

export async function getCurrentAdmin() {
  const resolved = await resolveCurrentAdmin();
  return resolved.account;
}

export async function getAdminDashboardData() {
  const [totalPetOwners, totalPetSitters, pendingSitterVerifications, activeBookings, recentUsers, payments, services, recentBookings, pendingSitters] =
    await Promise.all([
      prisma.users.count({ where: { role: "pet_owner" } }),
      prisma.users.count({ where: { role: "pet_sitter" } }),
      prisma.pet_sitter.count({
        where: {
          is_verified: false,
          AND: pendingSitterDocumentFilters,
        },
      }),
      prisma.booking.count({ where: { status: { in: ["pending", "confirmed", "in_progress"] } } }),
      prisma.users.findMany({
        orderBy: { created_at: "desc" },
        take: 5,
        select: {
          user_id: true,
          first_name: true,
          last_name: true,
          email: true,
          role: true,
          created_at: true,
        },
      }),
      prisma.$queryRaw`
        SELECT to_char(bucket, 'YYYY-MM-DD') AS date,
               SUM(amount)::double precision AS amount,
               COUNT(*)::integer AS count
        FROM (
          SELECT CASE
                   WHEN payment_date >= CURRENT_DATE - INTERVAL '365 days'
                     THEN date_trunc('day', payment_date)
                   ELSE date_trunc('month', payment_date)
                 END AS bucket,
                 amount
          FROM payment
          WHERE status = 'completed'
        ) AS payment_buckets
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
      prisma.service_type.findMany({
        select: {
          name: true,
          _count: { select: { booking: true } },
        },
      }),
      prisma.booking.findMany({
        orderBy: { booking_date: "desc" },
        take: 5,
        select: {
          booking_id: true,
          status: true,
          start_date: true,
          booking_date: true,
          pet: { select: { pet_name: true, photo: true } },
          pet_owner: {
            select: {
              users: { select: { first_name: true, last_name: true } },
            },
          },
          service_type: { select: { name: true } },
        },
      }),
      prisma.pet_sitter.findMany({
        where: {
          is_verified: false,
          AND: pendingSitterDocumentFilters,
        },
        orderBy: { users: { created_at: "desc" } },
        take: 5,
        select: {
          sitter_id: true,
          users: {
            select: {
              first_name: true,
              last_name: true,
              created_at: true,
            },
          },
          verification_documents: {
            orderBy: { submitted_at: "desc" },
            take: 1,
            select: { submitted_at: true },
          },
        },
      }),
    ]);

  return {
    totalPetOwners,
    totalPetSitters,
    pendingSitterVerifications,
    activeBookings,
    recentUsers: recentUsers.map((user) => ({
      id: user.user_id.toString(),
      fullName: `${user.first_name} ${user.last_name}`.trim(),
      email: user.email,
      role: user.role,
      createdAt: user.created_at.toISOString(),
    })),
    revenue: payments.map((payment) => ({
      amount: Number(payment.amount),
      count: Number(payment.count),
      date: payment.date,
    })),
    bookingsByService: services.map((service) => ({
      name: service.name,
      bookings: service._count.booking,
    })),
    recentBookings: recentBookings.map((booking) => ({
      id: booking.booking_id.toString(),
      status: booking.status,
      petName: booking.pet.pet_name,
      petPhoto: booking.pet.photo,
      ownerName: `${booking.pet_owner.users.first_name} ${booking.pet_owner.users.last_name}`.trim(),
      serviceName: booking.service_type?.name || "Pet care",
      date: (booking.start_date || booking.booking_date).toISOString(),
    })),
    pendingSitters: pendingSitters.map((sitter) => ({
      id: sitter.sitter_id.toString(),
      name: `${sitter.users.first_name} ${sitter.users.last_name}`.trim(),
      submittedAt: (sitter.verification_documents[0]?.submitted_at || sitter.users.created_at).toISOString(),
      dateLabel: sitter.verification_documents.length ? "Submitted" : "Applied",
    })),
  };
}
