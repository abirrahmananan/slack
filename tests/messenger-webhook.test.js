import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import test from "node:test";
import { createMessengerWebhookHandler } from "../api/messenger/webhook.js";
import { parseMessengerEvents } from "../api/messenger/events.js";

const PAGE_ID = "page-123";
const APP_SECRET = "test-app-secret";
const VERIFY_TOKEN = "test-verify-token";
const timestamp = 1_700_000_000_000;

const messageEvent = (overrides = {}) => ({
  sender: { id: "psid-456" },
  recipient: { id: PAGE_ID },
  timestamp,
  message: { mid: "mid.123", text: "Hello" },
  ...overrides,
});

const payloadWith = (...messaging) => ({
  object: "page",
  entry: [{ id: PAGE_ID, messaging }],
});

const requestFromBody = (body, secret = APP_SECRET) => {
  const request = Readable.from([Buffer.from(body)]);
  request.method = "POST";
  request.url = "/api/messenger/webhook";
  request.headers = {
    "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
  };
  return request;
};

const signedRequest = (payload, secret = APP_SECRET) =>
  requestFromBody(JSON.stringify(payload), secret);

const responseRecorder = () => ({
  headers: {},
  setHeader(name, value) {
    this.headers[name] = value;
  },
  end(body) {
    this.body = body;
  },
});

const createTestHandler = (
  rpc = async () => ({ data: true, error: null }),
  envOverrides = {},
) => {
  const calls = [];
  const activities = [];
  const handler = createMessengerWebhookHandler({
    env: {
      META_APP_SECRET: APP_SECRET,
      META_PAGE_ID: PAGE_ID,
      META_VERIFY_TOKEN: VERIFY_TOKEN,
      ...envOverrides,
    },
    createSupabaseClient: () => ({
      from(table) {
        assert.equal(table, "ai_activity_logs");
        return {
          insert: async (record) => {
            activities.push(record);
            return { error: null };
          },
        };
      },
      rpc: async (name, args) => {
        calls.push({ name, args });
        return rpc(name, args);
      },
    }),
  });
  return { handler, calls, activities };
};

const verificationRequest = (params = {}) => {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, value);
  }
  return {
    method: "GET",
    url: `/api/messenger/webhook?${search.toString()}`,
    headers: {},
  };
};

const captureInfo = async (operation) => {
  const originalInfo = console.info;
  const logs = [];
  console.info = (...values) => logs.push(values.join(" "));
  try {
    await operation();
  } finally {
    console.info = originalInfo;
  }
  return logs.join("\n");
};

const verificationDiagnosticFrom = (logs) => {
  const diagnostic = logs
    .split(/\r?\n/)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .find((entry) => entry && Object.prototype.hasOwnProperty.call(entry, "runtimeTokenPresent"));

  assert.ok(diagnostic, "Expected a verification diagnostic log.");
  assert.deepEqual(Object.keys(diagnostic).sort(), [
    "challengePresent",
    "exactMatch",
    "incomingTokenPresent",
    "modeValid",
    "runtimeTokenPresent",
  ]);
  return diagnostic;
};

test("parses a valid incoming message using its page-scoped sender ID", () => {
  assert.deepEqual(parseMessengerEvents(payloadWith(messageEvent()), PAGE_ID), [{
    messengerPsid: "psid-456",
    metaMessageId: "mid.123",
    messageText: "Hello",
    createdAt: new Date(timestamp).toISOString(),
  }]);
});

test("ignores echoed messages and postbacks", () => {
  const echo = messageEvent({ message: { mid: "mid.echo", text: "Echo", is_echo: true } });
  const postback = {
    sender: { id: "psid-456" },
    recipient: { id: PAGE_ID },
    postback: { payload: "START" },
    message: { mid: "mid.postback", text: "Do not treat as a message" },
  };
  assert.deepEqual(parseMessengerEvents(payloadWith(echo, postback), PAGE_ID), []);
});

test("ignores events for another Page", () => {
  const wrongPage = { id: "another-page", messaging: [messageEvent()] };
  assert.deepEqual(parseMessengerEvents({ object: "page", entry: [wrongPage] }, PAGE_ID), []);

  const wrongRecipient = messageEvent({ recipient: { id: "another-page" } });
  assert.deepEqual(parseMessengerEvents(payloadWith(wrongRecipient), PAGE_ID), []);
});

