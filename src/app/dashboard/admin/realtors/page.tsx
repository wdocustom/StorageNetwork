import { redirect } from "next/navigation";

// Realtors are in People now. Kept for older links.
export default function RealtorsPage() {
  redirect("/dashboard/admin/people?who=realtor");
}
