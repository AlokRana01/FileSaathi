import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { api } from "@/lib/api";
import { Badge, Card, PageHeader, Select } from "@/components/ui/primitives";
import { MotionReveal } from "@/components/ui/MotionReveal";
import CountUp from "@/components/reactbits/CountUp";

export const AnalyticsPage: React.FC = () => {
  const { data: docsData } = useQuery({
    queryKey: ["documents-indexed"],
    queryFn: () => api.listDocuments({ status: "indexed", page_size: 100 }),
  });
  const docs = docsData?.items ?? [];
  const [docId, setDocId] = useState("");

  useEffect(() => {
    if (!docId && docs.length > 0) setDocId(docs[0].id);
  }, [docId, docs]);

  const { data } = useQuery({
    queryKey: ["analytics", docId],
    queryFn: () => api.getAnalytics(docId),
    enabled: Boolean(docId),
  });

  const analytics = data?.analytics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Insights"
        description="See word counts, main topics, top keywords, and a section-by-section outline for any file."
        actions={
          <Select aria-label="Select document for insights" value={docId} onChange={(e) => setDocId(e.target.value)} className="w-full sm:w-auto sm:min-w-[260px]">
            {docs.length === 0 && <option value="">No ready documents yet</option>}
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename}
              </option>
            ))}
          </Select>
        }
      />

      {!analytics ? (
        <Card className="p-10 text-center text-sm text-text-muted">
          Select an indexed document to inspect detailed structural analytics.
        </Card>
      ) : (
        <MotionReveal distance={12} duration={0.26} className="space-y-6">
          <div className="fs-grid">
            {[
              { label: "Word Count", val: analytics.word_count },
              { label: "Characters", val: analytics.char_count },
              { label: "Pages / Slides", val: analytics.page_count },
              { label: "Sections", val: analytics.section_count },
              { label: "Tables", val: analytics.table_count },
              { label: "Search Parts", val: analytics.chunk_count },
            ].map((m) => (
              <Card key={m.label} interactive className="col-span-2 sm:col-span-4 lg:col-span-2">
                <div className="fs-label truncate text-text-muted">{m.label}</div>
                <div className="fs-kpi mt-2 text-text-primary">
                  <CountUp to={m.val} trigger="load" duration={0.75} separator="," />
                </div>
              </Card>
            ))}
          </div>

          <div className="fs-grid items-start">
            <Card className="col-span-full space-y-4 p-4 sm:p-6 lg:col-span-6">
              <div className="fs-h3 flex items-center gap-2 text-text-primary">
                <BarChart3 className="h-4 w-4 text-brand-bright" aria-hidden="true" />
                Frequently Occurring Keywords
              </div>
              <div className="space-y-2">
                {analytics.top_keywords.slice(0, 10).map((kw) => {
                  const maxCount = analytics.top_keywords[0]?.count || 1;
                  const widthPct = Math.max(8, Math.round((kw.count / maxCount) * 100));
                  return (
                    <div key={kw.keyword} className="space-y-1 text-xs">
                      <div className="flex justify-between text-text-primary">
                        <span>{kw.keyword}</span>
                        <span className="text-text-muted tabular-nums">{kw.count}</span>
                      </div>
                      <div className="h-2 w-full rounded bg-canvas">
                        <div className="h-2 rounded bg-brand transition-all duration-500" style={{ width: `${widthPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="col-span-full space-y-4 p-4 sm:p-6 lg:col-span-6">
              <div className="fs-h3 text-text-primary">
                Topics &amp; Structure Outline
              </div>
              <div className="flex flex-wrap gap-2">
                {analytics.topics.map((t) => (
                  <Badge key={t} tone="accent">{t}</Badge>
                ))}
                {analytics.ocr_used && <Badge tone="warning">OCR Processed</Badge>}
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto pt-2 text-xs">
                {analytics.structure_outline.length === 0 ? (
                  <div className="text-text-muted">No explicit headings detected.</div>
                ) : (
                  analytics.structure_outline.map((sec, idx) => (
                    <div
                      key={`${sec.heading}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-subtle bg-canvas px-4 py-2"
                    >
                      <span className="truncate text-text-primary">{sec.heading}</span>
                      <span className="shrink-0 text-text-muted tabular-nums">
                        {sec.slide_number
                          ? `Slide ${sec.slide_number}`
                          : sec.sheet_name
                          ? sec.sheet_name
                          : sec.page_number
                          ? `Page ${sec.page_number}`
                          : ""}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </MotionReveal>
      )}
    </div>
  );
};