test("deduplicates repeated Meta message IDs in a payload", () => {
  assert.equal(parseMessengerEvents(payloadWith(messageEvent(), messageEvent()), PAGE_ID).length, 1);
});

test("returns 401 for an invalid webhook signature", async () => {
  const { handler, calls, activities } = createTestHandler();
  const request = signedRequest(payloadWith(messageEvent()), "wrong-secret");
  const response = responseRecorder();
  let logs;

  logs = await captureInfo(() => handler(request, response));

  assert.equal(response.statusCode, 401);
  assert.equal(calls.length, 0);
  assert.equal(activities.length, 0);
  assert.match(logs, /"method":"POST"/);
  assert.match(logs, /"responseStatus":401/);
  assert.match(logs, /"errorCategory":"signature_invalid"/);
  assert.doesNotMatch(logs, /Hello|psid-456|wrong-secret|test-app-secret/);
});

test("records successful Meta challenge verification without logging query secrets", async () => {
  const { handler, activities } = createTestHandler();
  const challenge = "challenge-value";
  const request = verificationRequest({
    "hub.mode": "subscribe",
    "hub.verify_token": VERIFY_TOKEN,
    "hub.challenge": challenge,
  });
  const response = responseRecorder();
  let logs;

  logs = await captureInfo(() => handler(request, response));

  assert.equal(response.statusCode, 200);
  assert.equal(response.body, challenge);
  assert.equal(activities.length, 1);
  assert.equal(activities[0].event_type, "messenger_webhook_verified");
  assert.equal(activities[0].metadata.verification_method, "meta_get_challenge");
  assert.match(logs, /"method":"GET"/);
  assert.match(logs, /"route":"\/api\/messenger\/webhook"/);
  assert.match(logs, /"responseStatus":200/);
  assert.match(logs, /"errorCategory":"verification_success"/);
  assert.doesNotMatch(logs, new RegExp(`${VERIFY_TOKEN}|${challenge}`));
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: true,
    exactMatch: true,
    modeValid: true,
    challengePresent: true,
  });
});

test("returns 403 and logs verify_token_mismatch for a wrong token", async () => {
  const { handler, activities } = createTestHandler();
  const response = responseRecorder();
  const logs = await captureInfo(() => handler(verificationRequest({
    "hub.mode": "subscribe",
    "hub.verify_token": "different-token",
    "hub.challenge": "challenge",
  }), response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"verify_token_mismatch"/);
  assert.doesNotMatch(logs, /different-token|test-verify-token/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: true,
    exactMatch: false,
    modeValid: true,
    challengePresent: true,
  });
});

test("returns 403 and logs verify_token_missing when the query token is absent", async () => {
  const { handler, activities } = createTestHandler();
  const response = responseRecorder();
  const logs = await captureInfo(() => handler(verificationRequest({
    "hub.mode": "subscribe",
    "hub.challenge": "challenge",
  }), response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"verify_token_missing"/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: false,
    exactMatch: false,
    modeValid: true,
    challengePresent: true,
  });
});

test("returns 403 and logs mode_invalid for a non-subscribe request", async () => {
  const { handler, activities } = createTestHandler();
  const response = responseRecorder();
  const logs = await captureInfo(() => handler(verificationRequest({
    "hub.mode": "unsubscribe",
    "hub.verify_token": VERIFY_TOKEN,
    "hub.challenge": "challenge",
  }), response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"mode_invalid"/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: true,
    exactMatch: true,
    modeValid: false,
    challengePresent: true,
  });
});

