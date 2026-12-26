import { redirect } from "next/navigation";

export default async function RealtorPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/dashboard/admin/people/${encodeURIComponent((await params).id)}`);
}
