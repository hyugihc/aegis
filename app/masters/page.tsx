import { redirect } from "next/navigation";

export default function MastersRoute() {
  redirect("/settings?tab=masters");
}
