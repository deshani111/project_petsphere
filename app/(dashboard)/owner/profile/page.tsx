import { redirect } from "next/navigation";
import { prisma } from "../../../../lib/prisma";
import { getCurrentSession } from "../../../../lib/session";
import { ProfileOverview } from "./profile-overview";

export default async function OwnerProfilePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "pet_owner") redirect("/");

  const userId = BigInt(session.sub);
  const owner = await prisma.pet_owner.findUnique({
    where: { user_id: userId },
    select: {
      address: true,
      city: true,
      emergency_contact: true,
      bio: true,
      booking_updates_enabled: true,
      caregiver_messages_enabled: true,
      identity_verification: {
        select: {
          status: true,
          rejection_reason: true,
          documents: { select: { document_type: true } },
        },
      },
      users: {
        select: {
          first_name: true,
          last_name: true,
          email: true,
          phone_number: true,
          created_at: true,
          emailVerified: true,
        },
      },
      pet: {
        orderBy: { created_date: "desc" },
        select: {
          pet_id: true,
          pet_name: true,
          species: true,
          breed: true,
          age: true,
          photo: true,
        },
      },
    },
  });

  return <ProfileOverview owner={owner} />;
}
