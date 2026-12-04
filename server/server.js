// server.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const SqliteDatabase = require("./database");

// ============ CONFIG ============
const PORT = process.env.PORT || 8000;
const SEED_FILE = path.join(__dirname, "messages.json");
const FORBIDDEN_FILE = path.join(__dirname, "forbidden.json");
const PUBLIC_DIR = path.join(__dirname, "../public");
const MAX_BODY_SIZE = 16 * 1024;
const ADMIN_KEY = process.env.ADMIN_KEY || "";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// Initialize database
const db = new SqliteDatabase(SEED_FILE);

// Rate limiting
const rateLimit = new Map();
const RATE_LIMIT_WINDOW = 3000;

// ============ MODERATION ============

// Forbidden words censorship (keep your existing functions)
function readForbiddenWords() {
  try {
    const data = fs.readFileSync(FORBIDDEN_FILE, "utf8");
    return JSON.parse(data).words || [];
  } catch (error) {
    return [];
  }
}

function normalizeWord(str) {
  return str.replace(/[\p{P}\p{S}]+/gu, "").toLowerCase();
}

function mask(clean) {
  const visibleCount = Math.max(2, Math.ceil(clean.length * 0.4));
  const hidden = Math.max(0, clean.length - visibleCount);
  return clean.slice(0, visibleCount) + "*".repeat(hidden);
}

function censorText(text) {
  const forbidden = readForbiddenWords().map((w) => normalizeWord(w));

  return text.replace(/[\p{L}\p{N}\p{P}\p{S}]+/gu, (chunk) => {
    const cleaned = normalizeWord(chunk);
    if (!cleaned) return chunk;
    if (forbidden.includes(cleaned)) {
      return mask(cleaned);
    }
    return chunk;
  });
}

function cleanInput(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>?/gm, "").trim();
}

function checkRateLimit(ip) {
  const now = Date.now();
  const lastRequest = rateLimit.get(ip);
  if (lastRequest && now - lastRequest < RATE_LIMIT_WINDOW) {
    return false;
  }
  rateLimit.set(ip, now);
  return true;
}

function cleanRateLimit() {
  const now = Date.now();
  for (const [ip, time] of rateLimit.entries()) {
    if (now - time > RATE_LIMIT_WINDOW * 10) {
      rateLimit.delete(ip);
    }
  }
}

setInterval(cleanRateLimit, RATE_LIMIT_WINDOW).unref();

function hash(value) {
  return crypto.createHash("sha256").update(value).digest();
}

function isAdmin(req) {
  const key = (req.headers.authorization || "").replace(/^Bearer /, "");
  return ADMIN_KEY !== "" && crypto.timingSafeEqual(hash(key), hash(ADMIN_KEY));
}

// ============ HTTP HELPERS ============

function getClientIP(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (process.env.VERCEL && forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress;
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    // Vercel parses the body before the handler runs
    if (req.body !== undefined) {
      resolve(req.body || {});
      return;
    }

    const chunks = [];
    let size = 0;

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY_SIZE) chunks.push(chunk);
    });

    req.on("end", () => {
      if (size > MAX_BODY_SIZE) {
        reject(new Error("Body too large"));
        return;
      }

      try {
        const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(data || {});
      } catch (error) {
        reject(error);
      }
    });

    req.on("error", reject);
  });
}

// The admin also gets report counts
async function sendMessages(req, res, messages) {
  const payload = isAdmin(req) ? await db.attachReports(messages) : messages;
  sendJson(res, 200, payload);
}

function getPagination(params) {
  const offset = parseInt(params.get("offset"), 10) || 0;
  const limit = parseInt(params.get("limit"), 10) || 20;

  return {
    offset: Math.max(0, offset),
    limit: Math.min(Math.max(1, limit), 50),
  };
}

function createId() {
  return Date.now().toString() + crypto.randomBytes(5).toString("hex");
}

