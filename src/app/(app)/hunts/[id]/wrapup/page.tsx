import { BackButton } from "@/components/ui/back-button";
import HuntWrapupView from "@/components/play/hunt-wrapup-view";
import { notFound } from "next/navigation";
import { communityPhaseDReady } from "@/lib/social/community-release";

export default async function HuntWrapupPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!communityPhaseDReady()) notFound();
  const { id } = await params;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-4">
      <BackButton fallbackHref="/dashboard" />
      <header>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-themed-text">
          Campfire Hunt Wrap-Up
        </h1>
        <p className="mt-1 text-sm text-themed-muted">
          Revisit your hunt memories, team lessons, quotes, and photo privacy settings anytime.
        </p>
      </header>
      <HuntWrapupView huntId={id} />
    </main>
  );
}
