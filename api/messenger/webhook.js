import { createHmac, timingSafeEqual } from "node:crypto";
import { parseMessengerEvents } from "./events.js";
import { createMessengerSupabaseClient } from "./supabase.js";

const MAX_BODY_BYTES = 1024 * 1024;

export const config = {
  api: {
    bodyParser: false,
  },
};

class PayloadTooLargeError extends Error {}

const sendText = (response, status, body) => {
  response.statusCode = status;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end(body);
};

const sendPayloadTooLarge = (request, response) => {
  request.pause();
  response.shouldKeepAlive = false;
  response.setHeader("Connection", "close");
  return sendText(response, 413, "Payload Too Large");
};

const constantTimeEqual = (left, right) => {
  const leftBytes = Buffer.from(left, "utf8");
  const rightBytes = Buffer.from(right, "utf8");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
};

const readRawBody = async (request) => {
  const contentLength = request.headers?.["content-length"];
  if (
    typeof contentLength === "string"
    && /^\d+$/.test(contentLength)
    && Number(contentLength) > MAX_BODY_BYTES
  ) {
    request.pause();
    throw new PayloadTooLargeError();
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bytes.length;
    if (totalBytes > MAX_BODY_BYTES) {
      request.pause();
      throw new PayloadTooLargeError();
    }
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
};

const verifyWebhook = (request, response, env) => {
  const url = new URL(request.url || "/", "http://localhost");
  const mode = url.searchParams.get("hub.mode");
  const verifyToken = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expectedToken = env.META_VERIFY_TOKEN;

  if (
    mode !== "subscribe"
    || !verifyToken
    || !expectedToken
    || challenge === null
    || !constantTimeEqual(verifyToken, expectedToken)
  ) {
    return sendText(response, 403, "Forbidden");
  }

  return sendText(response, 200, challenge);
};

const receiveWebhook = async (request, response, env, createSupabaseClient) => {
  const signature = request.headers?.["x-hub-signature-256"];
  const signatureMatch = typeof signature === "string"
    ? /^sha256=([a-f0-9]{64})$/i.exec(signature)
    : null;
  if (!signatureMatch) return sendText(response, 401, "Unauthorized");

  const appSecret = env.META_APP_SECRET;
  if (!appSecret) return sendText(response, 500, "Webhook is not configured");

  let rawBody;
  try {
    rawBody = await readRawBody(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return sendPayloadTooLarge(request, response);
    }
    return sendText(response, 400, "Invalid request body");
  }

  const expectedSignature = createHmac("sha256", appSecret).update(rawBody).digest();
  const receivedSignature = Buffer.from(signatureMatch[1], "hex");
  if (!timingSafeEqual(expectedSignature, receivedSignature)) {
    return sendText(response, 401, "Unauthorized");
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return sendText(response, 400, "Invalid JSON payload");
  }

  if (
    !payload
    || typeof payload !== "object"
    || Array.isArray(payload)
    || payload.object !== "page"
    || !Array.isArray(payload.entry)
  ) {
    return sendText(response, 400, "Unsupported webhook object");
  }

  const pageId = env.META_PAGE_ID;
  if (!pageId) return sendText(response, 500, "Webhook is not configured");

  let events;
  try {
    events = parseMessengerEvents(payload, pageId);
  } catch {
    return sendText(response, 400, "Invalid webhook payload");
  }

  if (events.length === 0) return sendText(response, 200, "EVENT_RECEIVED");

  try {
    const supabase = createSupabaseClient(env);
    for (const event of events) {
      const { data, error } = await supabase.rpc("record_messenger_incoming_message", {
        p_messenger_psid: event.messengerPsid,
        p_meta_message_id: event.metaMessageId,
        p_message_text: event.messageText,
        p_created_at: event.createdAt,
      });

      if (error) {
        console.error("Could not persist Messenger webhook event.", error.code || "Unknown database error.");
        return sendText(response, 500, "Could not process webhook event");
      }
      if (typeof data !== "boolean") {
        console.error("Could not persist Messenger webhook event.", "Unexpected database response.");
        return sendText(response, 500, "Could not process webhook event");
      }
    }
  } catch (error) {
    console.error(
      "Could not persist Messenger webhook event.",
      error?.code || "Server configuration or database error.",
    );
    return sendText(response, 500, "Could not process webhook event");
  }

  return sendText(response, 200, "EVENT_RECEIVED");
};

export const createMessengerWebhookHandler = ({
  env = process.env,
  createSupabaseClient = createMessengerSupabaseClient,
} = {}) => async function handler(request, response) {
  if (request.method === "GET") return verifyWebhook(request, response, env);
  if (request.method === "POST") {
    return receiveWebhook(request, response, env, createSupabaseClient);
  }

  response.setHeader("Allow", "GET, POST");
  return sendText(response, 405, "Method Not Allowed");
};

export default createMessengerWebhookHandler();