// Static file server
function serveFile(res, pathname) {
  const isPage = pathname === "/" || pathname === "/admin";
  const requested = isPage ? "/index.html" : pathname;
  const filePath = path.join(PUBLIC_DIR, requested);
  const contentType = CONTENT_TYPES[path.extname(filePath)];

  if (!filePath.startsWith(PUBLIC_DIR + path.sep) || !contentType) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("File not found");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("File not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": contentType.startsWith("font/")
        ? "public, max-age=86400"
        : "no-cache",
    });
    res.end(data);
  });
}

// ============ ROUTER ============

async function handleRequest(req, res) {
  const clientIP = getClientIP(req);

  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(200);
    res.end();
    return;
  }

  try {
    const { pathname, searchParams } = new URL(`http://localhost${req.url}`);
    const route = `${req.method} ${pathname}`;

    // Serve static files
    if (!pathname.startsWith("/api/")) {
      serveFile(res, pathname);
      return;
    }

    await db.init();

    // API endpoints
    if (route === "GET /api/messages") {
      await handleGetMessages(req, res, searchParams);
    } else if (route === "GET /api/message") {
      const id = searchParams.get("id") || "";
      await sendMessages(req, res, await db.getMessage(id));
    } else if (route === "POST /api/report") {
      await handleReport(req, res, clientIP);
    } else if (pathname.startsWith("/api/admin/")) {
      await handleAdmin(req, res, route, searchParams, clientIP);
    } else if (route === "POST /api/message") {
      await handlePostMessage(req, res, clientIP);
    } else if (route === "POST /api/reply") {
      await handlePostReply(req, res, clientIP);
    } else if (route === "GET /api/search") {
      await handleSearch(req, res, searchParams);
    } else if (route === "GET /api/date") {
      await handleDateFilter(req, res, searchParams);
    } else if (route === "POST /api/view") {
      await handleIncrementView(req, res);
    } else if (route === "GET /api/stats") {
      sendJson(res, 200, await db.getStats());
    } else {
      sendJson(res, 404, { error: "Not found" });
    }
  } catch (error) {
    console.error("Request error:", error);
    sendJson(res, 500, { error: "یه مشکلی پیش اومد" });
  }
}

// Create server
const server = http.createServer(handleRequest);

// ============ API HANDLERS ============

// API Handlers
async function handleGetMessages(req, res, params) {
  const { offset, limit } = getPagination(params);
  await sendMessages(req, res, await db.getMessages(offset, limit));
}

async function handlePostMessage(req, res, clientIP) {
  let postData;
  try {
    postData = await readJsonBody(req);
  } catch (error) {
    sendJson(res, 400, { error: "Invalid JSON" });
    return;
  }

  // Validation
  const text = cleanInput(postData.text);
  const author = cleanInput(postData.author).slice(0, 50);

  if (!text) {
    sendJson(res, 400, { error: "Message text required" });
    return;
  }

  if (text.length > 1000) {
    sendJson(res, 400, { error: "پیامت طولانیه (حداکثر 1000 کاراکتر)" });
    return;
  }

  if (!checkRateLimit(clientIP)) {
    sendJson(res, 429, { error: "یکم صبر کن." });
    return;
  }

  const newMessage = await db.insertMessage({
    id: createId(),
    text: censorText(text),
    author: censorText(author) || "ناشناس",
    timestamp: new Date().toISOString(),
  });

  sendJson(res, 201, newMessage);
}

async function handlePostReply(req, res, clientIP) {
  let replyData;
  try {
    replyData = await readJsonBody(req);
  } catch (error) {
    sendJson(res, 400, { error: "Invalid request" });
    return;
  }

  const text = cleanInput(replyData.text);
  const author = cleanInput(replyData.author).slice(0, 30);

  if (typeof replyData.messageId !== "string" || !text) {
    sendJson(res, 400, { error: "متن پاسخ الزامی است" });
    return;
  }

  if (text.length > 400) {
    sendJson(res, 400, { error: "پاسخ خیلی طولانیه" });
    return;
  }

  if (!checkRateLimit(clientIP)) {
    sendJson(res, 429, { error: "یکم صبر کن مگه رباتی؟" });
    return;
  }

  const newReply = await db.insertReply(replyData.messageId, {
    id: createId(),
    text: censorText(text),
    author: censorText(author) || "ناشناس",
    timestamp: new Date().toISOString(),
  });

  if (!newReply) {
    sendJson(res, 404, { error: "پیام پیدا نشد" });
    return;
  }

  sendJson(res, 201, newReply);
}

