"use client";

import { useState } from "react";

const reportReasons = ["ABUSIVE_LANGUAGE", "FALSE_INFORMATION", "HARASSMENT", "DISCRIMINATION", "SPAM", "PRIVATE_INFORMATION", "IRRELEVANT", "MANIPULATION", "OTHER"];
type ReviewActionsProps = { role: "owner" | "sitter"; reviewId: string; own: boolean; response?: { response_id: string; content: string; status: string } | null };

export function ReviewActions({ role, reviewId, own, response }: ReviewActionsProps) {
  const [mode, setMode] = useState("");
  const [content, setContent] = useState(response?.content || "");
  const [currentResponse, setCurrentResponse] = useState(response || null);
  const [reason, setReason] = useState("OTHER");
  const [details, setDetails] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const base = role === "sitter" ? "/api/sitter" : "/api/owner";

  async function send(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const reportResponse = mode === "report-review" || mode === "report-response";
      const endpoint = mode === "response" ? `${base}/reviews/${reviewId}/response` : mode === "report-review" ? `${base}/reviews/${reviewId}/reports` : `${base}/review-responses/${currentResponse?.response_id ?? ""}/reports`;
      const body = reportResponse ? { reason, details } : { content };
      const result = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await result.json(); if (!result.ok) throw new Error(json.message || "Action could not be completed.");
      setMessage(mode === "response" ? "Your response was saved." : "Your report was submitted. The review remains visible unless moderation takes separate action.");
      if (mode === "response") { setContent(json.content || content); setCurrentResponse({ ...(currentResponse || {}), ...json, status: "PUBLISHED" }); }
      else setMode("");
    } catch (cause) { setError(cause.message || "Action could not be completed."); }
    finally { setSaving(false); }
  }

  return <div className="mt-3 border-t border-[#f0e3e0] pt-3">
    {currentResponse?.status === "PUBLISHED" && <p className="mb-2 rounded-lg bg-[#fff8f6] p-3 text-sm"><strong>Response:</strong> {currentResponse.content}</p>}
    <div className="flex flex-wrap gap-2">{!own && <><button type="button" aria-expanded={mode === "response"} aria-controls={`review-action-${reviewId}`} className="rounded-lg border px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => setMode(mode === "response" ? "" : "response")}>{currentResponse ? "Edit public response" : "Respond publicly"}</button><button type="button" aria-expanded={mode === "report-review"} aria-controls={`review-action-${reviewId}`} className="rounded-lg border px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => setMode(mode === "report-review" ? "" : "report-review")}>Report review</button></>}{own && currentResponse && <button type="button" aria-expanded={mode === "report-response"} aria-controls={`review-action-${reviewId}`} className="rounded-lg border px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => setMode(mode === "report-response" ? "" : "report-response")}>Report response</button>}</div>
    {!!mode && <form id={`review-action-${reviewId}`} aria-busy={saving} onSubmit={send} className="mt-3 grid gap-3">
      {mode === "response" ? <label className="text-sm font-medium">Your response<textarea required maxLength={1000} rows={3} className="mt-1 block w-full rounded-lg border p-3" value={content} onChange={(event) => setContent(event.target.value)} /></label> : <><label className="text-sm font-medium">Reason<select className="mt-1 block w-full rounded-lg border p-3" value={reason} onChange={(event) => setReason(event.target.value)}>{reportReasons.map((item) => <option value={item} key={item}>{item.replaceAll("_", " ").toLowerCase()}</option>)}</select></label><label className="text-sm font-medium">Details (optional)<textarea maxLength={1000} rows={2} className="mt-1 block w-full rounded-lg border p-3" value={details} onChange={(event) => setDetails(event.target.value)} /></label></>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{message && <p role="status" className="text-sm text-green-800">{message}</p>}<button type="submit" disabled={saving} className="w-fit rounded-lg bg-[#a13d3f] px-4 py-2 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">{saving ? "Saving…" : mode === "response" ? "Save response" : "Submit report"}</button>
    </form>}
  </div>;
}
