'use strict';

const DAY = 24 * 60 * 60 * 1000;

// Хранилище сессий express-session в таблице sessions той же базы SQLite.
module.exports = function createStore(session) {
  class SqliteStore extends session.Store {
    constructor(db) {
      super();
      this.getStmt = db.prepare('SELECT sess FROM sessions WHERE sid = ? AND expires > ?');
      this.setStmt = db.prepare(`
        INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
      `);
      this.touchStmt = db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
      this.destroyStmt = db.prepare('DELETE FROM sessions WHERE sid = ?');
      const cleanupStmt = db.prepare('DELETE FROM sessions WHERE expires <= ?');
      setInterval(() => cleanupStmt.run(Date.now()), 15 * 60 * 1000).unref();
    }

    static expiresOf(sess) {
      return sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + DAY;
    }

    get(sid, callback) {
      try {
        const row = this.getStmt.get(sid, Date.now());
        callback(null, row ? JSON.parse(row.sess) : null);
      } catch (error) {
        callback(error);
      }
    }

    set(sid, sess, callback) {
      try {
        this.setStmt.run(sid, JSON.stringify(sess), SqliteStore.expiresOf(sess));
        callback && callback(null);
      } catch (error) {
        callback && callback(error);
      }
    }

    touch(sid, sess, callback) {
      try {
        this.touchStmt.run(SqliteStore.expiresOf(sess), sid);
        callback && callback(null);
      } catch (error) {
        callback && callback(error);
      }
    }

    destroy(sid, callback) {
      try {
        this.destroyStmt.run(sid);
        callback && callback(null);
      } catch (error) {
        callback && callback(error);
      }
    }
  }

  return SqliteStore;
};
