import type { QueryClient } from "@tanstack/react-query";

export function invalidateDocumentQueries(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: ["documents"] });
  void qc.invalidateQueries({ queryKey: ["documents-indexed"] });
  void qc.invalidateQueries({ queryKey: ["documents-chat"] });
  void qc.invalidateQueries({ queryKey: ["documents-viewer-list"] });
  void qc.invalidateQueries({ queryKey: ["dashboard"] });
  void qc.invalidateQueries({ queryKey: ["analytics"] });
}
