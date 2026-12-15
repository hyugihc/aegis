"use client";

import { SharedPortfolioView } from "@/components/aegis/share-page";
import { useParams } from "next/navigation";

export default function SharedPortfolioRoute() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";
  return <SharedPortfolioView token={token} />;
}
