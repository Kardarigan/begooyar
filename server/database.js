const fs = require("fs");
const { DatabaseSync } = require("node:sqlite");

class SqliteDatabase {
  constructor(filePath, seedPath) {
    this.filePath = filePath;
    this.db = new DatabaseSync(filePath);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.createTables();
    this.seed(seedPath);
  }

  // ============ SETUP METHODS ============

  createTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id        TEXT PRIMARY KEY,
        text      TEXT NOT NULL,
        author    TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        views     INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS replies (
        id        TEXT PRIMARY KEY,
        messageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        text      TEXT NOT NULL,
        author    TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);
      CREATE INDEX IF NOT EXISTS idx_replies_message ON replies(messageId);
    `);
  }

  // Load data from file
  seed(seedPath) {
    if (this.getMessageCount() > 0 || !fs.existsSync(seedPath)) return;

    const { messages = [] } = JSON.parse(fs.readFileSync(seedPath, "utf8"));

    const addMessage = this.db.prepare(
      "INSERT OR IGNORE INTO messages (id, text, author, timestamp, views) VALUES (?, ?, ?, ?, ?)",
    );
    const addReply = this.db.prepare(
      "INSERT OR IGNORE INTO replies (id, messageId, text, author, timestamp) VALUES (?, ?, ?, ?, ?)",
    );

    this.db.exec("BEGIN");
    try {
      messages.forEach((msg) => {
        addMessage.run(
          msg.id,
          msg.text,
          msg.author,
          msg.timestamp,
          msg.views || 0,
        );

        (msg.replies || []).forEach((reply) => {
          addReply.run(
            reply.id,
            msg.id,
            reply.text,
            reply.author,
            reply.timestamp,
          );
        });
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  // Attach replies to each message
  withReplies(messages) {
    const getReplies = this.db.prepare(
      "SELECT id, text, author, timestamp FROM replies WHERE messageId = ? ORDER BY timestamp, rowid",
    );

    return messages.map((msg) => ({
      ...msg,
      replies: getReplies.all(msg.id),
    }));
  }

  // ============ QUERY METHODS ============

  // Get messages with pagination (newst first)
  getMessages(offset = 0, limit = 20) {
    const rows = this.db
      .prepare(
        "SELECT * FROM messages ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?",
      )
      .all(limit, offset);

    return this.withReplies(rows);
  }

  // Search messages
  searchMessages(query, offset = 0, limit = 20) {
    const searchTerm = `%${query.replace(/[\\%_]/g, "\\$&")}%`;

    // Sort by newest first
    const rows = this.db
      .prepare(
        `SELECT * FROM messages
         WHERE text LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\'
         ORDER BY timestamp DESC, id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(searchTerm, searchTerm, limit, offset);

    return this.withReplies(rows);
  }

  // Get messages by date
  getMessagesByDate(dateStr, offset = 0, limit = 50) {
    // Sort by newest first
    const rows = this.db
      .prepare(
        `SELECT * FROM messages
         WHERE timestamp >= ? AND timestamp < ?
         ORDER BY timestamp DESC, id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(`${dateStr}T`, `${dateStr}U`, limit, offset);

    return this.withReplies(rows);
  }

  // ============ MUTATION METHODS ============

  // Insert a new message
  insertMessage(message) {
    const newMessage = {
      ...message,
      replies: [],
      views: 0,
      timestamp: message.timestamp || new Date().toISOString(),
    };

    this.db
      .prepare(
        "INSERT INTO messages (id, text, author, timestamp) VALUES (?, ?, ?, ?)",
      )
      .run(
        newMessage.id,
        newMessage.text,
        newMessage.author,
        newMessage.timestamp,
      );

    return newMessage;
  }

  // Insert a reply to a message
  insertReply(messageId, reply) {
    const message = this.db
      .prepare("SELECT id FROM messages WHERE id = ?")
      .get(messageId);
    if (!message) return null;

    const newReply = {
      ...reply,
      timestamp: reply.timestamp || new Date().toISOString(),
    };

    this.db
      .prepare(
        "INSERT INTO replies (id, messageId, text, author, timestamp) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        newReply.id,
        messageId,
        newReply.text,
        newReply.author,
        newReply.timestamp,
      );

    return newReply;
  }

  // Increament view count
  incrementViews(messageId) {
    const result = this.db
      .prepare("UPDATE messages SET views = views + 1 WHERE id = ?")
      .run(messageId);

    return result.changes > 0;
  }

  // ============ UTILITY METHODS ============

  // Get total message count
  getMessageCount() {
    return this.db.prepare("SELECT COUNT(*) AS total FROM messages").get()
      .total;
  }

  // Get statistics
  getStats() {
    return {
      ...this.db
        .prepare(
          `SELECT
             COUNT(*) AS totalMessages,
             COALESCE(SUM(views), 0) AS totalViews,
             COUNT(DISTINCT author) AS uniqueAuthors,
             (SELECT COUNT(*) FROM replies) AS totalReplies
           FROM messages`,
        )
        .get(),
    };
  }

  // Get database size
  getSize() {
    try {
      const stats = fs.statSync(this.filePath);
      return stats.size;
    } catch {
      return 0;
    }
  }

  close() {
    this.db.close();
  }
}

module.exports = SqliteDatabase;
