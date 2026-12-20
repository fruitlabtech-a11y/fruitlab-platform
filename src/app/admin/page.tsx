import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth/session";

export default async function AdminPage() {
  await requireOwner();
  redirect("/admin/customers");
}
