import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { normalizeChangeset, normalizePage, SEED_PAGE_ID, seedPage, type Changeset, type Page } from '../shared';

export const DEFAULT_DB_PATH = './data/site-studio.db';

/** Opens (creating if needed) the database and its tables. Pass ':memory:' in tests. */
export function openDb(dbPath: string = process.env.DB_PATH || DEFAULT_DB_PATH): DatabaseSync {
  if (dbPath !== ':memory:') mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      doc_json TEXT NOT NULL,
      version INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS changesets (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending_confirmations (
      page_id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      section_ids_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS applied_changeset_ids (
      id TEXT PRIMARY KEY,
      changeset_id TEXT NOT NULL
    );
  `);
  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) AS n FROM pages').get() as { n: number };
  if (row.n === 0) {
    const page = seedPage();
    db.prepare('INSERT INTO pages (id, doc_json, version) VALUES (?, ?, ?)').run(page.id, JSON.stringify(page), page.version);
  }
}

/** Wipes everything and reseeds Maple Street Bakery. */
export function resetDb(db: DatabaseSync): void {
  db.exec('DELETE FROM pages; DELETE FROM changesets; DELETE FROM chat_messages; DELETE FROM applied_changeset_ids; DELETE FROM pending_confirmations;');
  seedIfEmpty(db);
}

export type ChatRole = 'user' | 'assistant';

/** Stored in chat_messages.content_json. */
export interface ChatContent {
  /** What the person sees (for assistant: the summary, without the nudge). */
  text: string;
  /** Trailing "fill in the price" style hint; cleared when the change is undone. */
  nudge?: string;
  blanked?: { kind: string; where: string; section: string }[];
  changesetId?: string;
  /** Example prompts offered as chips (the demo-mode fallback reply). */
  suggestions?: string[];
  /** An undo_changeset got a 409 on this id (used by the force rule). */
  undoConflict?: { id: string };
  error?: string;
}

export interface ChatMessage extends ChatContent {
  id: string;
  role: ChatRole;
  createdAt: string;
}

/** A destructive batch the server asked the owner to confirm. Valid for the next user turn only. */
export interface PendingConfirmation {
  /** The assistant message that asked; the owner's reply must come right after it. */
  messageId: string;
  /** The sections the held-back batch would remove. */
  sectionIds: string[];
}

/** Thin typed wrapper over the three tables. All methods are synchronous. */
export class Store {
  readonly pageId = SEED_PAGE_ID;

  constructor(readonly db: DatabaseSync) {}

  getPage(): Page {
    const row = this.db.prepare('SELECT doc_json FROM pages WHERE id = ?').get(this.pageId) as { doc_json: string } | undefined;
    if (!row) throw new Error('Page not found; database is not seeded');
    return normalizePage(JSON.parse(row.doc_json) as Page);
  }

  /** Atomically writes the new page and records the changeset (and idempotency key, if any). */
  commit(page: Page, changeset: Changeset, appliedKey?: string): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('UPDATE pages SET doc_json = ?, version = ? WHERE id = ?').run(JSON.stringify(page), page.version, page.id);
      this.db
        .prepare('INSERT INTO changesets (id, page_id, version, json, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(changeset.id, changeset.pageId, page.version, JSON.stringify(changeset), changeset.createdAt);
      if (appliedKey) this.db.prepare('INSERT INTO applied_changeset_ids (id, changeset_id) VALUES (?, ?)').run(appliedKey, changeset.id);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getChangeset(id: string): Changeset | undefined {
    const row = this.db.prepare('SELECT json FROM changesets WHERE id = ?').get(id) as { json: string } | undefined;
    return row && normalizeChangeset(JSON.parse(row.json) as Changeset);
  }

  /** The changeset previously stored for this client idempotency key, if any. */
  getByAppliedKey(key: string): Changeset | undefined {
    const row = this.db.prepare('SELECT changeset_id FROM applied_changeset_ids WHERE id = ?').get(key) as
      | { changeset_id: string }
      | undefined;
    return row && this.getChangeset(row.changeset_id);
  }

  /** Newest first. */
  listChangesets(limit = 500): Changeset[] {
    const rows = this.db.prepare('SELECT json FROM changesets ORDER BY rowid DESC LIMIT ?').all(limit) as { json: string }[];
    return rows.map((r) => normalizeChangeset(JSON.parse(r.json) as Changeset));
  }

  addMessage(id: string, role: ChatRole, content: ChatContent, createdAt: string): ChatMessage {
    this.db
      .prepare('INSERT INTO chat_messages (id, page_id, role, content_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, this.pageId, role, JSON.stringify(content), createdAt);
    return { id, role, createdAt, ...content };
  }

  /** Oldest first. */
  listMessages(): ChatMessage[] {
    const rows = this.db.prepare('SELECT id, role, content_json, created_at FROM chat_messages ORDER BY rowid').all() as {
      id: string;
      role: ChatRole;
      content_json: string;
      created_at: string;
    }[];
    return rows.map((r) => ({ id: r.id, role: r.role, createdAt: r.created_at, ...(JSON.parse(r.content_json) as ChatContent) }));
  }

  getPending(): PendingConfirmation | undefined {
    const row = this.db.prepare('SELECT message_id, section_ids_json FROM pending_confirmations WHERE page_id = ?').get(this.pageId) as
      | { message_id: string; section_ids_json: string }
      | undefined;
    return row && { messageId: row.message_id, sectionIds: JSON.parse(row.section_ids_json) as string[] };
  }

  setPending(pending: PendingConfirmation): void {
    this.db
      .prepare('INSERT OR REPLACE INTO pending_confirmations (page_id, message_id, section_ids_json) VALUES (?, ?, ?)')
      .run(this.pageId, pending.messageId, JSON.stringify(pending.sectionIds));
  }

  clearPending(): void {
    this.db.prepare('DELETE FROM pending_confirmations WHERE page_id = ?').run(this.pageId);
  }

  /** Clears the "fill in the price" nudge on assistant messages that produced `changesetId`. */
  clearNudge(changesetId: string): void {
    for (const m of this.listMessages()) {
      if (m.role !== 'assistant' || m.changesetId !== changesetId || !m.nudge) continue;
      const { id, role: _role, createdAt: _createdAt, nudge: _nudge, blanked: _blanked, ...content } = m;
      this.db.prepare('UPDATE chat_messages SET content_json = ? WHERE id = ?').run(JSON.stringify(content), id);
    }
  }
}
