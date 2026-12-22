import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCostEstimationsData } from "@/lib/data";
import { EstimationsClient } from "@/components/estimations/estimations-client";

export const metadata: Metadata = {
  title: "Planned Costs",
};

export default async function EstimationsPage() {
  const data = await getCostEstimationsData();
  if (!data) redirect("/login");

  return (
    <EstimationsClient
      accounts={data.accounts}
      estimations={data.estimations}
      usdToBdtRate={data.profile.usd_to_bdt_rate}
      totalCurrentBalance={data.totalCurrentBalance}
      totalPlannedCosts={data.totalPlannedCosts}
      projectedBalance={data.projectedBalance}
    />
  );
}
