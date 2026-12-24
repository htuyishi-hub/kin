import { Router } from "express";
import { randomUUID } from "crypto";
import { pool } from "@workspace/db";
import { getStorageAdmin } from "../lib/storage.js";
import { requireAuth } from "../middlewares/auth.js";

const router = Router();
const adminIds = new Set([...(process.env.ADMIN_USER_IDS ?? "").split(","), process.env.KINN_SUPPORT_ADMIN_USER_ID ?? ""].map((id) => id.trim()).filter(Boolean));
let schemaReady: Promise<void> | null = null;

async function ensureSupportSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS support_conversations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','awaiting_reply','resolved')),
          last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS support_conversations_status_activity_idx
          ON support_conversations(status, last_message_at DESC);
        CREATE TABLE IF NOT EXISTS support_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          conversation_id UUID NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
          sender_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
          sender_role TEXT NOT NULL CHECK (sender_role IN ('user','support')),
          ciphertext TEXT NOT NULL,
          media_type TEXT,
          media_url TEXT,
          algorithm TEXT NOT NULL DEFAULT 'A256GCM',
          client_message_id TEXT,
          delivered_at TIMESTAMPTZ,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(conversation_id, sender_id, client_message_id)
        );
        ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_type TEXT;
        ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_url TEXT;
        CREATE INDEX IF NOT EXISTS support_messages_conversation_created_idx
          ON support_messages(conversation_id, created_at);
        CREATE TABLE IF NOT EXISTS support_key_envelopes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          conversation_id UUID NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
          recipient_user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          recipient_device_id TEXT NOT NULL,
          key_version INTEGER NOT NULL DEFAULT 1,
          wrapped_key TEXT NOT NULL,
          wrapping_algorithm TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(conversation_id, recipient_user_id, recipient_device_id, key_version)
        );
        CREATE TABLE IF NOT EXISTS support_devices (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          device_id TEXT NOT NULL,
          public_key TEXT NOT NULL,
          key_algorithm TEXT NOT NULL,
          device_label TEXT,
          revoked_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(user_id, device_id)
        );
        CREATE TABLE IF NOT EXISTS support_internal_notes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          conversation_id UUID NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
          admin_user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 4000),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS support_internal_notes_conversation_idx
          ON support_internal_notes(conversation_id, created_at);
      `);
    })().catch((error) => { schemaReady = null; throw error; });
  }
  await schemaReady;
}

const supportSchemaMiddleware = async (_req: any, res: any, next: any) => {
  try { await ensureSupportSchema(); next(); }
  catch {
    res.status(503).json({ error: "support_unavailable", message: "Support is temporarily unavailable." });
  }
};

// Keep support schema initialization scoped to support endpoints so unrelated
// API routes remain available if support storage is unavailable.
router.use("/support", supportSchemaMiddleware);
router.use("/admin/support", supportSchemaMiddleware);

function userId(req: any): string { return req.userId as string; }
function isAdmin(id: string) { return adminIds.has(id); }
function requireAdmin(req: any, res: any): boolean {
  if (!isAdmin(userId(req))) { res.status(403).json({ error: "forbidden" }); return false; }
  return true;
}
function validCiphertext(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 20000;
}

// Each member has one permanent support conversation; no match is required.
router.post("/support/conversation", requireAuth, async (req, res) => {
  const id = userId(req);
  const result = await pool.query(
    `INSERT INTO support_conversations(user_id) VALUES($1)
     ON CONFLICT(user_id) DO UPDATE SET updated_at = support_conversations.updated_at
     RETURNING id, status, created_at`, [id]);
  res.json({ id: result.rows[0].id, status: result.rows[0].status, createdAt: result.rows[0].created_at });
});

router.get("/support/messages", requireAuth, async (req, res) => {
  const id = userId(req);
  const conversation = await pool.query(
    "SELECT id FROM support_conversations WHERE user_id = $1", [id]);
  if (!conversation.rowCount) { res.json({ conversationId: null, messages: [] }); return; }
  const cid = conversation.rows[0].id;
  await pool.query(
    `UPDATE support_messages SET delivered_at = COALESCE(delivered_at, NOW())
     WHERE conversation_id = $1 AND sender_role = 'support' AND delivered_at IS NULL`, [cid]);
  const messages = await pool.query(
    `SELECT id, sender_id AS "senderId", sender_role AS "senderRole", ciphertext,
            media_type AS "mediaType", media_url AS "mediaUrl", algorithm, delivered_at AS "deliveredAt", read_at AS "readAt", created_at AS "createdAt"
     FROM support_messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 200`, [cid]);
  res.json({ conversationId: cid, messages: messages.rows });
});

router.post("/support/messages", requireAuth, async (req, res) => {
  const id = userId(req);
  const { ciphertext, algorithm = "A256GCM", clientMessageId, mediaType, mediaUrl } = req.body ?? {};
  if (!validCiphertext(ciphertext) || typeof algorithm !== "string" || algorithm.length > 40 ||
      (clientMessageId != null && (typeof clientMessageId !== "string" || clientMessageId.length > 120))) {
    res.status(400).json({ error: "invalid_encrypted_message" }); return;
  }
  if (mediaType != null && !["image", "file", "document"].includes(mediaType)) {
    res.status(400).json({ error: "invalid_attachment_type" }); return;
  }
  if (mediaType && (typeof mediaUrl !== "string" || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}-[0-9a-f-]{36}\.enc$/i.test(mediaUrl))) {
    res.status(400).json({ error: "invalid_attachment_path" }); return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const conversation = await client.query(
      `INSERT INTO support_conversations(user_id) VALUES($1)
       ON CONFLICT(user_id) DO UPDATE SET status = CASE WHEN support_conversations.status = 'resolved' THEN 'open' ELSE support_conversations.status END,
       updated_at = NOW() RETURNING id`, [id]);
    const cid = conversation.rows[0].id;
    if (mediaType && !mediaUrl.startsWith(`${cid}/`)) { await client.query("ROLLBACK"); res.status(400).json({ error: "invalid_attachment_path" }); return; }
    const inserted = await client.query(
      `INSERT INTO support_messages(conversation_id,sender_id,sender_role,ciphertext,media_type,media_url,algorithm,client_message_id)
       VALUES($1,$2,'user',$3,$4,$5,$6,$7)
       ON CONFLICT(conversation_id,sender_id,client_message_id) DO NOTHING
       RETURNING id, created_at`, [cid,id,ciphertext,mediaType ?? null,mediaUrl ?? null,algorithm,clientMessageId ?? null]);
    await client.query(
      "UPDATE support_conversations SET status='awaiting_reply', last_message_at=NOW(), updated_at=NOW() WHERE id=$1", [cid]);
    await client.query("COMMIT");
    res.status(201).json({ conversationId: cid, message: inserted.rows[0] ?? null });
  } catch (error) {
    await client.query("ROLLBACK"); throw error;
  } finally { client.release(); }
});

router.post("/support/devices", requireAuth, async (req, res) => {
  const id = userId(req);
  const { deviceId, publicKey, keyAlgorithm, deviceLabel } = req.body ?? {};
  if (typeof deviceId !== "string" || deviceId.length < 8 || deviceId.length > 160 ||
      typeof publicKey !== "string" || publicKey.length < 32 || publicKey.length > 4096 ||
      typeof keyAlgorithm !== "string" || keyAlgorithm.length > 40) {
    res.status(400).json({ error: "invalid_device_key" }); return;
  }
  await pool.query(
    `INSERT INTO support_devices(user_id,device_id,public_key,key_algorithm,device_label)
     VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(user_id,device_id) DO UPDATE SET public_key=EXCLUDED.public_key,
       key_algorithm=EXCLUDED.key_algorithm, device_label=EXCLUDED.device_label, revoked_at=NULL`,
    [id,deviceId,publicKey,keyAlgorithm,typeof deviceLabel === "string" ? deviceLabel.slice(0,100) : null]);
  res.status(201).json({ success: true });
});


router.get("/support/devices", requireAuth, async (req, res) => {
  const id = userId(req);
  const adminUserIds = [...adminIds];
  const result = await pool.query(
    `SELECT user_id AS "userId", device_id AS "deviceId", public_key AS "publicKey",
       key_algorithm AS "keyAlgorithm", device_label AS "deviceLabel", created_at AS "createdAt"
     FROM support_devices
     WHERE revoked_at IS NULL AND (user_id=$1 OR user_id = ANY($2::uuid[]))
     ORDER BY created_at ASC`,
    [id, adminUserIds],
  );
  res.json({ devices: result.rows });
});

router.get("/admin/support/:conversationId/devices", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const result = await pool.query(
    `SELECT d.user_id AS "userId", d.device_id AS "deviceId", d.public_key AS "publicKey",
       d.key_algorithm AS "keyAlgorithm", d.device_label AS "deviceLabel", d.created_at AS "createdAt"
     FROM support_devices d
     JOIN support_conversations c ON c.user_id=d.user_id
     WHERE c.id=$1 AND d.revoked_at IS NULL
     ORDER BY d.created_at ASC`,
    [String(req.params.conversationId)],
  );
  res.json({ devices: result.rows });
});

router.post("/admin/support/:conversationId/key-envelopes", requireAuth, async (req, res) => {
  const adminId = userId(req);
  if (!requireAdmin(req, res)) return;
  const { recipientDeviceId, wrappedKey, wrappingAlgorithm, keyVersion = 1 } = req.body ?? {};
  if (typeof recipientDeviceId !== "string" || recipientDeviceId.length < 8 || recipientDeviceId.length > 160 ||
      typeof wrappedKey !== "string" || wrappedKey.length < 32 || wrappedKey.length > 8192 ||
      typeof wrappingAlgorithm !== "string" || wrappingAlgorithm.length > 60 ||
      !Number.isInteger(keyVersion) || keyVersion < 1) {
    res.status(400).json({ error: "invalid_key_envelope" }); return;
  }
  const conversation = await pool.query(
    "SELECT id, user_id FROM support_conversations WHERE id=$1",
    [String(req.params.conversationId)],
  );
  if (!conversation.rowCount) { res.status(404).json({ error: "conversation_not_found" }); return; }
  const ownerId = conversation.rows[0].user_id as string;
  const device = await pool.query(
    "SELECT id FROM support_devices WHERE user_id=$1 AND device_id=$2 AND revoked_at IS NULL",
    [ownerId, recipientDeviceId],
  );
  if (!device.rowCount) { res.status(404).json({ error: "recipient_device_not_found" }); return; }
  await pool.query(
    `INSERT INTO support_key_envelopes(conversation_id,recipient_user_id,recipient_device_id,key_version,wrapped_key,wrapping_algorithm)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(conversation_id,recipient_user_id,recipient_device_id,key_version)
     DO UPDATE SET wrapped_key=EXCLUDED.wrapped_key,wrapping_algorithm=EXCLUDED.wrapping_algorithm`,
    [conversation.rows[0].id,ownerId,recipientDeviceId,keyVersion,wrappedKey,wrappingAlgorithm],
  );
  res.status(201).json({ success: true, createdBy: adminId });
});

router.post("/support/key-envelopes", requireAuth, async (req, res) => {
  const ownerId = userId(req);
  const { recipientUserId, recipientDeviceId, wrappedKey, wrappingAlgorithm, keyVersion = 1 } = req.body ?? {};
  if (typeof recipientUserId !== "string" || typeof recipientDeviceId !== "string" ||
      recipientDeviceId.length < 8 || recipientDeviceId.length > 160 ||
      typeof wrappedKey !== "string" || wrappedKey.length < 32 || wrappedKey.length > 8192 ||
      typeof wrappingAlgorithm !== "string" || wrappingAlgorithm.length > 60 ||
      !Number.isInteger(keyVersion) || keyVersion < 1) {
    res.status(400).json({ error: "invalid_key_envelope" }); return;
  }
  // Members may wrap the conversation key for their own devices and explicitly
  // allowlisted KINN support accounts only.
  if (recipientUserId !== ownerId && !isAdmin(recipientUserId)) {
    res.status(403).json({ error: "invalid_key_recipient" }); return;
  }
  const conversation = await pool.query(
    "SELECT id FROM support_conversations WHERE user_id=$1", [ownerId]);
  if (!conversation.rowCount) { res.status(404).json({ error: "conversation_not_found" }); return; }
  const device = await pool.query(
    "SELECT id FROM support_devices WHERE user_id=$1 AND device_id=$2 AND revoked_at IS NULL",
    [recipientUserId,recipientDeviceId]);
  if (!device.rowCount) { res.status(404).json({ error: "recipient_device_not_found" }); return; }
  await pool.query(
    `INSERT INTO support_key_envelopes(conversation_id,recipient_user_id,recipient_device_id,key_version,wrapped_key,wrapping_algorithm)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(conversation_id,recipient_user_id,recipient_device_id,key_version)
     DO UPDATE SET wrapped_key=EXCLUDED.wrapped_key,wrapping_algorithm=EXCLUDED.wrapping_algorithm`,
    [conversation.rows[0].id,recipientUserId,recipientDeviceId,keyVersion,wrappedKey,wrappingAlgorithm]);
  res.status(201).json({ success: true });
});

router.get("/support/key-envelopes", requireAuth, async (req, res) => {
  const id = userId(req);
  const result = await pool.query(
    `SELECT e.conversation_id AS "conversationId", e.recipient_device_id AS "deviceId",
      e.key_version AS "keyVersion", e.wrapped_key AS "wrappedKey",
      e.wrapping_algorithm AS "wrappingAlgorithm"
     FROM support_key_envelopes e
     JOIN support_conversations c ON c.id=e.conversation_id
     WHERE c.user_id=$1 AND e.recipient_user_id=$1
     ORDER BY e.key_version DESC`, [id]);
  res.json({ envelopes: result.rows });
});

router.get("/admin/support/:conversationId/key-envelopes", requireAuth, async (req, res) => {
  const adminId = userId(req);
  if (!requireAdmin(req, res)) return;
  const result = await pool.query(
    `SELECT recipient_device_id AS "deviceId", key_version AS "keyVersion",
      wrapped_key AS "wrappedKey", wrapping_algorithm AS "wrappingAlgorithm"
     FROM support_key_envelopes WHERE conversation_id=$1 AND recipient_user_id=$2
     ORDER BY key_version DESC`, [String(req.params.conversationId),adminId]);
  res.json({ envelopes: result.rows });
});

router.get("/admin/support/overview", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const [counts, conversations] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status='open')::int AS open,
      COUNT(*) FILTER (WHERE status='awaiting_reply')::int AS awaiting_reply,
      COUNT(*) FILTER (WHERE status='resolved')::int AS resolved
      FROM support_conversations`),
    pool.query(`SELECT c.id, c.user_id AS "userId", p.full_name AS "fullName",
      p.email, c.status, c.last_message_at AS "lastMessageAt",
      (SELECT COUNT(*)::int FROM support_messages m WHERE m.conversation_id=c.id AND m.sender_role='user' AND m.read_at IS NULL) AS "unreadCount",
      (SELECT sender_role FROM support_messages m WHERE m.conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS "lastSenderRole"
      FROM support_conversations c JOIN profiles p ON p.id=c.user_id
      ORDER BY c.last_message_at DESC LIMIT 100`)
  ]);
  res.json({ metrics: counts.rows[0], conversations: conversations.rows });
});

