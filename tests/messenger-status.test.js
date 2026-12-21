import assert from "node:assert/strict";
import test from "node:test";
import { createMessengerStatusHandler } from "../api/messenger/status.js";

const timestamp = "2026-12-22T01:00:00.000Z";
const verifiedAt = "2026-12-21T23:00:00.000Z";
const postAt = "2026-12-22T00:30:00.000Z";
const secretValues = {
  META_PAGE_ID: "private-page-id",
  META_APP_SECRET: "private-app-secret",
  META_VERIFY_TOKEN: "private-verify-token",
  META_PAGE_ACCESS_TOKEN: "private-page-access-token",
  SUPABASE_URL: "https://private-project.supabase.co",
  SUPABASE_SECRET_KEY: "private-secret-key",
};

const responseRecorder = () => ({
  headers: {},
  setHeader(name, value) {
    this.headers[name] = value;
  },
  end(body) {
    this.body = body;
  },
});

const successfulQuery = (results = {}) => ({
  from(table) {
    return {
      select(columns) {
        assert.equal(columns, "created_at");
        return {
          eq(column, value) {
            return {
              order(orderColumn, options) {
                assert.equal(orderColumn, "created_at");
                assert.deepEqual(options, { ascending: false });
                return {
                  limit(count) {
                    assert.equal(count, 1);
                    return {
                      maybeSingle: async () => {
                        assert.equal(options.ascending, false);
                        if (table === "messenger_messages") {
                          assert.equal(column, "direction");
                          assert.equal(value, "incoming");
                          return results.messages || {
                            data: { created_at: timestamp },
                            error: null,
                          };
                        }
                        assert.equal(table, "ai_activity_logs");
                        assert.equal(column, "event_type");
                        if (value === "messenger_webhook_verified") {
                          return results.verification || { data: null, error: null };
                        }
                        assert.equal(value, "messenger_webhook_post_received");
                        return results.incomingPost || { data: null, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    };
  },
});

const createHandler = (overrides = {}, query = successfulQuery()) =>
  createMessengerStatusHandler({
    env: { ...secretValues, ...overrides },
    createSupabaseClient: () => query,
  });

test("reports missing configuration without querying Supabase", async () => {
  const handler = createMessengerStatusHandler({
    env: {},
    createSupabaseClient: () => {
      assert.fail("Supabase should not be queried without server configuration.");
    },
  });
  const response = responseRecorder();

  await handler({ method: "GET" }, response);

  const body = JSON.parse(response.body);
  assert.equal(response.statusCode, 200);
  assert.equal(body.databaseConfigured, false);
  assert.equal(body.databaseConnected, false);
  assert.equal(body.metaConfigured, false);
  assert.equal(body.pageAccessTokenConfigured, false);
  assert.equal(body.webhookVerified, false);
  assert.equal(body.webhookVerifiedAt, null);
  assert.equal(body.lastIncomingPostAt, null);
  assert.equal(body.automaticRepliesActive, false);
});

test("reports database failures without exposing error details", async () => {
  const handler = createHandler({}, successfulQuery({
    messages: { data: null, error: { code: "XX000", message: "private database error" } },
  }));
  const response = responseRecorder();

  await handler({ method: "GET" }, response);

  const body = JSON.parse(response.body);
  assert.equal(response.statusCode, 200);
  assert.equal(body.databaseConfigured, true);
  assert.equal(body.databaseConnected, false);
  assert.equal(body.webhookVerified, false);
  assert.equal(response.body.includes("private database error"), false);
});

test("returns configured status and newest incoming message without secrets", async () => {
  const handler = createHandler();
  const response = responseRecorder();

  await handler({ method: "GET" }, response);

  const body = JSON.parse(response.body);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(body.apiStatus, "available");
  assert.equal(body.databaseConfigured, true);
  assert.equal(body.databaseConnected, true);
  assert.equal(body.metaConfigured, true);
  assert.equal(body.pageAccessTokenConfigured, true);
  assert.equal(body.webhookVerified, false);
  assert.equal(body.webhookVerifiedAt, null);
  assert.equal(body.lastIncomingPostAt, null);
  assert.equal(body.lastIncomingMessageAt, timestamp);
  assert.equal(body.automaticRepliesActive, false);
  for (const secret of Object.values(secretValues)) {
    assert.equal(response.body.includes(secret), false);
  }
});

test("reports the persisted verification and signed POST separately from messages", async () => {
  const handler = createHandler({}, successfulQuery({
    verification: { data: { created_at: verifiedAt }, error: null },
    incomingPost: { data: { created_at: postAt }, error: null },
  }));
  const response = responseRecorder();

  await handler({ method: "GET" }, response);

  const body = JSON.parse(response.body);
  assert.equal(body.databaseConnected, true);
  assert.equal(body.webhookVerified, true);
  assert.equal(body.webhookVerifiedAt, verifiedAt);
  assert.equal(body.lastIncomingPostAt, postAt);
  assert.equal(body.lastIncomingMessageAt, timestamp);
});

test("returns 405 for non-GET requests", async () => {
  const handler = createHandler();
  const response = responseRecorder();

  await handler({ method: "POST" }, response);

  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, "GET");
  assert.equal(response.headers["Cache-Control"], "no-store");
});
