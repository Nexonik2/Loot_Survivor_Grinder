import { hash } from "starknet";
import {
  BEAST_NFT,
  DEFAULT_RPC_URL,
  DTICKET,
  DUNGEONS,
  GAME_CORE,
  PG_EVM_REGISTRY,
  STRK,
  SURVIVOR,
} from "./contracts";

export interface ParsedError {
  summary: string;
  hint?: string;
  contract?: string;
  entrypoint?: string;
  rpcCode?: number;
  fingerprint: string;
  raw: string;
}

export interface ErrorLogEntry extends ParsedError {
  id: string;
  timestamp: string;
  action: string;
  fatal?: boolean;
}

export interface ReportContext {
  appVersion: string;
  activeTab: string;
  rpcHost: string;
  mission: string;
  dungeon: string;
  parallelSeats: number;
  walletConnected: boolean;
  burnerDeployed: boolean;
  strkBalance: number;
  dticketBalance: number;
  heldGamesCount: number;
  heldBeastsCount: number;
  runnerRunning: boolean;
  useMockData: boolean;
}

const MAX_RAW_LEN = 4000;

function normalizeHexKey(value: string): string | null {
  const trimmed = value.trim();
  if (!/^0x[0-9a-fA-F]+$/.test(trimmed)) return null;
  try {
    return "0x" + BigInt(trimmed).toString(16);
  } catch {
    return null;
  }
}

const CONTRACT_NAMES = new Map<string, string>();
for (const [addr, name] of [
  [GAME_CORE, "GAME_CORE"],
  [DTICKET, "DTICKET"],
  [STRK, "STRK"],
  [SURVIVOR, "SURVIVOR"],
  [BEAST_NFT, "BEAST_NFT"],
  [PG_EVM_REGISTRY, "PG_EVM_REGISTRY"],
  [DUNGEONS.beastMode.address, "Beast Mode"],
  [DUNGEONS.lootBag.address, "Loot Dungeon"],
  [DUNGEONS.abstract.address, "Abstract Dungeon"],
] as const) {
  const key = normalizeHexKey(addr);
  if (key) CONTRACT_NAMES.set(key, name);
}

const SELECTOR_NAMES = new Map<string, string>();
for (const name of [
  "balance_of",
  "balanceOf",
  "token_of_owner_by_index",
  "tokenOfOwnerByIndex",
  "owner_of",
  "is_verified",
  "minted_at_block_number",
  "get_start_override",
  "replay_transcript",
  "is_closed",
  "cost_to_play",
  "new_game_batch",
  "approve",
  "transfer",
  "transfer_from",
  "commit_actions",
  "claim_beast",
  "claim_collectable",
  "get_starknet_address",
  "get_owner",
  "is_associated",
  "settle_game",
  "verify_and_settle",
]) {
  const key = normalizeHexKey(hash.getSelectorFromName(name));
  if (key) SELECTOR_NAMES.set(key, name);
}

export function sanitizeRpcHost(rpcUrl: string): string {
  const trimmed = (rpcUrl || "").trim();
  if (!trimmed || trimmed === DEFAULT_RPC_URL) {
    try {
      return new URL(DEFAULT_RPC_URL).hostname;
    } catch {
      return "default";
    }
  }
  try {
    return new URL(trimmed).hostname || "invalid-rpc-url";
  } catch {
    return "invalid-rpc-url";
  }
}

