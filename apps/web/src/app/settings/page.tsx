import { PageTitle, SectionCard } from "@/components/ui";
import { getProfile } from "@/lib/data";

const rows = [
  { label: "새 공지 알림", desc: "새로운 공지사항이 등록되면 알려드려요." },
  { label: "커뮤니티 이슈 브리핑", desc: "주요 이슈를 매일 아침 요약해 드려요." },
  { label: "부동산 시세 알림", desc: "월간 실거래가 변동 정보를 받아보세요." },
];

export default async function SettingsPage() {
  const { email, profile } = await getProfile();
  const loc = profile?.dong && profile?.ho ? `${profile.dong}동 ${profile.ho}호` : "미등록";
  const status = profile?.role === "admin" ? "관리자" : profile?.verified ? "입주민 인증 완료" : "인증 대기";
  return (
    <div className="space-y-6">
      <PageTitle eyebrow="SETTINGS" title="설정" desc="프로필과 알림을 관리하세요. (알림 설정은 UI 미리보기)" />
      <SectionCard title="내 정보">
        <dl className="grid gap-4 text-sm sm:grid-cols-4">
          {[["이메일", email ?? "-"], ["단지", "광명자이더샵포레나"], ["동·호수", loc], ["인증 상태", status]]          .map(([k, v]) => (            <div key={k}>
              <dt className="text-xs text-slate-400">{k}</dt>
              <dd className="mt-1 font-medium text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
      <SectionCard title="알림 설정">
        <ul className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <li key={r.label} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
              <div>
                <div className="text-sm font-medium text-slate-900">{r.label}</div>
                <div className="text-xs text-slate-500">{r.desc}</div>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input type="checkbox" defaultChecked={i !== 2} className="peer sr-only" />
                <span className="h-6 w-11 rounded-full bg-slate-200 transition-colors peer-checked:bg-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500" />
                <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </label>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
