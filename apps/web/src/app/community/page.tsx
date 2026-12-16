import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";
import { IssueBoard } from "@/components/issue-board";
import { getCommunityBoard, getIssues } from "@/lib/data";
import { Info } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  if (!hasAccess()) return null;
  const [{ sample }, board] = await Promise.all([getIssues(), getCommunityBoard()]);

  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="COMMUNITY · 도란도란"
        title="도란도란 이슈 분석"
        desc="입주민 커뮤니티 글을 AI가 모아 핵심 이슈와 분위기를 정리했어요."
        sample={sample}
      />

      <p className="-mt-3 flex items-start gap-1.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        이 페이지는 수집된 데이터를 기반으로 하며, 수집 데이터는 최대 일주일마다 갱신됩니다.
      </p>

      <IssueBoard board={board} />
    </div>
  );
}