export function sanitizeText(text: string): string {
  if (!text) return "";
  return text
    .replace(/(\/v[23]\/)[^/\s"'?#]+/gi, "$1[REDACTED]")
    .replace(
      /([?&](?:api[-_]?key|key|token|auth|secret|access_token)=)[^&\s"'#]+/gi,
      "$1[REDACTED]"
    )
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
    .replace(
      /("(?:privateKey|private_key|passphrase|password|secret|signer|mnemonic|seed)"\s*:\s*")[^"]*(")/gi,
      "$1[REDACTED]$2"
    )
    .replace(
      /\b((?:privateKey|private_key|passphrase|password|secret|mnemonic|seed)\s*[:=]\s*)([^\s,;]+)/gi,
      "$1[REDACTED]"
    );
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v
    );
  } catch {
    return String(value);
  }
}

function decodeHexShortString(hex: string): string | null {
  if (!/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  const rawBody = hex.slice(2);
  if (rawBody.length === 0 || rawBody.length > 128) return null;
  const body = rawBody.length % 2 ? "0" + rawBody : rawBody;
  let out = "";
  let printable = 0;
  const totalBytes = body.length / 2;
  for (let i = 0; i < body.length; i += 2) {
    const code = parseInt(body.slice(i, i + 2), 16);
    if (code === 0) continue;
    if (code >= 0x20 && code <= 0x7e) {
      out += String.fromCharCode(code);
      printable += 1;
    } else {
      return null;
    }
  }
  if (printable === 0 || printable < Math.min(2, totalBytes)) return null;
  return out.trim() || null;
}

function pushDecodedWord(target: string[], seen: Set<string>, candidate: string): void {
  const cleaned = candidate.trim();
  if (!cleaned) return;
  const parts = cleaned.split(/,\s*/);
  for (const part of parts) {
    const item = part.trim();
    if (!item || item === "ENTRYPOINT_FAILED") continue;
    const decoded = /^0x[0-9a-fA-F]+$/.test(item)
      ? decodeHexShortString(item)
      : item;
    const finalWord = decoded?.trim();
    if (!finalWord || finalWord === "ENTRYPOINT_FAILED") continue;
    if (/^0x[0-9a-fA-F]{40,}$/.test(finalWord)) continue;
    if (!seen.has(finalWord)) {
      seen.add(finalWord);
      target.push(finalWord);
    }
  }
}

function extractRevertWordsFromValue(
  value: unknown,
  out: string[],
  seen: Set<string>,
  depth = 0
): void {
  if (depth > 12 || value == null) return;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
      pushDecodedWord(out, seen, trimmed);
      return;
    }
    // Extract hex short strings or quoted reason messages embedded in strings
    const hexMatches = trimmed.match(/0x[0-9a-fA-F]{4,64}/g);
    let foundDecoded = false;
    if (hexMatches) {
      for (const h of hexMatches) {
        const d = decodeHexShortString(h);
        if (d && d !== "ENTRYPOINT_FAILED") {
          pushDecodedWord(out, seen, d);
          foundDecoded = true;
        }
      }
    }
    const reasonMatches = trimmed.matchAll(
      /(?:revert_error|execution_error|Failure reason)["']?\s*[:=]\s*["']([^"']+)["']/gi
    );
    for (const m of reasonMatches) {
      pushDecodedWord(out, seen, m[1]);
      foundDecoded = true;
    }
    if (!foundDecoded && trimmed.length <= 220 && !/^\{.*\}$/.test(trimmed)) {
      pushDecodedWord(out, seen, trimmed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      extractRevertWordsFromValue(item, out, seen, depth + 1);
    }
    return;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of ["revert_error", "execution_error", "error", "reason", "message"]) {
      if (key in obj) {
        extractRevertWordsFromValue(obj[key], out, seen, depth + 1);
      }
    }
  }
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "unknown"
  );
}

function resolveContractName(rawAddr?: string): string | undefined {
  if (!rawAddr) return undefined;
  const key = normalizeHexKey(rawAddr);
  if (!key) return undefined;
  return CONTRACT_NAMES.get(key) ?? `${rawAddr.slice(0, 8)}...${rawAddr.slice(-4)}`;
}

function resolveEntrypointName(rawSelector?: string): string | undefined {
  if (!rawSelector) return undefined;
  const key = normalizeHexKey(rawSelector);
  if (!key) return undefined;
  return SELECTOR_NAMES.get(key) ?? `${rawSelector.slice(0, 10)}...`;
}

function isFriendlyAppMessage(message: string): boolean {
  return (
    /^(Insufficient |Beast Mode dungeon is currently closed|Automation wallet must be deployed|Automation wallet is not deployed|Deposit at least |Destination Starknet address|No (?:beasts|SURVIVOR|on-chain game IDs)|Enter a valid |Tip amount is too small|Developer tip address is invalid|Nothing withdrawable|Transaction .+ (?:reverted on Starknet|timed out waiting for block inclusion)|Connect (?:a|your) wallet|Set\/verify a Destination Account|Select at least 1 game|STRK balance \()/i.test(
      message.trim()
    )
  );
}

function truncateDataSnippet(value: unknown): string | undefined {
  if (value == null) return undefined;
  const str = typeof value === "string" ? value : safeStringify(value);
  const cleaned = sanitizeText(str).replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned === "undefined" || cleaned === "{}" || cleaned === "null") {
    return undefined;
  }
  return cleaned.length > 90 ? cleaned.slice(0, 87) + "..." : cleaned;
}

