import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import test from "node:test";
import { createMessengerWebhookHandler } from "../api/messenger/webhook.js";
import { parseMessengerEvents } from "../api/messenger/events.js";

const PAGE_ID = "page-123";
const APP_SECRET = "test-app-secret";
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

const createTestHandler = (rpc = async () => ({ data: true, error: null })) => {
  const calls = [];
  const handler = createMessengerWebhookHandler({
    env: { META_APP_SECRET: APP_SECRET, META_PAGE_ID: PAGE_ID },
    createSupabaseClient: () => ({
      rpc: async (name, args) => {
        calls.push({ name, args });
        return rpc(name, args);
      },
    }),
  });
  return { handler, calls };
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
  const { handler, calls } = createTestHandler();
  const request = signedRequest(payloadWith(messageEvent()), "wrong-secret");
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 401);
  assert.equal(calls.length, 0);
});

test("returns 400 for malformed signed JSON", async () => {
  const { handler } = createTestHandler();
  const request = requestFromBody("{");
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 400);
});

test("handles multiple incoming events in one webhook payload", async () => {
  const { handler, calls } = createTestHandler();
  const secondEvent = messageEvent({
    sender: { id: "psid-789" },
    message: { mid: "mid.456", text: "Another message" },
  });
  const request = signedRequest(payloadWith(messageEvent(), secondEvent));
  const response = responseRecorder();

  await handler(request, response);

  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].name, "record_messenger_incoming_message");
  assert.equal(calls[1].args.p_messenger_psid, "psid-789");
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
