const fs = require("fs");
const path = require("path");
const { createClient } = require("@libsql/client");

const LOCAL_FILE = path.join(__dirname, "begooyar.db");

class SqliteDatabase {
  constructor(seedPath) {
    this.seedPath = seedPath;
    this.url = process.env.TURSO_DATABASE_URL || `file:${LOCAL_FILE}`;
    this.client = null;
    this.ready = null;
  }

  // ============ SETUP METHODS ============

  // Connect once and reuse the same promise
  init() {
    if (!this.ready) {
      this.ready = this.connect().catch((error) => {
        this.ready = null;
        throw error;
      });
    }
    return this.ready;
  }

  async connect() {
    if (process.env.VERCEL && !process.env.TURSO_DATABASE_URL) {
      throw new Error("TURSO_DATABASE_URL is not set");
    }

    this.client = createClient({
      url: this.url,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });

    await this.createTables();
    await this.seed();
  }

  async createTables() {
    await this.client.batch(
      [
        `CREATE TABLE IF NOT EXISTS messages (
          id        TEXT PRIMARY KEY,
          text      TEXT NOT NULL,
          author    TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          views     INTEGER NOT NULL DEFAULT 0
        )`,
        `CREATE TABLE IF NOT EXISTS replies (
          id        TEXT PRIMARY KEY,
          messageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
          text      TEXT NOT NULL,
          author    TEXT NOT NULL,
          timestamp TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS reports (
          itemId    TEXT NOT NULL,
          reporter  TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          PRIMARY KEY (itemId, reporter)
        )`,
        "CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp)",
        "CREATE INDEX IF NOT EXISTS idx_replies_message ON replies(messageId)",
      ],
      "write"
    );
  }

  // Load data from file
  async seed() {
    if ((await this.countMessages()) > 0 || !fs.existsSync(this.seedPath)) {
      return;
    }

    const { messages = [] } = JSON.parse(
      fs.readFileSync(this.seedPath, "utf8")
    );

    const statements = [];

    messages.forEach((msg) => {
      statements.push({
        sql: "INSERT OR IGNORE INTO messages (id, text, author, timestamp, views) VALUES (?, ?, ?, ?, ?)",
        args: [msg.id, msg.text, msg.author, msg.timestamp, msg.views || 0],
      });

      (msg.replies || []).forEach((reply) => {
        statements.push({
          sql: "INSERT OR IGNORE INTO replies (id, messageId, text, author, timestamp) VALUES (?, ?, ?, ?, ?)",
          args: [reply.id, msg.id, reply.text, reply.author, reply.timestamp],
        });
      });
    });

    if (statements.length > 0) {
      await this.client.batch(statements, "write");
    }
  }

  async countMessages() {
    const result = await this.client.execute(
      "SELECT COUNT(*) AS total FROM messages"
    );
    return result.rows[0].total;
  }

  async query(sql, args = []) {
    await this.init();
    return this.client.execute({ sql, args });
  }

  // Attach replies to each message
  async withReplies(messages) {
    if (messages.length === 0) return [];

    const placeholders = messages.map(() => "?").join(", ");
    const { rows } = await this.query(
      `SELECT id, messageId, text, author, timestamp FROM replies
       WHERE messageId IN (${placeholders})
       ORDER BY timestamp, rowid`,
      messages.map((msg) => msg.id)
    );

    return messages.map((msg) => ({
      ...msg,
      replies: rows
        .filter((reply) => reply.messageId === msg.id)
        .map(({ id, text, author, timestamp }) => ({
          id,
          text,
          author,
          timestamp,
        })),
    }));
  }

  // ============ QUERY METHODS ============

  // Get messages with pagination (newst first)
  async getMessages(offset = 0, limit = 20) {
    const { rows } = await this.query(
      "SELECT * FROM messages ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?",
      [limit, offset]
    );

    return this.withReplies(rows);
  }

  // Get a single message
  async getMessage(id) {
    const { rows } = await this.query("SELECT * FROM messages WHERE id = ?", [
      id,
    ]);

    return this.withReplies(rows);
  }

  // Search messages
  async searchMessages(query, offset = 0, limit = 20) {
    const searchTerm = `%${query.replace(/[\\%_]/g, "\\$&")}%`;

    // Sort by newest first
    const { rows } = await this.query(
      `SELECT * FROM messages
       WHERE text LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\'
       ORDER BY timestamp DESC, id DESC
       LIMIT ? OFFSET ?`,
      [searchTerm, searchTerm, limit, offset]
    );

    return this.withReplies(rows);
  }