export function parseError(
  err: unknown,
  action = "App",
  fallback = "Unexpected error"
): ParsedError {
  const errObj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const baseError =
    errObj && typeof errObj.baseError === "object" && errObj.baseError !== null
      ? (errObj.baseError as Record<string, unknown>)
      : null;
  const request =
    errObj && typeof errObj.request === "object" && errObj.request !== null
      ? (errObj.request as Record<string, unknown>)
      : null;

  const messageText =
    err instanceof Error
      ? err.message
      : errObj && typeof errObj.message === "string"
        ? errObj.message
        : typeof err === "string"
          ? err
          : safeStringify(err);

  const sanitizedMessage = sanitizeText(messageText || fallback).trim();

  // Extract raw RPC details structurally first, then fall back to regex on serialized text
  let rawContract: string | undefined;
  let rawSelector: string | undefined;

  if (request?.params && typeof request.params === "object") {
    const params = request.params as Record<string, unknown>;
    const reqInner =
      typeof params.request === "object" && params.request !== null
        ? (params.request as Record<string, unknown>)
        : params;
    if (typeof reqInner.contract_address === "string") {
      rawContract = reqInner.contract_address;
    }
    if (typeof reqInner.entry_point_selector === "string") {
      rawSelector = reqInner.entry_point_selector;
    }
  }

  if (!rawContract) {
    const m = sanitizedMessage.match(/"contract_address"\s*:\s*"(0x[0-9a-fA-F]+)"/);
    if (m) rawContract = m[1];
  }
  if (!rawSelector) {
    const m = sanitizedMessage.match(/"entry_point_selector"\s*:\s*"(0x[0-9a-fA-F]+)"/);
    if (m) rawSelector = m[1];
  }

  const contract = resolveContractName(rawContract);
  const entrypoint = resolveEntrypointName(rawSelector);
  const callLabel =
    contract && entrypoint
      ? `${contract}.${entrypoint}`
      : contract || entrypoint || undefined;

  let rpcCode: number | undefined;
  let rpcMessage: string | undefined;
  let rpcData: unknown;

  if (baseError) {
    if (typeof baseError.code === "number") rpcCode = baseError.code;
    if (typeof baseError.message === "string") rpcMessage = baseError.message;
    rpcData = baseError.data;
  } else {
    const tailMatch = sanitizedMessage.match(
      /\n\s*(-?\d+)\s*:\s*([^:\n]+)(?::\s*([\s\S]+))?$/
    );
    if (tailMatch) {
      rpcCode = Number(tailMatch[1]);
      rpcMessage = tailMatch[2].trim();
      const rawTail = tailMatch[3]?.trim();
      if (rawTail && rawTail !== "undefined") {
        try {
          rpcData = JSON.parse(rawTail);
        } catch {
          rpcData = rawTail;
        }
      }
    }
  }

  const revertWords: string[] = [];
  const seenWords = new Set<string>();
  if (rpcData !== undefined) {
    extractRevertWordsFromValue(rpcData, revertWords, seenWords);
  }
  if (revertWords.length === 0) {
    // Also inspect serialized message for flat or nested revert_error/execution_error JSON fields
    for (const m of sanitizedMessage.matchAll(
      /"(?:revert_error|execution_error)"\s*:\s*"([^"]+)"/g
    )) {
      pushDecodedWord(revertWords, seenWords, m[1]);
    }
  }

  // Construct clean raw text (never truncated to 240 chars)
  const rawParts: string[] = [];
  if (baseError) {
    rawParts.push(
      `RPC baseError: ${sanitizeText(safeStringify(baseError))}`
    );
  }
  if (request) {
    rawParts.push(
      `RPC request: ${sanitizeText(safeStringify(request))}`
    );
  }
  if (sanitizedMessage && (!baseError || rawParts.length === 0)) {
    rawParts.push(sanitizedMessage);
  }
  if (err instanceof Error && err.stack) {
    const cleanStack = sanitizeText(err.stack);
    const stackLines = cleanStack.split("\n").filter((line) => line.trim());
    // Skip leading "Error: <message>" lines when sanitizedMessage is already included
    const firstFrameIdx = stackLines.findIndex((line) => /^\s*at\s/.test(line));
    if (firstFrameIdx >= 0) {
      rawParts.push(stackLines.slice(firstFrameIdx, firstFrameIdx + 5).join("\n"));
    } else if (rawParts.length === 0) {
      rawParts.push(stackLines.slice(0, 6).join("\n"));
    }
  }
  const combinedRaw = rawParts.join("\n\n").trim() || fallback;
  const raw =
    combinedRaw.length > MAX_RAW_LEN
      ? combinedRaw.slice(0, MAX_RAW_LEN) + "\n...[truncated]"
      : combinedRaw;

  const haystack = [
    sanitizedMessage,
    rpcMessage ?? "",
    revertWords.join(" "),
    rpcData !== undefined ? safeStringify(rpcData) : "",
  ].join(" ");

  const buildResult = (
    summary: string,
    hint: string | undefined,
    reasonSlug: string
  ): ParsedError => ({
    summary,
    hint,
    contract,
    entrypoint,
    rpcCode,
    fingerprint: `${slugify(action)}|${callLabel || "general"}|${rpcCode ?? reasonSlug}`,
    raw,
  });

  // Preserve clean, already-human-readable app errors verbatim
  if (!baseError && !rpcCode && !/^RPC:\s/i.test(sanitizedMessage) && isFriendlyAppMessage(sanitizedMessage)) {
    return buildResult(sanitizedMessage, undefined, slugify(sanitizedMessage.slice(0, 40)));
  }

  // 1. Rate limiting
  if (/(\b429\b|too many requests|rate[- ]?limit)/i.test(haystack)) {
    return buildResult(
      `RPC rate-limited${callLabel ? ` on ${callLabel}` : ""}`,
      "Wait a few seconds and retry, or set a dedicated RPC URL in Strategy.",
      "rate_limit"
    );
  }

  // 2. Network / transport / timeout errors
  if (
    /(failed to fetch|networkerror|load failed|\b502\b|\b503\b|\b504\b|timed?\s*out|econnreset|socket hang up)/i.test(
      haystack
    )
  ) {
    return buildResult(
      `RPC connection error${callLabel ? ` on ${callLabel}` : ""}`,
      "Public RPC may be momentarily overloaded. Retry or switch RPC in Strategy.",
      "network_error"
    );
  }

  // 3. ERC721 enumerable out-of-bounds race
  if (/ERC721Enum:\s*out of bounds index|out of bounds index/i.test(haystack)) {
    return buildResult(
      "Wallet game list changed during RPC scan",
      "Transient RPC node sync issue — click Refresh or Retry.",
      "enum_out_of_bounds"
    );
  }

  // 4. Insufficient balance / fee
  if (
    /(insufficient max fee|resources bounds|balance is smaller|u256_sub overflow|insufficient funds)/i.test(
      haystack
    )
  ) {
    return buildResult(
      "Insufficient STRK or token balance for this transaction",
      "Check your Automation Wallet STRK / DTICKET balance in Wallet.",
      "insufficient_balance"
    );
  }

  // 5. Nonce mismatch
  if (/(invalid transaction nonce|\bnonce\b.*(?:invalid|mismatch|too low|too high))/i.test(haystack)) {
    return buildResult(
      "Transaction nonce out of sync with Starknet",
      "Wait a few seconds for the previous tx to confirm, then retry.",
      "nonce_mismatch"
    );
  }

  // 6. Contract or account not deployed
  if (/(contract not found|not deployed)/i.test(haystack)) {
    return buildResult(
      "Contract or wallet account not deployed on Starknet",
      "Deploy your Automation Wallet on Mainnet in the Wallet tab.",
      "not_deployed"
    );
  }

  // 7. Decoded Cairo revert words
  if (revertWords.length > 0) {
    const joined = revertWords.join("; ");
    return buildResult(
      `${callLabel ? `${callLabel}: ` : ""}${joined}`,
      undefined,
      slugify(joined)
    );
  }

  // 8. Structured RPC error code/message without decoded revert words
  if (rpcCode !== undefined || rpcMessage) {
    const msg = rpcMessage || "RPC error";
    const shortData = truncateDataSnippet(rpcData);
    return buildResult(
      `${callLabel ? `${callLabel}: ` : ""}${rpcCode !== undefined ? `RPC ${rpcCode}: ` : ""}${msg}${shortData ? ` (${shortData})` : ""}`,
      "Transient RPC or node error — retry in a moment or switch RPC in Strategy.",
      slugify(msg)
    );
  }

  // 9. Prevent leaking raw "RPC: starknet_call with params { ... }" dumps in summaries
  if (/^RPC:\s/i.test(sanitizedMessage)) {
    return buildResult(
      `${callLabel ? `${callLabel}: ` : ""}RPC call failed`,
      "Transient RPC or node error — retry in a moment or switch RPC in Strategy.",
      "rpc_call_failed"
    );
  }

  const concise =
    sanitizedMessage.length > 220
      ? sanitizedMessage.slice(0, 217) + "..."
      : sanitizedMessage || fallback;
  return buildResult(concise, undefined, slugify(concise.slice(0, 40)));
}

