import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";
import { DataCollectionInfo } from "@/components/DataCollectionInfo";
import { IssueBoard } from "@/components/issue-board";
import { getCommunityBoard, getIssues, getLastCollectedAt } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  if (!hasAccess()) return null;
  const [{ sample }, board, collectedAt] = await Promise.all([
    getIssues(),
    getCommunityBoard(),
    getLastCollectedAt("community"),
  ]);

  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="COMMUNITY · 도란도란"
        title="도란도란 이슈 분석"
        desc="입주민 커뮤니티 글을 AI가 모아 핵심 이슈와 분위기를 정리했어요."
        sample={sample}
      />

      <div className="-mt-3">
        <DataCollectionInfo source="빌리진아이 도란도란 게시판" collectedAt={collectedAt} />
      </div>

      <IssueBoard board={board} />
    </div>
  );
}
