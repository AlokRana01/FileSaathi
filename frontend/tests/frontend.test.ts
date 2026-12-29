import assert from "node:assert/strict";
import { parseSseEventsFromBuffer, resolveApiUrl } from "../src/lib/api";
import { getActiveNavKey, getUserInitials, isToolsRoute } from "../src/components/layout/navConfig";
import {
  DOCUMENT_FORMAT_FILTERS,
  getSummarizerExportType,
  UPLOAD_ACCEPT_ATTR,
  UPLOAD_SUPPORTED_EXTENSIONS,
} from "../src/lib/constants";
import {
  LEGACY_ONBOARDING_STORAGE_KEY,
  ONBOARDING_STORAGE_KEY,
  persistOnboardingDismissed,
  readOnboardingDismissed,
  type StorageLike,
} from "../src/lib/storage";
import { getNextRovingIndex } from "../src/lib/a11y";
import { enqueueToast, MAX_VISIBLE_TOASTS, removeToast, type ToastMessage } from "../src/lib/toastQueue";
import { countCitationStatuses, resolveCitationStatus } from "../src/lib/citations";

export function runAll(): { passed: number; total: number } {
  let passed = 0;
  let total = 0;

  function test(name: string, fn: () => void) {
    total += 1;
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  test("resolveApiUrl maps relative and /api prefixed paths safely", () => {
    assert.equal(resolveApiUrl("/documents"), "/api/documents");
    assert.equal(resolveApiUrl("auth/me"), "/api/auth/me");
    assert.equal(resolveApiUrl("/api/exports/1/download"), "/api/exports/1/download");
    assert.equal(resolveApiUrl("https://cdn.example.com/file.pdf"), "https://cdn.example.com/file.pdf");
  });

  test("parseSseEventsFromBuffer handles partial chunks, CRLF, and multiline data", () => {
    const chunk1 = "event: meta\r\ndata: {\"model_used\":\"groq\"}\r\n\r\nevent: token\ndata: {\"token\":\"Hel";
    const step1 = parseSseEventsFromBuffer(chunk1);
    assert.equal(step1.events.length, 1);
    assert.equal(step1.events[0].event, "meta");
    assert.deepEqual(step1.events[0].data, { model_used: "groq" });
    assert.equal(step1.remainder, 'event: token\ndata: {"token":"Hel');

    const chunk2 = step1.remainder + 'lo"}\n\nevent: done\ndata: {"id":"m1"}\n\n';
    const step2 = parseSseEventsFromBuffer(chunk2);
    assert.equal(step2.events.length, 2);
    assert.equal(step2.events[0].event, "token");
    assert.deepEqual(step2.events[0].data, { token: "Hello" });
    assert.equal(step2.events[1].event, "done");
    assert.deepEqual(step2.events[1].data, { id: "m1" });
    assert.equal(step2.remainder, "");
  });

  test("parseSseEventsFromBuffer tolerates non-JSON payloads cleanly", () => {
    const res = parseSseEventsFromBuffer("event: status\ndata: raw-text\n\n");
    assert.equal(res.events.length, 1);
    assert.equal(res.events[0].data, "raw-text");
  });

  test("parseSseEventsFromBuffer parses reset events emitted on stream retry", () => {
    const res = parseSseEventsFromBuffer(
      'event: token\ndata: {"token":"partial "}\n\nevent: reset\ndata: {"reason":"stream_retry"}\n\nevent: token\ndata: {"token":"clean"}\n\n'
    );
    assert.deepEqual(
      res.events.map((e) => e.event),
      ["token", "reset", "token"]
    );
  });

  test("navbar active route matching marks Tools active on sub-routes and excludes /viewer", () => {
    assert.equal(getActiveNavKey("/"), "home");
    assert.equal(getActiveNavKey("/documents"), "documents");
    assert.equal(getActiveNavKey("/chat"), "chat");
    assert.equal(getActiveNavKey("/summarizer"), "tools");
    assert.equal(getActiveNavKey("/compare"), "tools");
    assert.equal(getActiveNavKey("/study"), "tools");
    assert.equal(isToolsRoute("/summarizer"), true);
    assert.equal(isToolsRoute("/documents"), false);
    assert.equal(getActiveNavKey("/analytics"), "insights");
    assert.equal(getActiveNavKey("/settings"), "settings");
    assert.equal(getActiveNavKey("/viewer/doc-123"), null);
  });

  test("getUserInitials computes two-letter avatar initials cleanly", () => {
    assert.equal(getUserInitials("Alice E2E", "alice@example.com"), "AE");
    assert.equal(getUserInitials("Your Name", "yn@example.com"), "YN");
    assert.equal(getUserInitials("Alok", "alok@example.com"), "AL");
    assert.equal(getUserInitials("", "bob@example.com"), "BO");
    assert.equal(getUserInitials("", ""), "U");
  });

  test("getSummarizerExportType maps UI tabs to valid backend ExportRequest values", () => {
    assert.equal(getSummarizerExportType("summarize"), "summary");
    assert.equal(getSummarizerExportType("explain"), "explain");
    assert.equal(getSummarizerExportType("extract"), "extract");
  });

  test("format registry covers all 24 backend upload extensions and 21 canonical filters", () => {
    assert.equal(UPLOAD_SUPPORTED_EXTENSIONS.length, 24);
    assert.ok(UPLOAD_ACCEPT_ATTR.includes(".markdown"));
    assert.ok(UPLOAD_ACCEPT_ATTR.includes(".htm"));
    assert.ok(UPLOAD_ACCEPT_ATTR.includes(".tif"));

    const filterValues = new Set(DOCUMENT_FORMAT_FILTERS.map((f) => f.value));
    assert.equal(filterValues.size, 21);
    for (const alias of ["markdown", "htm", "tif"]) {
      assert.equal(filterValues.has(alias), false, `Filter should use normalized extension instead of ${alias}`);
    }
    for (const ext of ["pdf", "docx", "doc", "odt", "rtf", "epub", "xlsx", "xls", "csv", "pptx", "ppt", "md", "txt", "html", "json", "xml", "png", "jpg", "jpeg", "tiff", "webp"]) {
      assert.equal(filterValues.has(ext), true, `Missing filter option for ${ext}`);
    }
  });

  test("onboarding storage migration preserves legacy dismissal and writes canonical key", () => {
    const createMemoryStorage = (initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } => {
      const data = new Map(Object.entries(initial));
      return {
        data,
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => {
          data.set(k, v);
        },
        removeItem: (k) => {
          data.delete(k);
        },
      };
    };

    const empty = createMemoryStorage();
    assert.equal(readOnboardingDismissed(empty), false);

    const legacy = createMemoryStorage({ [LEGACY_ONBOARDING_STORAGE_KEY]: "true" });
    assert.equal(readOnboardingDismissed(legacy), true);
    assert.equal(legacy.data.get(ONBOARDING_STORAGE_KEY), "true");
    assert.equal(legacy.data.has(LEGACY_ONBOARDING_STORAGE_KEY), false);

    const fresh = createMemoryStorage({ [LEGACY_ONBOARDING_STORAGE_KEY]: "true" });
    persistOnboardingDismissed(fresh);
    assert.equal(fresh.data.get(ONBOARDING_STORAGE_KEY), "true");
    assert.equal(fresh.data.has(LEGACY_ONBOARDING_STORAGE_KEY), false);
  });

  test("toast queue preserves multiple notifications without overwriting and enforces cap", () => {
    let q: ToastMessage[] = [];
    for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i += 1) {
      q = enqueueToast(q, { id: i, text: `msg-${i}`, type: i % 2 === 0 ? "error" : "info" });
    }
    assert.equal(q.length, MAX_VISIBLE_TOASTS);
    assert.deepEqual(
      q.map((t) => t.id),
      [3, 4, 5, 6, 7]
    );
    q = removeToast(q, 5);
    assert.deepEqual(
      q.map((t) => t.id),
      [3, 4, 6, 7]
    );
  });

  test("getNextRovingIndex handles horizontal tabs, vertical menus, wrap-around, and Home/End", () => {
    assert.equal(getNextRovingIndex("ArrowRight", 0, 3, "horizontal"), 1);
    assert.equal(getNextRovingIndex("ArrowRight", 2, 3, "horizontal"), 0);
    assert.equal(getNextRovingIndex("ArrowLeft", 0, 3, "horizontal"), 2);
    assert.equal(getNextRovingIndex("ArrowDown", 1, 4, "vertical"), 2);
    assert.equal(getNextRovingIndex("ArrowUp", 0, 4, "vertical"), 3);
    assert.equal(getNextRovingIndex("Home", 2, 4, "horizontal"), 0);
    assert.equal(getNextRovingIndex("End", 0, 4, "vertical"), 3);
    assert.equal(getNextRovingIndex("ArrowDown", 0, 3, "horizontal"), null);
    assert.equal(getNextRovingIndex("ArrowRight", 0, 0, "horizontal"), null);
  });

  test("citation helpers resolve explicit and legacy verification statuses accurately", () => {
    assert.equal(resolveCitationStatus({ verified: true }), "verified");
    assert.equal(resolveCitationStatus({ verified: false }), "not_checked");
    assert.equal(
      resolveCitationStatus({ verified: false, verification_status: "contradicted" }),
      "contradicted"
    );
    assert.deepEqual(
      countCitationStatuses([
        { verified: true, verification_status: "verified" },
        { verified: false, verification_status: "unsupported" },
        { verified: false, verification_status: "contradicted" },
        { verified: false },
        { verified: true },
      ]),
      { verified: 2, unsupported: 1, contradicted: 1, not_checked: 1 }
    );
  });

  return { passed, total };
}
