import { NextResponse } from "next/server";
import { resolveCurrentAdmin } from "../../../../modules/admin/admin.service";
import { getAdminProfileData } from "../../../../modules/admin/profile.service";

export async function GET() {
  const resolved = await resolveCurrentAdmin();

  if (resolved.status !== 200) {
    return NextResponse.json(
      { message: resolved.status === 401 ? "Authentication required." : "Admin access is required." },
      { status: resolved.status }
    );
  }

  try {
    const profile = await getAdminProfileData(resolved.account);
    return NextResponse.json(profile);
  } catch (error) {
    console.error("Admin profile data could not be loaded:", error);
    return NextResponse.json({ message: "Unable to load profile information." }, { status: 500 });
  }
}
