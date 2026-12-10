import Link from "next/link";
import { BackButton } from "@/components/ui/back-button";
import CommunityBoard from "@/components/social/community-board";
import { MISSION_PATH } from "@/lib/constants/legal";
import { notFound } from "next/navigation";
import { communityPhaseDReady } from "@/lib/social/community-release";

export default function CommunityBoardPage() {
  if (!communityPhaseDReady()) notFound();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallbackHref="/dashboard" />
        <Link
          href={MISSION_PATH}
          className="inline-flex min-h-11 items-center text-xs font-medium text-brand hover:underline"
        >
          Community Values &amp; Mission
        </Link>
      </div>

      <header>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-themed-text">
          Global Explorers Board
        </h1>
        <p className="mt-1 text-sm text-themed-muted">
          Share trail stories, tips, and encouragement across hunts—kindness first.
        </p>
      </header>

      <CommunityBoard scopeType="global" title="Cross-Hunt Discussion" />
    </main>
  );
}
