import { Users } from "lucide-react";
import { formatMessage, useLocale } from "@/lib/i18n";
import type { PresenceParticipant } from "@/types/rovon";

export function CollaborationBanners({
  otherEditorsOnEpisode,
}: {
  otherEditorsOnEpisode: PresenceParticipant[];
}) {
  const { messages } = useLocale();
  const c = messages.studio.collaboration;

  if (otherEditorsOnEpisode.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-2 border-b border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900 dark:border-blue-900/80 dark:bg-blue-950/40 dark:text-blue-200">
      <Users className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" strokeWidth={1.75} />
      <span className="truncate">
        {formatMessage(c.softConcurrentBanner, {
          names: otherEditorsOnEpisode.map((p) => `@${p.username}`).join(", "),
        })}
      </span>
    </div>
  );
}