router.get("/admin/support/:conversationId/messages", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const cid = String(req.params.conversationId);
  const messages = await pool.query(
    `SELECT id, sender_id AS "senderId", sender_role AS "senderRole", ciphertext,
      media_type AS "mediaType", media_url AS "mediaUrl", algorithm, delivered_at AS "deliveredAt", read_at AS "readAt", created_at AS "createdAt"
     FROM support_messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT 300`, [cid]);
  await pool.query("UPDATE support_messages SET read_at=COALESCE(read_at,NOW()) WHERE conversation_id=$1 AND sender_role='user'", [cid]);
  const notes = await pool.query(
    `SELECT id, admin_user_id AS "adminUserId", note, created_at AS "createdAt"
     FROM support_internal_notes WHERE conversation_id=$1 ORDER BY created_at ASC`, [cid]);
  res.json({ messages: messages.rows, internalNotes: notes.rows });
});

router.post("/admin/support/:conversationId/messages", requireAuth, async (req, res) => {
  const adminId = userId(req);
  if (!requireAdmin(req, res)) return;
  const cid = String(req.params.conversationId);
  const { ciphertext, algorithm = "A256GCM", clientMessageId, mediaType, mediaUrl } = req.body ?? {};
  if (!validCiphertext(ciphertext) || typeof algorithm !== "string" || algorithm.length > 40 ||
      (clientMessageId != null && (typeof clientMessageId !== "string" || clientMessageId.length > 120))) {
    res.status(400).json({ error: "invalid_encrypted_message" }); return;
  }
  if (mediaType != null && !["image", "file", "document"].includes(mediaType)) {
    res.status(400).json({ error: "invalid_attachment_type" }); return;
  }
  if (mediaType && (typeof mediaUrl !== "string" || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}-[0-9a-f-]{36}\.enc$/i.test(mediaUrl))) {
    res.status(400).json({ error: "invalid_attachment_path" }); return;
  }
  if (mediaType && !mediaUrl.startsWith(`${cid}/`)) { res.status(400).json({ error: "invalid_attachment_path" }); return; }
  const result = await pool.query(
    `INSERT INTO support_messages(conversation_id,sender_id,sender_role,ciphertext,media_type,media_url,algorithm,client_message_id)
     VALUES($1,$2,'support',$3,$4,$5,$6,$7) RETURNING id, created_at`,
    [cid,adminId,ciphertext,mediaType ?? null,mediaUrl ?? null,algorithm,clientMessageId ?? null]);
  await pool.query(
    "UPDATE support_conversations SET status='open',last_message_at=NOW(),updated_at=NOW() WHERE id=$1", [cid]);
  res.status(201).json({ message: result.rows[0] });
});

