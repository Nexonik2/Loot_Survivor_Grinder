interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  end: () => void;
}

interface ReportBody {
  action?: unknown;
  summary?: unknown;
  hint?: unknown;
  fingerprint?: unknown;
  raw?: unknown;
  userNote?: unknown;
  context?: unknown;
}

const MAX_BODY_BYTES = 16_000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

const ipHits = new Map<string, number[]>();

function getEnv(name: string): string | undefined {
  const proc = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  return proc?.env?.[name];
}

function scrubSecrets(text: string): string {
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

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 3)) + "...";
}

function asCleanString(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return clip(scrubSecrets(value.trim()), max);
}

function getHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? "";
  return raw ?? "";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipHits.get(ip) ?? []).filter((t) => t > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  // Periodically prune stale IP entries to keep memory bounded
  if (ipHits.size > 500) {
    for (const [k, times] of ipHits) {
      const alive = times.filter((t) => t > cutoff);
      if (alive.length === 0) ipHits.delete(k);
      else ipHits.set(k, alive);
    }
  }
  return true;
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(405).json({ ok: false, error: "Method not allowed." });
    return;
  }

  const allowedOriginsRaw = getEnv("REPORT_ALLOWED_ORIGINS");
  if (allowedOriginsRaw) {
    const allowed = allowedOriginsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = getHeader(req.headers, "origin").trim();
    if (allowed.length > 0 && (!origin || !allowed.includes(origin))) {
      res.status(403).json({ ok: false, error: "Origin not allowed." });
      return;
    }
  }

  const forwarded = getHeader(req.headers, "x-forwarded-for");
  const clientIp = forwarded.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      ok: false,
      error: "Too many reports sent recently. Please wait a few minutes or use Copy Report.",
    });
    return;
  }

  let body: ReportBody;
  if (typeof req.body === "string") {
    if (req.body.length > MAX_BODY_BYTES) {
      res.status(413).json({ ok: false, error: "Report payload is too large." });
      return;
    }
    try {
      body = JSON.parse(req.body) as ReportBody;
    } catch {
      res.status(400).json({ ok: false, error: "Invalid JSON body." });
      return;
    }
  } else if (req.body && typeof req.body === "object") {
    const serialized = JSON.stringify(req.body);
    if (serialized.length > MAX_BODY_BYTES) {
      res.status(413).json({ ok: false, error: "Report payload is too large." });
      return;
    }
    body = req.body as ReportBody;
  } else {
    res.status(400).json({ ok: false, error: "Missing report payload." });
    return;
  }

  const action = asCleanString(body.action, 80);
  const summary = asCleanString(body.summary, 300);
  if (!action || !summary) {
    res.status(400).json({
      ok: false,
      error: "Report requires both action and summary fields.",
    });
    return;
  }

  const hint = asCleanString(body.hint, 240);
  const fingerprint = asCleanString(body.fingerprint, 120) || "manual";
  const raw = asCleanString(body.raw, 3500);
  const userNote = asCleanString(body.userNote, 500);

  const ctx =
    body.context && typeof body.context === "object"
      ? (body.context as Record<string, unknown>)
      : {};
  const appVersion = asCleanString(ctx.appVersion, 32) || "unknown";
  const activeTab = asCleanString(ctx.activeTab, 32) || "unknown";
  const rpcHost = asCleanString(ctx.rpcHost, 120) || "unknown";
  const mission = asCleanString(ctx.mission, 32) || "unknown";
  const dungeon = asCleanString(ctx.dungeon, 32) || "unknown";
  const parallelSeats =
    typeof ctx.parallelSeats === "number" ? ctx.parallelSeats : 0;
  const walletConnected = Boolean(ctx.walletConnected);
  const burnerDeployed = Boolean(ctx.burnerDeployed);
  const strkBalance =
    typeof ctx.strkBalance === "number" ? ctx.strkBalance.toFixed(2) : "?";
  const dticketBalance =
    typeof ctx.dticketBalance === "number" ? ctx.dticketBalance.toFixed(2) : "?";
  const heldGamesCount =
    typeof ctx.heldGamesCount === "number" ? ctx.heldGamesCount : 0;
  const heldBeastsCount =
    typeof ctx.heldBeastsCount === "number" ? ctx.heldBeastsCount : 0;
  const runnerRunning = Boolean(ctx.runnerRunning);
  const useMockData = Boolean(ctx.useMockData);

  const walletLine = `${
    walletConnected
      ? burnerDeployed
        ? "connected (deployed)"
        : "connected (undeployed)"
      : "disconnected"
  } | ${strkBalance} STRK | ${dticketBalance} DTICKET | ${heldGamesCount} games | ${heldBeastsCount} beasts`;

  const discordWebhook = getEnv("DISCORD_ERROR_WEBHOOK_URL")?.trim();
  const tgToken = getEnv("TELEGRAM_BOT_TOKEN")?.trim();
  const tgChatId = getEnv("TELEGRAM_CHAT_ID")?.trim();

  if (!discordWebhook && !(tgToken && tgChatId)) {
    res.status(503).json({
      ok: false,
      error: "Webhook not configured yet — please use Copy Report.",
    });
    return;
  }

  try {
    if (discordWebhook) {
      const fields: { name: string; value: string; inline?: boolean }[] = [
        { name: "Fingerprint", value: `\`${fingerprint}\``, inline: true },
        { name: "App Version", value: `\`${appVersion}\``, inline: true },
        { name: "RPC Host", value: `\`${rpcHost}\``, inline: true },
        {
          name: "Mode / Seats",
          value: `${mission} / ${dungeon} / ${parallelSeats} seats${useMockData ? " (mock)" : ""} · Tab: ${activeTab}${runnerRunning ? " · Runner ON" : ""}`,
          inline: false,
        },
        { name: "Wallet", value: clip(walletLine, 1024), inline: false },
      ];
      if (hint) {
        fields.push({ name: "Hint", value: clip(hint, 1024), inline: false });
      }
      if (userNote) {
        fields.push({
          name: "User Note",
          value: clip(userNote, 1024),
          inline: false,
        });
      }
      if (raw) {
        const fenced = `\`\`\`text\n${clip(raw.replace(/```/g, "'''"), 990)}\n\`\`\``;
        fields.push({
          name: "Raw Details",
          value: clip(fenced, 1024),
          inline: false,
        });
      }

      const upstream = await fetch(discordWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          embeds: [
            {
              color: 0xff4d4d,
              title: clip(`[LS Grinder] ${action}: ${summary}`, 256),
              fields,
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      });
      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        console.error(
          "[report-error] Discord upstream failed:",
          upstream.status,
          clip(scrubSecrets(errText), 300)
        );
        res.status(502).json({
          ok: false,
          error: "Failed to deliver report — please use Copy Report.",
        });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    const lines = [
      `[LS Grinder] ${action}: ${summary}`,
      `Fingerprint: ${fingerprint}`,
      `App Version: ${appVersion} | Tab: ${activeTab} | RPC: ${rpcHost}`,
      `Mode: ${mission} / ${dungeon} / ${parallelSeats} seats${useMockData ? " (mock)" : ""} | Runner: ${runnerRunning ? "ON" : "OFF"}`,
      `Wallet: ${walletLine}`,
    ];
    if (hint) lines.push(`Hint: ${hint}`);
    if (userNote) lines.push(`Note: ${userNote}`);
    if (raw) lines.push(`Raw:\n${clip(raw, 1800)}`);

    const upstream = await fetch(
      `https://api.telegram.org/bot${tgToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: clip(lines.join("\n"), 4000),
          disable_web_page_preview: true,
        }),
      }
    );
    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      console.error(
        "[report-error] Telegram upstream failed:",
        upstream.status,
        clip(scrubSecrets(errText), 300)
      );
      res.status(502).json({
        ok: false,
        error: "Failed to deliver report — please use Copy Report.",
      });
      return;
    }
    res.status(200).json({ ok: true });
  } catch {
    res.status(502).json({
      ok: false,
      error: "Failed to deliver report — please use Copy Report.",
    });
  }
}
