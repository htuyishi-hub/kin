import { Router } from "express";
import { pool } from "@workspace/db";
import { requireAuth } from "../middlewares/auth.js";

const router = Router();
let schemaReady: Promise<void> | null = null;

async function ensureChatCryptoSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS chat_devices (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          device_id TEXT NOT NULL,
          public_key TEXT NOT NULL,
          key_algorithm TEXT NOT NULL CHECK (key_algorithm = 'X25519'),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          revoked_at TIMESTAMPTZ,
          UNIQUE(user_id, device_id)
        );
        CREATE INDEX IF NOT EXISTS chat_devices_user_active_idx
          ON chat_devices(user_id, created_at) WHERE revoked_at IS NULL;
        CREATE TABLE IF NOT EXISTS match_key_envelopes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
          recipient_user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          recipient_device_id TEXT NOT NULL,
          key_version INTEGER NOT NULL CHECK (key_version > 0),
          wrapped_key TEXT NOT NULL,
          wrapping_algorithm TEXT NOT NULL CHECK (wrapping_algorithm = 'X25519-HKDF-SHA256-A256GCM'),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(match_id, recipient_user_id, recipient_device_id, key_version)
        );
        CREATE INDEX IF NOT EXISTS match_key_envelopes_recipient_idx
          ON match_key_envelopes(match_id, recipient_user_id, key_version DESC);
        ALTER TABLE chat_devices ENABLE ROW LEVEL SECURITY;
        ALTER TABLE match_key_envelopes ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON TABLE chat_devices FROM anon, authenticated;
        REVOKE ALL ON TABLE match_key_envelopes FROM anon, authenticated;
      `);
    })().catch((error) => { schemaReady = null; throw error; });
  }
  await schemaReady;
}

router.use("/matches/:matchId/crypto", async (_req, res, next) => {
  try { await ensureChatCryptoSchema(); next(); }
  catch {
    res.status(503).json({ error: "chat_crypto_unavailable" });
  }
});

async function getParticipantMatch(matchId: string, userId: string) {
  const result = await pool.query(
    `SELECT id, user_a AS "userA", user_b AS "userB"
     FROM matches WHERE id=$1 AND (user_a=$2 OR user_b=$2) LIMIT 1`,
    [matchId, userId],
  );
  return result.rows[0] as { id: string; userA: string; userB: string } | undefined;
}

router.post("/matches/:matchId/crypto/devices", requireAuth, async (req: any, res) => {
  const userId = req.userId as string;
  const match = await getParticipantMatch(String(req.params.matchId), userId);
  if (!match) { res.status(404).json({ error: "match_not_found" }); return; }

  const { deviceId, publicKey, keyAlgorithm } = req.body ?? {};
  if (typeof deviceId !== "string" || deviceId.length < 8 || deviceId.length > 160 ||
      typeof publicKey !== "string" || publicKey.length < 40 || publicKey.length > 128 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(publicKey) || Buffer.from(publicKey, "base64").length !== 32 ||
      keyAlgorithm !== "X25519") {
    res.status(400).json({ error: "invalid_device_key" }); return;
  }

  const result = await pool.query(
    `INSERT INTO chat_devices(user_id,device_id,public_key,key_algorithm)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(user_id,device_id) DO UPDATE
       SET last_seen_at=NOW()
       WHERE chat_devices.public_key=EXCLUDED.public_key
         AND chat_devices.key_algorithm=EXCLUDED.key_algorithm
         AND chat_devices.revoked_at IS NULL
     RETURNING device_id`,
    [userId, deviceId, publicKey, keyAlgorithm],
  );
  if (!result.rowCount) {
    res.status(409).json({ error: "device_key_conflict", message: "This device identity is already registered with a different key. Create a new device identity and re-share the conversation key." });
    return;
  }
  res.status(201).json({ success: true, deviceId });
});

router.get("/matches/:matchId/crypto/devices", requireAuth, async (req: any, res) => {
  const userId = req.userId as string;
  const match = await getParticipantMatch(String(req.params.matchId), userId);
  if (!match) { res.status(404).json({ error: "match_not_found" }); return; }
  const result = await pool.query(
    `SELECT user_id AS "userId", device_id AS "deviceId", public_key AS "publicKey",
       key_algorithm AS "keyAlgorithm", created_at AS "createdAt"
     FROM chat_devices
     WHERE revoked_at IS NULL AND user_id = ANY($1::uuid[])
     ORDER BY created_at ASC`,
    [[match.userA, match.userB]],
  );
  res.setHeader("Cache-Control", "no-store");
  res.json({ keyOwnerUserId: match.userA, devices: result.rows });
});

router.post("/matches/:matchId/crypto/key-envelopes", requireAuth, async (req: any, res) => {
  const userId = req.userId as string;
  const match = await getParticipantMatch(String(req.params.matchId), userId);
  if (!match) { res.status(404).json({ error: "match_not_found" }); return; }

  // The stable match owner (userA) is the sole key-envelope authority.
  // This prevents either participant from replacing the peer's envelope with
  // an unrelated key and silently breaking the conversation.
  if (userId !== match.userA) { res.status(403).json({ error: "key_envelope_authority_required" }); return; }

  const { recipientUserId, recipientDeviceId, wrappedKey, wrappingAlgorithm, keyVersion = 1 } = req.body ?? {};
  const allowedRecipients = [match.userA, match.userB];
  if (typeof recipientUserId !== "string" || !allowedRecipients.includes(recipientUserId) ||
      typeof recipientDeviceId !== "string" || recipientDeviceId.length < 8 || recipientDeviceId.length > 160 ||
      typeof wrappedKey !== "string" || wrappedKey.length < 32 || wrappedKey.length > 8192 ||
      wrappingAlgorithm !== "X25519-HKDF-SHA256-A256GCM" ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1 || keyVersion > 100000) {
    res.status(400).json({ error: "invalid_key_envelope" }); return;
  }

  const device = await pool.query(
    `SELECT 1 FROM chat_devices
     WHERE user_id=$1 AND device_id=$2 AND revoked_at IS NULL LIMIT 1`,
    [recipientUserId, recipientDeviceId],
  );
  if (!device.rowCount) { res.status(404).json({ error: "recipient_device_not_found" }); return; }

  await pool.query(
    `INSERT INTO match_key_envelopes(match_id,recipient_user_id,recipient_device_id,key_version,wrapped_key,wrapping_algorithm)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(match_id,recipient_user_id,recipient_device_id,key_version)
     DO UPDATE SET wrapped_key=EXCLUDED.wrapped_key, wrapping_algorithm=EXCLUDED.wrapping_algorithm`,
    [match.id, recipientUserId, recipientDeviceId, keyVersion, wrappedKey, wrappingAlgorithm],
  );
  res.status(201).json({ success: true });
});

router.get("/matches/:matchId/crypto/key-envelopes", requireAuth, async (req: any, res) => {
  const userId = req.userId as string;
  const match = await getParticipantMatch(String(req.params.matchId), userId);
  if (!match) { res.status(404).json({ error: "match_not_found" }); return; }
  const result = await pool.query(
    `SELECT match_id AS "matchId", recipient_device_id AS "deviceId",
       key_version AS "keyVersion", wrapped_key AS "wrappedKey",
       wrapping_algorithm AS "wrappingAlgorithm"
     FROM match_key_envelopes
     WHERE match_id=$1 AND recipient_user_id=$2
     ORDER BY key_version DESC`,
    [match.id, userId],
  );
  res.setHeader("Cache-Control", "no-store");
  res.json({ envelopes: result.rows });
});

export default router;