router.post("/admin/support/:conversationId/notes", requireAuth, async (req, res) => {
  const adminId = userId(req);
  if (!requireAdmin(req, res)) return;
  const cid = String(req.params.conversationId);
  const note = req.body?.note;
  if (typeof note !== "string" || note.trim().length < 1 || note.length > 4000) {
    res.status(400).json({ error: "invalid_note" }); return;
  }
  const result = await pool.query(
    "INSERT INTO support_internal_notes(conversation_id,admin_user_id,note) VALUES($1,$2,$3) RETURNING id,created_at",
    [cid,adminId,note.trim()]);
  res.status(201).json({ note: result.rows[0] });
});

router.post("/admin/support/:conversationId/status", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const status = req.body?.status;
  if (!["open","awaiting_reply","resolved"].includes(status)) {
    res.status(400).json({ error: "invalid_status" }); return;
  }
  const result = await pool.query(
    "UPDATE support_conversations SET status=$2,updated_at=NOW() WHERE id=$1 RETURNING id,status",
    [String(req.params.conversationId),status]);
  if (!result.rowCount) { res.status(404).json({ error: "conversation_not_found" }); return; }
  res.json(result.rows[0]);
});


const MAX_SUPPORT_ATTACHMENT_BYTES = 10 * 1024 * 1024;

