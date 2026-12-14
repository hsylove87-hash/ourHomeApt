import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";
import { BusAll } from "@/components/BusAll";

export const dynamic = "force-dynamic";

export default function BusPage() {
  if (!hasAccess()) return null;
  return (
    <div>
      <PageTitle eyebrow="BUS · 버스" title="주변 정류장 버스" desc="단지 경계 100m 이내 정류장의 실시간 도착정보" />
      <BusAll />
    </div>
  );
}