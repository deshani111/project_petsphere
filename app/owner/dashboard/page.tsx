import {
  DashboardOverview,
  type DashboardBooking,
} from "../../../components/owner-dashboard/dashboard-overview";
import { getCurrentSession } from "../../../lib/session";
import { prisma } from "../../../lib/prisma";
import { redirect } from "next/navigation";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components

export default async function OwnerDashboardPage() {
  const session = await getCurrentSession();

  if (!session) redirect("/login");
  if (session.role !== "pet_owner") redirect("/");

  const userId = BigInt(session.sub);

  const previewSelect = {
    booking_id: true,
    status: true,
    start_date: true,
    end_date: true,
    total_amount: true,
    pet: { select: { pet_name: true } },
    pet_sitter: { select: { users: { select: { first_name: true, last_name: true } } } },
    service_type: { select: { name: true } },
  } as const;
  const now = new Date();
  const sriLankaNow = new Date(now.getTime() + 330 * 60 * 1000);
  const sriLankaTodayStart = new Date(Date.UTC(
    sriLankaNow.getUTCFullYear(),
    sriLankaNow.getUTCMonth(),
    sriLankaNow.getUTCDate(),
  ) - 330 * 60 * 1000);
  const [totalBookings, activeBookings, allBookings, completedBookings, upcomingBookings, inProgressBookings, unreadMessages] = await Promise.all([
    prisma.booking.count({ where: { owner_id: userId } }),
    prisma.booking.count({ where: { owner_id: userId, status: { in: ["pending", "confirmed", "upcoming"] } } }),
    prisma.booking.findMany({ where: { owner_id: userId }, orderBy: { booking_date: "desc" }, take: 3, select: previewSelect }),
    prisma.booking.findMany({ where: { owner_id: userId, status: "completed" }, orderBy: { booking_date: "desc" }, take: 3, select: previewSelect }),
    prisma.booking.findMany({ where: { owner_id: userId, start_date: { gte: sriLankaTodayStart }, status: { notIn: ["completed", "cancelled", "canceled", "declined", "rejected"] } }, orderBy: [{ start_date: "asc" }, { booking_id: "asc" }], take: 1, select: previewSelect }),
    prisma.booking.findMany({ where: { owner_id: userId, status: { not: "completed" }, OR: [{ start_date: null }, { start_date: { lt: now } }] }, orderBy: { booking_date: "desc" }, take: 3, select: previewSelect }),
    prisma.message.count({
      where: {
        receiver_id: userId,
        is_read: false,
      },
    }),
  ]);

  const userName = `${session.firstName || "Pet"} ${session.lastName || "Owner"}`.trim();

  const previews = {
    All: allBookings,
    Completed: completedBookings,
    Upcoming: upcomingBookings,
    "In Progress": inProgressBookings,
  };
  const toDashboardBooking = (booking: (typeof allBookings)[number]): DashboardBooking => ({
    id: booking.booking_id.toString(),

    sitter: booking.pet_sitter
      ? `${booking.pet_sitter.users.first_name} ${booking.pet_sitter.users.last_name}`.trim()
      : "Awaiting sitter",

    sitterImage: null,

    pet: booking.pet.pet_name,

    service: booking.service_type?.name || "Pet care",

    date: booking.start_date?.toISOString() ?? null,

    endDate: booking.end_date?.toISOString() ?? null,

    status: booking.status,

    amount: booking.total_amount
      ? `Rs. ${booking.total_amount.toString()}`
      : "Pending",
  });
  const dashboardBookings = [...new Map(Object.values(previews).flat().map((booking) => {
    const view = toDashboardBooking(booking);
    return [view.id, view];
  })).values()];
  const dashboardPreviews = Object.fromEntries(
    Object.entries(previews).map(([key, rows]) => [key, rows.map(toDashboardBooking)]),
  ) as Partial<Record<"All" | "Upcoming" | "Completed", DashboardBooking[]>>;
  return (
    <DashboardOverview
      userName={userName}
      activeBookings={activeBookings}
      totalBookings={totalBookings}
      unreadMessages={unreadMessages}
      bookings={dashboardBookings}
      bookingPreviews={dashboardPreviews}
    />
  );
}
