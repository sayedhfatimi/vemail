import { ThreadView } from "@/components/messages/thread-view";
import type { Id } from "@/convex/_generated/dataModel";

export default async function ThreadPage({
  params,
}: {
  params: Promise<{ messageId: string }>;
}) {
  const { messageId } = await params;
  return <ThreadView messageId={messageId as Id<"messages">} />;
}
