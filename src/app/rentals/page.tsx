import { redirect } from "next/navigation";

// The sales page for tote rental businesses lands here next; until then,
// /rentals goes straight to signup.
export default function RentalsPage() {
  redirect("/rentals/join");
}
