import { NextResponse } from "next/server";
import { getCurrentSitter } from "../../../../modules/sitter/sitter.service";
import { listSitterBookings } from "../../../../modules/bookings/booking.service";
import { prisma } from "../../../../lib/prisma";

export async function GET() {
  const sitter = await getCurrentSitter();
  if (!sitter) return NextResponse.json({ message: "Sitter access is required." }, { status: 401 });
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const upcomingWhere = { status: { in: ["confirmed", "in_progress"] }, start_date: { gte: new Date(todayUtc) } };
  const [bookingGroups, monthEarnings, upcoming, pending, upcomingBookings, unreadMessages, unreadNotifications, reviews, activeServices] = await Promise.all([
    prisma.booking.groupBy({ by: ["status"], where: { sitter_id: sitter.sitter_id }, _count: { _all: true }, _sum: { total_amount: true } }),
    prisma.booking.aggregate({ where: { sitter_id: sitter.sitter_id, status: "completed", end_date: { gte: monthStart } }, _sum: { total_amount: true } }),
    prisma.booking.count({ where: { sitter_id: sitter.sitter_id, ...upcomingWhere } }),
    listSitterBookings(sitter.sitter_id, { status: "pending" }, { take: 2 }),
    listSitterBookings(sitter.sitter_id, upcomingWhere, { take: 5 }),
    prisma.message.count({ where: { receiver_id: sitter.user_id, is_read: false } }),
    prisma.notification.count({ where: { user_id: sitter.user_id, is_read: false } }),
    prisma.review_entry.aggregate({ where: { sitter_id: sitter.sitter_id, direction: "OWNER_TO_SITTER", status: "PUBLISHED" }, _avg: { overall_rating: true }, _count: { _all: true } }),
    prisma.pet_sitter_service.count({ where: { sitter_id: sitter.sitter_id, is_active: true } }),
  ]);
  const countFor = (status) => bookingGroups.find((group) => group.status === status)?._count._all || 0;
  const completed = bookingGroups.find((group) => group.status === "completed");
  const totalBookings = bookingGroups.reduce((sum, group) => sum + group._count._all, 0);
  const cancelled = countFor("cancelled") + countFor("rejected");
  return NextResponse.json({
    sitter: { name: `${sitter.users.first_name} ${sitter.users.last_name}`.trim(), profileImage: sitter.profile_image || null, verified: sitter.is_verified },
    stats: { totalBookings, pending: countFor("pending"), upcoming, completed: countFor("completed"), cancelled, totalEarnings: Number(completed?._sum.total_amount || 0), monthEarnings: Number(monthEarnings._sum.total_amount || 0), averageRating: reviews._avg.overall_rating == null ? null : Number(reviews._avg.overall_rating), reviewCount: reviews._count._all, activeServices, unreadMessages, unreadNotifications },
    pending, upcomingBookings,
  });
}
