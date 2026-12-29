import assert from "node:assert/strict";
import { parseSseEventsFromBuffer, resolveApiUrl } from "../src/lib/api";
import { getActiveNavKey, getUserInitials, isToolsRoute } from "../src/components/layout/navConfig";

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

  return { passed, total };
}