let errorSeq = 0;

export function createErrorLogEntry(
  action: string,
  err: unknown,
  fallback?: string,
  fatal = false
): ErrorLogEntry {
  errorSeq += 1;
  const parsed = parseError(err, action, fallback);
  return {
    id: `err-${Date.now()}-${errorSeq}`,
    timestamp: new Date().toISOString(),
    action,
    fatal,
    ...parsed,
  };
}

export function formatErrorReportMarkdown(
  entry: ErrorLogEntry | null,
  ctx: ReportContext,
  userNote?: string
): string {
  const lines: string[] = [
    "### LS Grinder Error Report",
    "",
  ];

  if (entry) {
    lines.push(`- **Summary:** ${entry.summary}`);
    if (entry.hint) lines.push(`- **Hint:** ${entry.hint}`);
    lines.push(`- **Action:** ${entry.action}`);
    lines.push(`- **Fingerprint:** \`${entry.fingerprint}\``);
    lines.push(`- **Timestamp:** ${entry.timestamp}`);
    if (entry.contract || entry.entrypoint) {
      lines.push(
        `- **Target:** \`${[entry.contract, entry.entrypoint].filter(Boolean).join(".")}\``
      );
    }
    if (entry.rpcCode !== undefined) {
      lines.push(`- **RPC Code:** \`${entry.rpcCode}\``);
    }
  } else {
    lines.push("- **Type:** Manual issue report");
    lines.push(`- **Timestamp:** ${new Date().toISOString()}`);
  }

  lines.push(`- **App Version:** \`${ctx.appVersion}\``);
  lines.push(`- **Active Tab:** ${ctx.activeTab}`);
  lines.push(`- **RPC Host:** \`${ctx.rpcHost}\``);
  lines.push(
    `- **Strategy:** ${ctx.mission} / ${ctx.dungeon} / ${ctx.parallelSeats} seats${ctx.useMockData ? " (mock mode)" : ""}`
  );
  lines.push(
    `- **Wallet:** ${ctx.walletConnected ? (ctx.burnerDeployed ? "connected (deployed)" : "connected (undeployed)") : "disconnected"} | ${ctx.strkBalance.toFixed(2)} STRK | ${ctx.dticketBalance.toFixed(2)} DTICKET | ${ctx.heldGamesCount} games | ${ctx.heldBeastsCount} beasts`
  );
  lines.push(`- **Runner Active:** ${ctx.runnerRunning ? "yes" : "no"}`);

  const trimmedNote = userNote?.trim();
  if (trimmedNote) {
    lines.push("", "**User Note:**", sanitizeText(trimmedNote));
  }

  if (entry?.raw) {
    lines.push("", "**Raw Details:**", "```text", sanitizeText(entry.raw), "```");
  }

  return lines.join("\n");
}

export interface SendReportResult {
  ok: boolean;
  error?: string;
}

export async function sendErrorReport(
  entry: ErrorLogEntry | null,
  context: ReportContext,
  userNote?: string
): Promise<SendReportResult> {
  const trimmedNote = userNote?.trim() ?? "";
  const payload = entry
    ? {
        action: entry.action,
        summary: entry.summary,
        hint: entry.hint,
        fingerprint: entry.fingerprint,
        raw: entry.raw,
        userNote: trimmedNote,
        context,
      }
    : {
        action: "Manual Report",
        summary: trimmedNote.slice(0, 220),
        fingerprint: "manual",
        userNote: trimmedNote,
        context,
      };

  try {
    const res = await fetch("/api/report-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; error?: string }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          (res.status === 404
            ? "Reporting endpoint unavailable in local dev — please use Copy Report."
            : "Could not send report — please use Copy Report."),
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Network error sending report — please use Copy Report.",
    };
  }
}
