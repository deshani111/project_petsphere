import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../modules/admin/admin.service";
import { getAdminEarningsData } from "../../../../modules/admin/earnings.service";
import { financeOverview } from "../../../../modules/finance/finance.service";

export async function GET(request) {
  const admin = await getCurrentAdmin();

  if (!admin) {
    return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const period = url.searchParams.get("period") || "this_month";
    const page = url.searchParams.has("page") ? Number(url.searchParams.get("page")) : undefined;
    const options = {
      ...(page === undefined ? {} : { page }),
      status: url.searchParams.get("status") || undefined,
      service: url.searchParams.get("service") || undefined,
    };
    // Existing consumers retain the full response; list views explicitly opt out.
    if (url.searchParams.get("includeFinancialSummary") === "false") {
      return NextResponse.json(await getAdminEarningsData(period, options));
    }
    const [earnings, financialSummary] = await Promise.all([
      getAdminEarningsData(period, options),
      financeOverview(),
    ]);
    return NextResponse.json({ ...earnings, financialSummary });
  } catch (error) {
    console.error("Admin earnings data could not be loaded:", error);
    return NextResponse.json(
      { message: "Earnings data could not be loaded." },
      { status: 500 }
    );
  }
}