router.post("/support/attachments/upload-url", requireAuth, async (req, res) => {
  const id = userId(req);
  const conversation = await pool.query("SELECT id FROM support_conversations WHERE user_id=$1", [id]);
  if (!conversation.rowCount) { res.status(404).json({ error: "support_conversation_not_found" }); return; }
  const admin = getStorageAdmin();
  if (!admin) { res.status(503).json({ error: "storage_not_configured" }); return; }
  const cid = String(conversation.rows[0].id);
  const path = `${cid}/${id}-${randomUUID()}.enc`;
  const { data, error } = await admin.storage.from("support-attachments").createSignedUploadUrl(path);
  if (error || !data) { res.status(500).json({ error: "storage_error" }); return; }
  res.json({ uploadUrl: data.signedUrl, token: data.token, path, maxBytes: MAX_SUPPORT_ATTACHMENT_BYTES, expiresIn: 120 });
});

router.get("/support/attachments/url", requireAuth, async (req, res) => {
  const id = userId(req);
  const path = typeof req.query["path"] === "string" ? req.query["path"] : "";
  const [cid, fileName, ...extra] = path.split("/");
  if (!cid || !fileName || extra.length || !/^[0-9a-f-]{36}-[0-9a-f-]{36}\.enc$/i.test(fileName)) {
    res.status(400).json({ error: "invalid_attachment_path" }); return;
  }
  const conversation = await pool.query("SELECT id FROM support_conversations WHERE id=$1 AND user_id=$2", [cid,id]);
  if (!conversation.rowCount) { res.status(404).json({ error: "attachment_not_found" }); return; }
  const message = await pool.query(
    "SELECT id FROM support_messages WHERE conversation_id=$1 AND media_url=$2 AND media_type IN ('image','file','document') LIMIT 1",
    [cid,path]);
  if (!message.rowCount) { res.status(404).json({ error: "attachment_not_found" }); return; }
  const admin = getStorageAdmin();
  if (!admin) { res.status(503).json({ error: "storage_not_configured" }); return; }
  const { data, error } = await admin.storage.from("support-attachments").createSignedUrl(path, 300);
  if (error || !data) { res.status(404).json({ error: "attachment_not_found" }); return; }
  res.setHeader("Cache-Control", "no-store");
  res.json({ url: data.signedUrl, expiresIn: 300 });
});

