import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  formatErrorReportMarkdown,
  type ErrorLogEntry,
  type ReportContext,
} from "../lib/errors";
import { BTN_HIGHLIGHT, BTN_SECONDARY, INPUT_SHARP } from "./ui/styles";

interface ErrorReportModalProps {
  open: boolean;
  entries: ErrorLogEntry[];
  selectedEntryId: string | null;
  context: ReportContext;
  onSelectEntry: (id: string) => void;
  onClearLogs: () => void;
  onClose: () => void;
}

export function ErrorReportModal({
  open,
  entries,
  selectedEntryId,
  context,
  onSelectEntry,
  onClearLogs,
  onClose,
}: ErrorReportModalProps) {
  const [userNote, setUserNote] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [manualSentCount, setManualSentCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    setSendError(null);
    setCopied(false);
  }, [open, selectedEntryId]);

  const activeEntry = useMemo(() => {
    if (entries.length === 0) return null;
    if (selectedEntryId) {
      const found = entries.find((e) => e.id === selectedEntryId);
      if (found) return found;
    }
    return entries[0];
  }, [entries, selectedEntryId]);

  const reportMarkdown = useMemo(
    () => formatErrorReportMarkdown(activeEntry, context, userNote),
    [activeEntry, context, userNote]
  );

  if (!open) return null;

  const isSent = activeEntry ? sentIds.has(activeEntry.id) : false;
  const canSendManual = activeEntry !== null || userNote.trim().length > 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSendError("Clipboard access was blocked. Expand Preview and copy manually.");
    }
  };

  const handleSend = async () => {
    if (!canSendManual || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const payload = activeEntry
        ? {
            action: activeEntry.action,
            summary: activeEntry.summary,
            hint: activeEntry.hint,
            fingerprint: activeEntry.fingerprint,
            raw: activeEntry.raw,
            userNote: userNote.trim(),
            context,
          }
        : {
            action: "Manual Report",
            summary: userNote.trim().slice(0, 220),
            fingerprint: "manual",
            userNote: userNote.trim(),
            context,
          };

      const res = await fetch("/api/report-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;

      if (!res.ok || !data?.ok) {
        const msg =
          data?.error ||
          (res.status === 404
            ? "Reporting endpoint unavailable in local dev — please use Copy Report."
            : "Could not send report — please use Copy Report.");
        setSendError(msg);
        return;
      }

      if (activeEntry) {
        setSentIds((prev) => {
          const next = new Set(prev);
          next.add(activeEntry.id);
          return next;
        });
      } else {
        setManualSentCount((c) => c + 1);
        setUserNote("");
      }
    } catch {
      setSendError("Network error sending report — please use Copy Report.");
    } finally {
      setSending(false);
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString();
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/85 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="error-report-title"
        className="sharp-surface relative z-10 w-full max-w-2xl max-h-[88vh] overflow-y-auto p-4 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#182218] pb-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle
                className={`h-4 w-4 ${entries.length > 0 ? "text-[#ff7070]" : "text-amber-300"}`}
              />
              <h2
                id="error-report-title"
                className="font-mono-num text-sm font-bold uppercase tracking-wider text-[#f4f7f3]"
              >
                {entries.length > 0
                  ? `Error Log & Report (${entries.length})`
                  : "Report an Issue"}
              </h2>
            </div>
            <p className="text-xs text-[#8a9488]">
              Review the sanitized diagnostic summary below, then send it directly or copy it to share.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#223320] bg-black p-1.5 text-[#8a9488] hover:border-[#80ff00] hover:text-[#80ff00] cursor-pointer"
            aria-label="Close error report modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selectable recent errors list */}
        {entries.length > 1 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#7a8478]">
                Recent Errors
              </span>
              <button
                type="button"
                onClick={onClearLogs}
                className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[#7a8478] hover:text-[#ff7070] transition-colors cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Clear Log
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1 rounded-[2px] border border-[#1a2619] bg-[#040604] p-1.5">
              {entries.map((item) => {
                const selected = activeEntry?.id === item.id;
                const itemSent = sentIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectEntry(item.id)}
                    className={`w-full text-left rounded-[2px] border px-2.5 py-1.5 transition-colors cursor-pointer ${
                      selected
                        ? "border-[#ff4d4d]/60 bg-[#150808]"
                        : "border-transparent hover:border-[#243422] hover:bg-[#090e09]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-num text-[10px]">
                      <span className="font-bold text-[#ff9b9b] truncate">
                        {item.action}
                        {itemSent ? " · SENT" : ""}
                      </span>
                      <span className="text-[#6d776b] shrink-0">
                        {formatTime(item.timestamp)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#c7d1c5] truncate">
                      {item.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active error details */}
        {activeEntry ? (
          <div className="card-surface p-4 space-y-3 border-[#ff4d4d]/35 bg-[#0b0505]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-[2px] border border-[#ff4d4d]/55 bg-[#ff4d4d]/15 px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#ff8888]">
                  {activeEntry.action}
                </span>
                {(activeEntry.contract || activeEntry.entrypoint) && (
                  <span className="rounded-[2px] border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono-num text-[10px] text-amber-300">
                    {[activeEntry.contract, activeEntry.entrypoint]
                      .filter(Boolean)
                      .join(".")}
                  </span>
                )}
                {activeEntry.rpcCode !== undefined && (
                  <span className="rounded-[2px] border border-[#2a3428] bg-black px-2 py-0.5 font-mono-num text-[10px] text-[#98a296]">
                    RPC {activeEntry.rpcCode}
                  </span>
                )}
              </div>
              <span className="font-mono-num text-[10px] text-[#7a8478]">
                {formatTime(activeEntry.timestamp)}
              </span>
            </div>

            <div className="space-y-1">
              <p className="font-mono-num text-xs font-semibold leading-relaxed text-[#f4f7f3] break-words">
                {activeEntry.summary}
              </p>
              {activeEntry.hint && (
                <p className="text-xs leading-relaxed text-amber-300/90">
                  {activeEntry.hint}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#98a296] hover:text-[#f4f7f3] transition-colors cursor-pointer"
            >
              {showRaw ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Raw Technical Details
            </button>

            {showRaw && (
              <pre className="max-h-48 overflow-auto rounded-[2px] border border-[#1f291e] bg-black p-2.5 font-mono-num text-[10px] leading-relaxed text-[#b9c4b7] whitespace-pre-wrap break-all">
                {activeEntry.raw}
              </pre>
            )}
          </div>
        ) : (
          <div className="card-surface p-4 space-y-1.5">
            <div className="font-mono-num text-xs font-semibold text-[#d8e0d6]">
              No runtime errors captured yet in this session.
            </div>
            <p className="text-xs text-[#8a9488] leading-relaxed">
              Spot something weird? Describe it below and send it over with your current app state (tab, RPC host, strategy, and wallet status).
            </p>
          </div>
        )}

        {/* Optional user note */}
        <div className="space-y-1.5">
          <label
            htmlFor="error-report-note"
            className="block font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#98a296]"
          >
            {activeEntry
              ? "What were you doing? (optional)"
              : "Describe what went wrong"}
          </label>
          <input
            id="error-report-note"
            type="text"
            maxLength={300}
            value={userNote}
            onChange={(e) => setUserNote(e.target.value)}
            placeholder={
              activeEntry
                ? "e.g. Clicked Start with 4 DTICKETs queued"
                : "e.g. Seat counter stayed frozen after a run ended"
            }
            className={INPUT_SHARP}
          />
        </div>

        {/* Exact payload preview */}
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#8a9488] hover:text-[#80ff00] transition-colors cursor-pointer"
          >
            {showPreview ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            Preview exact data sent
          </button>

          {showPreview && (
            <pre className="max-h-48 overflow-auto rounded-[2px] border border-[#1d2b1c] bg-black p-2.5 font-mono-num text-[10px] leading-relaxed text-[#a8b5a6] whitespace-pre-wrap break-all">
              {reportMarkdown}
            </pre>
          )}

          <p className="text-[11px] text-[#7a8478]">
            No private keys, passphrases, wallet addresses, or RPC API keys are included.
          </p>
        </div>

        {/* Status messages */}
        {sendError && (
          <div className="rounded-[2px] border border-amber-400/50 bg-[#141005] px-3 py-2 font-mono-num text-[11px] text-amber-300">
            {sendError}
          </div>
        )}
        {(isSent || (!activeEntry && manualSentCount > 0)) && !sendError && (
          <div className="rounded-[2px] border border-[#80ff00]/45 bg-[#071206] px-3 py-2 font-mono-num text-[11px] text-[#80ff00]">
            Report sent! Thanks for helping improve LS Grinder.
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#182218] pt-3.5">
          {entries.length === 1 ? (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 font-mono-num text-[11px] text-[#7a8478] hover:text-[#ff7070] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Log
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleCopy}
              className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#80ff00]" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Report</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={!canSendManual || sending || isSent}
              className={`${BTN_HIGHLIGHT} inline-flex items-center gap-1.5`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {sending
                  ? "Sending..."
                  : isSent
                    ? "Report Sent!"
                    : "Send Report"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
