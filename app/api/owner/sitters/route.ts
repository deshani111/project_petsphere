import { NextResponse } from "next/server";
import { getCurrentOwnerId } from "../../../../lib/session";
import { prisma } from "../../../../lib/prisma";
import type { ApprovedPublicMapLocation } from "../../../../lib/sitters/public-map-location";

export const dynamic = "force-dynamic";

export async function GET() {
  const ownerId = await getCurrentOwnerId();

  if (!ownerId) {
    return NextResponse.json(
      { message: "Please log in as a pet owner." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const [records, reviewGroups] = await Promise.all([
    prisma.pet_sitter.findMany({
      where: { users: { account_status: "active" } },
      select: {
        sitter_id: true,
        bio: true,
        experience_years: true,
        service_area: true,
        is_available: true,
        is_verified: true,
        profile_image: true,
        users: { select: { first_name: true, last_name: true, account_status: true } },
        pet_sitter_service: {
          where: { is_active: true },
          select: {
            price: true,
            pricing_unit: true,
            service_type: { select: { name: true } },
          },
          orderBy: { service_type_id: "asc" },
        },
      },
      orderBy: [{ is_verified: "desc" }, { sitter_id: "asc" }],
    }),
    prisma.review_entry.groupBy({ by: ["sitter_id"], where: { direction: "OWNER_TO_SITTER", status: "PUBLISHED" }, _avg: { overall_rating: true }, _count: { _all: true } }),
  ]);
  const reviewsBySitter = new Map<
    string,
    { _avg: { overall_rating: number | null }; _count: { _all: number } }
  >(reviewGroups.map((group) => [String(group.sitter_id), {
    _avg: { overall_rating: group._avg.overall_rating == null ? null : Number(group._avg.overall_rating) },
    _count: { _all: group._count._all },
  }]));

  const sitters = records.map((sitter) => {
    const reviews = reviewsBySitter.get(String(sitter.sitter_id));
    return {
      id: sitter.sitter_id.toString(),
      name: sitter.users.account_status === "deleted" ? "Deleted User" : `${sitter.users.first_name} ${sitter.users.last_name}`.trim(),
      serviceArea: sitter.service_area,
      // No public location record exists yet. In particular, profile addresses and
      // service areas are never treated as an approved map location automatically.
      publicMapLocation: null as ApprovedPublicMapLocation | null,
      profileImage: sitter.profile_image,
      isVerified: sitter.is_verified,
      isAvailable: sitter.is_available,
      rating: reviews?._count._all ? Number(reviews._avg.overall_rating) : null,
      reviewCount: reviews?._count._all || 0,
      bio: sitter.bio,
      location: sitter.service_area,
      experienceYears: sitter.experience_years,
      services: sitter.pet_sitter_service.map((service) => ({
        name: service.service_type.name,
        price: Number(service.price),
        unit: service.pricing_unit,
      })),
    };
  });

  return NextResponse.json(
    { sitters },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