async function handleSearch(req, res, params) {
  const query = (params.get("q") || "").trim();
  const { offset, limit } = getPagination(params);

  if (!query) {
    sendJson(res, 400, { error: "Search query is required" });
    return;
  }

  await sendMessages(req, res, await db.searchMessages(query, offset, limit));
}

async function handleDateFilter(req, res, params) {
  // The browser sends where the chosen day starts and ends
  const from = new Date(params.get("from") || "");
  const to = new Date(params.get("to") || "");
  const { offset, limit } = getPagination(params);

  if (isNaN(from) || isNaN(to)) {
    sendJson(res, 400, { error: "Date is required" });
    return;
  }

  const messages = await db.getMessagesByDate(
    from.toISOString(),
    to.toISOString(),
    offset,
    limit
  );

  await sendMessages(req, res, messages);
}

async function handleIncrementView(req, res) {
  try {
    const { id } = await readJsonBody(req);
    if (typeof id !== "string") throw new Error("Invalid id");

    const found = await db.incrementViews(id);
    res.writeHead(found ? 200 : 404);
    res.end();
  } catch (error) {
    res.writeHead(400);
    res.end();
  }
}

// ============ MODERATION HANDLERS ============

async function readId(req) {
  try {
    const { id } = await readJsonBody(req);
    return typeof id === "string" ? id : "";
  } catch (error) {
    return "";
  }
}

async function handleReport(req, res, clientIP) {
  const id = await readId(req);

  if (!checkRateLimit(`report:${clientIP}`)) {
    sendJson(res, 429, { error: "یکم صبر کن." });
    return;
  }

  const reporter = hash(`${ADMIN_KEY}:${clientIP}`).toString("hex");

  if (!(await db.addReport(id, reporter))) {
    sendJson(res, 404, { error: "پیام پیدا نشد" });
    return;
  }

  sendJson(res, 201, { ok: true });
}

async function handleAdmin(req, res, route, params, clientIP) {
  if (!isAdmin(req)) {
    const allowed = checkRateLimit(`admin:${clientIP}`);
    sendJson(res, allowed ? 401 : 429, { error: "Unauthorized" });
    return;
  }

  if (route === "GET /api/admin/check") {
    sendJson(res, 200, { ok: true });
  } else if (route === "GET /api/admin/reported") {
    const { offset, limit } = getPagination(params);
    const messages = await db.getReportedMessages(offset, limit);
    await sendMessages(req, res, messages);
  } else if (route === "POST /api/admin/delete") {
    const deleted = await db.deleteItem(await readId(req));
    sendJson(res, deleted ? 200 : 404, { ok: deleted });
  } else if (route === "POST /api/admin/dismiss") {
    await db.dismissReports(await readId(req));
    sendJson(res, 200, { ok: true });
  } else if (route === "POST /api/admin/pin") {
    const { id, pinned } = await readJsonBody(req);
    await db.setPinned(String(id), Boolean(pinned));
    sendJson(res, 200, { ok: true });
  } else {
    sendJson(res, 404, { error: "Not found" });
  }
}

// ============ LIFECYCLE ============

function startServer() {
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is already in use. Try another PORT.`);
      process.exit(1);
    }
    throw error;
  });

  // Start server
  server.listen(PORT, async () => {
    console.log(`♥ Server running at http://localhost:${PORT}`);
    console.log(`♦ Database: ${db.url}`);
    try {
      console.log(`♣ Messages loaded: ${await db.getMessageCount()}`);
      console.log(`♠ Database size: ${(db.getSize() / 1024).toFixed(2)} KB`);
    } catch (error) {
      console.error("Database error:", error);
    }
  });

  // Graceful shutdown
  function shutdown() {
    console.log("\nShutting down gracefully...");
    server.close(() => {
      db.close();
      console.log("Server closed");
      process.exit(0);
    });
    server.closeAllConnections();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) startServer();

module.exports = handleRequest;
