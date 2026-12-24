import { redirect } from "next/navigation";
import { BlogEditor } from "@/components/blog/blog-editor";
import { getAdminSession } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

export const metadata = { title: "Blog editor", robots: { index: false, follow: false } };

export default async function Page() {
  if (!(await getAdminSession())) redirect("/admin/login");
  return <BlogEditor />;
}