router.post("/admin/support/:conversationId/attachments/upload-url", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const cid = String(req.params.conversationId);
  const conversation = await pool.query("SELECT id FROM support_conversations WHERE id=$1", [cid]);
  if (!conversation.rowCount) { res.status(404).json({ error: "support_conversation_not_found" }); return; }
  const admin = getStorageAdmin();
  if (!admin) { res.status(503).json({ error: "storage_not_configured" }); return; }
  const id = userId(req);
  const path = `${cid}/${id}-${randomUUID()}.enc`;
  const { data, error } = await admin.storage.from("support-attachments").createSignedUploadUrl(path);
  if (error || !data) { res.status(500).json({ error: "storage_error" }); return; }
  res.json({ uploadUrl: data.signedUrl, token: data.token, path, maxBytes: MAX_SUPPORT_ATTACHMENT_BYTES, expiresIn: 120 });
});

router.get("/admin/support/:conversationId/attachments/url", requireAuth, async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const cid = String(req.params.conversationId);
  const path = typeof req.query["path"] === "string" ? req.query["path"] : "";
  const [pathConversationId, fileName, ...extra] = path.split("/");
  if (pathConversationId !== cid || !fileName || extra.length || !/^[0-9a-f-]{36}-[0-9a-f-]{36}\.enc$/i.test(fileName)) {
    res.status(400).json({ error: "invalid_attachment_path" }); return;
  }
  const message = await pool.query(
    "SELECT id FROM support_messages WHERE conversation_id=$1 AND media_url=$2 AND media_type IN ('image','file','document') LIMIT 1",
    [cid,path]);
  if (!message.rowCount) { res.status(404).json({ error: "attachment_not_found" }); return; }
  const admin = getStorageAdmin();
  if (!admin) { res.status(503).json({ error: "storage_not_configured" }); return; }
  const { data, error } = await admin.storage.from("support-attachments").createSignedUrl(path, 300);
  if (error || !data) { res.status(404).json({ error: "attachment_not_found" }); return; }
  res.setHeader("Cache-Control", "no-store");
  res.json({ url: data.signedUrl, expiresIn: 300 });
});

export default router;
