import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";
import { LivingInfoView } from "@/components/LivingInfoView";
import { LIVING_INFO } from "@/data/living-info";

export const dynamic = "force-dynamic";

export default function LifePage() {
  if (!hasAccess()) return null;
  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="LIFE · 생활정보"
        title="생활정보"
        desc="광명자이더샵포레나 입주민을 위한 생활 안내"
      />
      <LivingInfoView info={LIVING_INFO} />
    </div>
  );
}
