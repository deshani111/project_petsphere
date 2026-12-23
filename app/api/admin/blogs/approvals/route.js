import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../modules/admin/admin.service";
import { listPendingAdminBlogPosts } from "../../../../../modules/admin/blog.service";

export async function GET() {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  }

  try {
    const blogs = await listPendingAdminBlogPosts();
    return NextResponse.json({ blogs, total: blogs.length });
  } catch (error) {
    console.error("Article approval queue could not be loaded:", error);
    return NextResponse.json({ message: "Articles could not be loaded." }, { status: 500 });
  }
}