test("returns 403 and logs query_parse_failed for a malformed request URL", async () => {
  const { handler, activities } = createTestHandler();
  const response = responseRecorder();
  const logs = await captureInfo(() => handler({
    method: "GET",
    url: "http://[",
    headers: {},
  }, response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"query_parse_failed"/);
  assert.doesNotMatch(logs, /http:\/\/\[/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: false,
    exactMatch: false,
    modeValid: false,
    challengePresent: false,
  });
});

test("returns 403 and logs challenge_missing when the challenge is absent", async () => {
  const { handler, activities } = createTestHandler();
  const response = responseRecorder();
  const logs = await captureInfo(() => handler(verificationRequest({
    "hub.mode": "subscribe",
    "hub.verify_token": VERIFY_TOKEN,
  }), response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"challenge_missing"/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: true,
    incomingTokenPresent: true,
    exactMatch: true,
    modeValid: true,
    challengePresent: false,
  });
});

test("returns 403 and logs environment_variable_missing when the runtime token is absent", async () => {
  const { handler, activities } = createTestHandler(undefined, { META_VERIFY_TOKEN: "" });
  const response = responseRecorder();
  const logs = await captureInfo(() => handler(verificationRequest({
    "hub.mode": "subscribe",
    "hub.verify_token": VERIFY_TOKEN,
    "hub.challenge": "challenge",
  }), response));

  assert.equal(response.statusCode, 403);
  assert.equal(activities.length, 0);
  assert.match(logs, /"errorCategory":"environment_variable_missing"/);
  assert.doesNotMatch(logs, /test-verify-token/);
  assert.deepEqual(verificationDiagnosticFrom(logs), {
    runtimeTokenPresent: false,
    incomingTokenPresent: true,
    exactMatch: false,
    modeValid: true,
    challengePresent: true,
  });
});

test("does not claim successful verification if its timestamp cannot be persisted", async () => {
  const handler = createMessengerWebhookHandler({
    env: {
      META_APP_SECRET: APP_SECRET,
      META_PAGE_ID: PAGE_ID,
      META_VERIFY_TOKEN: VERIFY_TOKEN,
    },
    createSupabaseClient: () => ({
      from: () => ({
        insert: async () => ({ error: { code: "XX000", message: "private db error" } }),
      }),
    }),
  });
  const response = responseRecorder();

  await handler({
    ...verificationRequest({
      "hub.mode": "subscribe",
      "hub.verify_token": VERIFY_TOKEN,
      "hub.challenge": "challenge",
    }),
  }, response);

  assert.equal(response.statusCode, 500);
  assert.doesNotMatch(response.body, /private db error/);
});

test("returns 400 for malformed signed JSON", async () => {
  const { handler } = createTestHandler();
  const request = requestFromBody("{");
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 400);
});

test("handles multiple incoming events in one webhook payload", async () => {
  const { handler, calls, activities } = createTestHandler();
  const secondEvent = messageEvent({
    sender: { id: "psid-789" },
    message: { mid: "mid.456", text: "Another message" },
  });
  const request = signedRequest(payloadWith(messageEvent(), secondEvent));
  const response = responseRecorder();
  let logs;

  logs = await captureInfo(() => handler(request, response));

  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 2);
  assert.equal(activities.length, 1);
  assert.equal(activities[0].event_type, "messenger_webhook_post_received");
  assert.equal(activities[0].metadata.body_bytes, Buffer.byteLength(JSON.stringify(payloadWith(messageEvent(), secondEvent))));
  assert.equal(calls[0].name, "record_messenger_incoming_message");
  assert.equal(calls[1].args.p_messenger_psid, "psid-789");
  assert.match(logs, /"method":"POST"/);
  assert.match(logs, /"responseStatus":200/);
  assert.doesNotMatch(logs, /Hello|psid-456|psid-789|test-app-secret/);
});

test("acknowledges database-detected duplicate message IDs", async () => {
  const { handler } = createTestHandler(async () => ({ data: false, error: null }));
  const request = signedRequest(payloadWith(messageEvent()));
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 200);
});

test("does not expose database error details to Meta", async () => {
  const { handler } = createTestHandler(async () => ({
    data: null,
    error: { code: "XX000", message: "private customer message" },
  }));
  const request = signedRequest(payloadWith(messageEvent()));
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 500);
  assert.equal(response.body.includes("private customer message"), false);
});

test("skips missing or malformed message fields", () => {
  const missingId = messageEvent({ message: { text: "No Meta ID" } });
  const invalidTimestamp = messageEvent({ timestamp: "not-a-timestamp" });
  const emptyText = messageEvent({ message: { mid: "mid.empty", text: "   " } });

  assert.deepEqual(parseMessengerEvents(payloadWith(missingId, invalidTimestamp, emptyText), PAGE_ID), []);
  assert.throws(() => parseMessengerEvents({ object: "page" }, PAGE_ID), /Invalid Messenger webhook payload/);
});
