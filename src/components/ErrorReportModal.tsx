import {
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
  sendErrorReport,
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
  const [showDetails, setShowDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [manualSent, setManualSent] = useState(false);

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
    if (open) {
      setManualSent(false);
    }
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

  const isSent = activeEntry ? sentIds.has(activeEntry.id) : manualSent;
  const canSend = activeEntry !== null || userNote.trim().length > 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowDetails(true);
      setSendError("Clipboard access was blocked — copy from Technical details below.");
    }
  };

  const handleSend = async () => {
    if (!canSend || sending || isSent) return;
    setSending(true);
    setSendError(null);
    const res = await sendErrorReport(activeEntry, context, userNote);
    setSending(false);

    if (!res.ok) {
      setSendError(
        res.error || "Could not send report — please use Copy Report."
      );
      return;
    }

    if (activeEntry) {
      setSentIds((prev) => {
        const next = new Set(prev);
        next.add(activeEntry.id);
        return next;
      });
    } else {
      setManualSent(true);
      setUserNote("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/85 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="error-report-title"
        className="sharp-surface relative z-10 w-full max-w-lg max-h-[88vh] overflow-y-auto p-4 sm:p-5 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#182218] pb-3">
          <div className="space-y-0.5">
            <h2
              id="error-report-title"
              className="font-mono-num text-sm font-bold uppercase tracking-wider text-[#f4f7f3]"
            >
              Report a Bug
            </h2>
            <p className="text-xs text-[#8a9488]">
              Send a quick report so we can fix it.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#223320] bg-black p-1.5 text-[#8a9488] hover:border-[#80ff00] hover:text-[#80ff00] cursor-pointer"
            aria-label="Close report bug modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Compact captured error card */}
        {activeEntry && (
          <div className="space-y-2">
            {entries.length > 1 && (
              <select
                aria-label="Select captured error"
                value={activeEntry.id}
                onChange={(e) => onSelectEntry(e.target.value)}
                className={`${INPUT_SHARP} py-1.5 text-xs`}
              >
                {entries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.action}: {item.summary.slice(0, 64)}
                  </option>
                ))}
              </select>
            )}
            <div className="rounded-[2px] border border-[#ff4d4d]/35 bg-[#100606] px-3 py-2.5 space-y-1">
              <p className="font-mono-num text-xs font-medium leading-relaxed text-[#ff9b9b] break-words">
                {activeEntry.summary}
              </p>
              {activeEntry.hint && (
                <p className="text-[11px] leading-relaxed text-amber-200/80">
                  {activeEntry.hint}
                </p>
              )}
            </div>
          </div>
        )}

        {/* User input */}
        <div className="space-y-1.5">
          <label
            htmlFor="error-report-note"
            className="block font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#98a296]"
          >
            {activeEntry ? "Add a note (optional)" : "What went wrong?"}
          </label>
          {activeEntry ? (
            <input
              id="error-report-note"
              type="text"
              maxLength={300}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="e.g. Clicked Start with 4 DTICKETs queued"
              className={INPUT_SHARP}
            />
          ) : (
            <textarea
              id="error-report-note"
              rows={3}
              maxLength={400}
              value={userNote}
              onChange={(e) => {
                setUserNote(e.target.value);
                if (manualSent && e.target.value.trim()) setManualSent(false);
              }}
              placeholder="e.g. Seat counter stayed frozen after a run ended"
              className={`${INPUT_SHARP} resize-none`}
            />
          )}
        </div>

        {/* Privacy note + collapsible technical details */}
        <div className="space-y-2">
          <p className="text-[11px] leading-relaxed text-[#7a8478]">
            Basic app state is attached automatically. No keys or wallet addresses are sent.
          </p>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1 font-mono-num text-[10px] font-medium uppercase tracking-wider text-[#6d776b] hover:text-[#c7d1c5] transition-colors cursor-pointer"
          >
            {showDetails ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Technical details
          </button>

          {showDetails && (
            <div className="space-y-2">
              <pre className="max-h-40 overflow-auto rounded-[2px] border border-[#1d2b1c] bg-black p-2.5 font-mono-num text-[10px] leading-relaxed text-[#9aa698] whitespace-pre-wrap break-all">
                {reportMarkdown}
              </pre>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[#8a9488] hover:text-[#80ff00] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#80ff00]" />
                      <span className="text-[#80ff00]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                {entries.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[#7a8478] hover:text-[#ff7070] transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear log</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Status messages */}
        {sendError && (
          <div className="rounded-[2px] border border-amber-400/50 bg-[#141005] px-3 py-2 font-mono-num text-[11px] text-amber-300">
            {sendError}
          </div>
        )}
        {isSent && !sendError && (
          <div className="flex items-center gap-2 rounded-[2px] border border-[#80ff00]/45 bg-[#071206] px-3 py-2 font-mono-num text-[11px] text-[#80ff00]">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>Thank you! Your bug report was sent.</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#182218] pt-3">
          {sendError && (
            <button
              type="button"
              onClick={handleCopy}
              className={`${BTN_SECONDARY} inline-flex items-center gap-1.5 mr-auto`}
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
          )}
          <button
            type="button"
            onClick={onClose}
            className={BTN_SECONDARY}
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={!canSend || sending || isSent}
            className={`${BTN_HIGHLIGHT} inline-flex items-center gap-1.5`}
          >
            {isSent ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Sent</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? "Sending..." : "Send Report"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