  // Get messages by date
  async getMessagesByDate(from, to, offset = 0, limit = 50) {
    // Sort by newest first
    const { rows } = await this.query(
      `SELECT * FROM messages
       WHERE timestamp >= ? AND timestamp < ?
       ORDER BY timestamp DESC, id DESC
       LIMIT ? OFFSET ?`,
      [from, to, limit, offset]
    );

    return this.withReplies(rows);
  }

  // ============ MUTATION METHODS ============

  // Insert a new message
  async insertMessage(message) {
    const newMessage = {
      ...message,
      replies: [],
      views: 0,
      timestamp: message.timestamp || new Date().toISOString(),
    };

    await this.query(
      "INSERT INTO messages (id, text, author, timestamp) VALUES (?, ?, ?, ?)",
      [newMessage.id, newMessage.text, newMessage.author, newMessage.timestamp]
    );

    return newMessage;
  }

  // Insert a reply to a message
  async insertReply(messageId, reply) {
    const { rows } = await this.query("SELECT id FROM messages WHERE id = ?", [
      messageId,
    ]);
    if (rows.length === 0) return null;

    const newReply = {
      ...reply,
      timestamp: reply.timestamp || new Date().toISOString(),
    };

    await this.query(
      "INSERT INTO replies (id, messageId, text, author, timestamp) VALUES (?, ?, ?, ?, ?)",
      [
        newReply.id,
        messageId,
        newReply.text,
        newReply.author,
        newReply.timestamp,
      ]
    );

    return newReply;
  }

  // Increament view count
  async incrementViews(messageId) {
    const result = await this.query(
      "UPDATE messages SET views = views + 1 WHERE id = ?",
      [messageId]
    );

    return result.rowsAffected > 0;
  }

  // ============ MODERATION METHODS ============

  // Save one report per visitor
  async addReport(itemId, reporter) {
    const { rows } = await this.query(
      "SELECT id FROM messages WHERE id = ? UNION SELECT id FROM replies WHERE id = ?",
      [itemId, itemId]
    );
    if (rows.length === 0) return false;

    await this.query(
      "INSERT OR IGNORE INTO reports (itemId, reporter, timestamp) VALUES (?, ?, ?)",
      [itemId, reporter, new Date().toISOString()]
    );

    return true;
  }

  // Most reported first
  async getReports() {
    const { rows } = await this.query(
      `SELECT items.id, items.type, items.text, items.author,
              COUNT(*) AS total
       FROM reports
       JOIN (
         SELECT id, 'message' AS type, text, author FROM messages
         UNION ALL
         SELECT id, 'reply' AS type, text, author FROM replies
       ) AS items ON items.id = reports.itemId
       GROUP BY items.id, items.type, items.text, items.author
       ORDER BY total DESC, MAX(reports.timestamp) DESC
       LIMIT 100`
    );

    return rows;
  }

  async dismissReports(itemId) {
    await this.query("DELETE FROM reports WHERE itemId = ?", [itemId]);
  }

  // Delete a message with its replies, or a single reply
  async deleteItem(id) {
    await this.init();
    const results = await this.client.batch(
      [
        {
          sql: "DELETE FROM reports WHERE itemId = ? OR itemId IN (SELECT id FROM replies WHERE messageId = ?)",
          args: [id, id],
        },
        {
          sql: "DELETE FROM replies WHERE id = ? OR messageId = ?",
          args: [id, id],
        },
        { sql: "DELETE FROM messages WHERE id = ?", args: [id] },
      ],
      "write"
    );

    return results[1].rowsAffected + results[2].rowsAffected > 0;
  }

  // ============ UTILITY METHODS ============

  // Get total message count
  async getMessageCount() {
    await this.init();
    return this.countMessages();
  }

  // Get statistics
  async getStats() {
    const { rows } = await this.query(
      `SELECT
         COUNT(*) AS totalMessages,
         COALESCE(SUM(views), 0) AS totalViews,
         COUNT(DISTINCT author) AS uniqueAuthors,
         (SELECT COUNT(*) FROM replies) AS totalReplies
       FROM messages`
    );

    return rows[0];
  }

  // Get database size
  getSize() {
    try {
      const stats = fs.statSync(LOCAL_FILE);
      return stats.size;
    } catch {
      return 0;
    }
  }

  close() {
    if (this.client) this.client.close();
  }
}

module.exports = SqliteDatabase;
