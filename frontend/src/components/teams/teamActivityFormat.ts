import { formatMessage } from "@/lib/i18n";
import type { AppMessages } from "@/lib/locales/types";
import type {
  DatasetDeletedAuditDetails,
  DatasetMovedAuditDetails,
  TeamAuditLogEntry,
} from "@/types/rovon";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatAuditTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const year = date.getFullYear();
  const month = padTwo(date.getMonth() + 1);
  const day = padTwo(date.getDate());
  const hours = padTwo(date.getHours());
  const minutes = padTwo(date.getMinutes());
  const seconds = padTwo(date.getSeconds());
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export function formatAuditActorName(
  entry: TeamAuditLogEntry,
  unknownActorLabel: string,
): string {
  const displayName = entry.actor.display_name?.trim();
  const username = entry.actor.username?.trim();
  if (displayName && username && displayName !== username) {
    return `${displayName} (@${username})`;
  }
  return displayName || username || unknownActorLabel;
}

export function formatAuditActionLabel(
  entry: TeamAuditLogEntry,
  messages: AppMessages["teamsPage"]["activity"],
): string {
  switch (entry.action) {
    case "dataset.moved":
      return messages.actionDatasetMoved;
    case "dataset.deleted":
      return messages.actionDatasetDeleted;
    default:
      return entry.action;
  }
}

export function formatAuditDetails(
  entry: TeamAuditLogEntry,
  currentTeamId: string,
  messages: AppMessages["teamsPage"]["activity"],
): string {
  if (entry.action === "dataset.moved") {
    const details = entry.details as Partial<DatasetMovedAuditDetails>;
    const sourceId = details.source_team_id ?? "";
    const sourceName = details.source_team_name ?? sourceId;
    const targetName = details.target_team_name ?? details.target_team_id ?? "";
    if (sourceId === currentTeamId) {
      return formatMessage(messages.detailMovedTo, { targetTeam: targetName });
    }
    return formatMessage(messages.detailMovedFrom, { sourceTeam: sourceName });
  }

  if (entry.action === "dataset.deleted") {
    const details = entry.details as Partial<DatasetDeletedAuditDetails>;
    const count = typeof details.total_episodes === "number" ? details.total_episodes : 0;
    return details.deleted_files
      ? formatMessage(messages.detailDeletedWithFiles, { count })
      : formatMessage(messages.detailDeletedDbOnly, { count });
  }

  return "";
}
