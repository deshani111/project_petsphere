import { NextResponse } from "next/server";
import { getCurrentAdmin } from "../../../../../../modules/admin/admin.service";
import {
  decidePendingAdminBlogPost,
  parseAdminBlogId,
} from "../../../../../../modules/admin/blog.service";

export async function PATCH(request, { params }) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ message: "Admin access is required." }, { status: 403 });
  }

  const { blogId } = await params;
  const parsedBlogId = parseAdminBlogId(blogId);
  if (!parsedBlogId) {
    return NextResponse.json({ message: "A valid blog ID is required." }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Choose approve or reject." }, { status: 400 });
  }
  if (body?.decision !== "approve" && body?.decision !== "reject") {
    return NextResponse.json({ message: "Choose approve or reject." }, { status: 400 });
  }

  try {
    const result = await decidePendingAdminBlogPost(parsedBlogId, body.decision);
    if (result.outcome === "not_found") {
      return NextResponse.json({ message: "Article not found." }, { status: 404 });
    }
    if (result.outcome === "conflict") {
      return NextResponse.json({ message: "This article is no longer awaiting approval. Refresh the queue." }, { status: 409 });
    }
    return NextResponse.json({ blog: result.blog });
  } catch (error) {
    console.error("Article approval decision could not be saved:", error);
    return NextResponse.json({ message: "Article decision could not be saved." }, { status: 500 });
  }
}
