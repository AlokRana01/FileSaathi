import type { Citation } from "./types";

export type CitationStatus = "verified" | "unsupported" | "contradicted" | "not_checked";

export const CITATION_STATUS_ORDER: CitationStatus[] = [
  "verified",
  "contradicted",
  "unsupported",
  "not_checked",
];

export function resolveCitationStatus(cit: Pick<Citation, "verification_status" | "verified">): CitationStatus {
  if (cit.verification_status) return cit.verification_status;
  return cit.verified ? "verified" : "not_checked";
}

export function countCitationStatuses(
  citations: Array<Pick<Citation, "verification_status" | "verified">>
): Record<CitationStatus, number> {
  const counts: Record<CitationStatus, number> = {
    verified: 0,
    not_checked: 0,
    unsupported: 0,
    contradicted: 0,
  };
  for (const cit of citations) {
    counts[resolveCitationStatus(cit)] += 1;
  }
  return counts;
}
