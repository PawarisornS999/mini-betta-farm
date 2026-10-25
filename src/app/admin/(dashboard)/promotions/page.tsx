import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin/auth";
import { listPromotions } from "@/lib/orders/promotions";
import PromotionsAdminClient from "@/components/admin/PromotionsAdminClient";

export default async function PromotionsPage() {
  const session = await getAdminSession();
  if (!session?.isOwner) redirect("/admin/forbidden");
  return <PromotionsAdminClient initialPromotions={await listPromotions()} canManage />;
}
