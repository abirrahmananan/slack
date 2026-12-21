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

const getRoute = (request) => {
  try {
    return new URL(request.url || "/", "http://localhost").pathname;
  } catch {
    return "/api/messenger/webhook";
  }
};

const logRequest = (request) => {
  console.info(JSON.stringify({
    event: "messenger_webhook",
    phase: "request",
    method: request.method,
    route: getRoute(request),
  }));
};

const sendWebhookResponse = (request, response, status, body, errorCategory = "none") => {
  console.info(JSON.stringify({
    event: "messenger_webhook",
    phase: "response",
    method: request.method,
    route: getRoute(request),
    responseStatus: status,
    errorCategory,
  }));
  return sendText(response, status, body);
};

const sendPayloadTooLarge = (request, response) => {
  request.pause();
  response.shouldKeepAlive = false;
  response.setHeader("Connection", "close");
  return sendWebhookResponse(request, response, 413, "Payload Too Large", "payload_too_large");
};

const constantTimeEqual = (left, right) => {
  const leftBytes = Buffer.from(left, "utf8");
  const rightBytes = Buffer.from(right, "utf8");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
};

const createVerificationDiagnostic = (mode, verifyToken, challenge, expectedToken) => {
  const runtimeTokenPresent =
    typeof expectedToken === "string" && expectedToken.trim().length > 0;
  const incomingTokenPresent =
    typeof verifyToken === "string" && verifyToken.length > 0;

  return {
    runtimeTokenPresent,
    incomingTokenPresent,
    exactMatch: runtimeTokenPresent
      && incomingTokenPresent
      && constantTimeEqual(verifyToken, expectedToken),
    modeValid: mode === "subscribe",
    challengePresent: typeof challenge === "string" && challenge.trim().length > 0,
  };
};

const logVerificationDiagnostic = (mode, verifyToken, challenge, expectedToken) => {
  console.info(JSON.stringify(
    createVerificationDiagnostic(mode, verifyToken, challenge, expectedToken),
  ));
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

const recordWebhookActivity = async (supabase, eventType, message, metadata = {}) => {
  const { error } = await supabase.from("ai_activity_logs").insert({
    event_type: eventType,
    message,
    metadata,
  });
  if (error) throw error;
};

const verifyWebhook = async (request, response, env, createSupabaseClient) => {
  let url;
  try {
    url = new URL(request.url || "/", "http://localhost");
  } catch {
    logVerificationDiagnostic(null, null, null, env.META_VERIFY_TOKEN);
    return sendWebhookResponse(request, response, 403, "Forbidden", "query_parse_failed");
  }

  const mode = url.searchParams.get("hub.mode");
  const verifyToken = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expectedToken = env.META_VERIFY_TOKEN;
  logVerificationDiagnostic(mode, verifyToken, challenge, expectedToken);

  if (mode !== "subscribe") {
    return sendWebhookResponse(request, response, 403, "Forbidden", "mode_invalid");
  }
  if (typeof expectedToken !== "string" || expectedToken.trim().length === 0) {
    return sendWebhookResponse(request, response, 403, "Forbidden", "environment_variable_missing");
  }
  if (verifyToken === null || verifyToken.length === 0) {
    return sendWebhookResponse(request, response, 403, "Forbidden", "verify_token_missing");
  }
  if (challenge === null || challenge.trim().length === 0) {
    return sendWebhookResponse(request, response, 403, "Forbidden", "challenge_missing");
  }
  if (!constantTimeEqual(verifyToken, expectedToken)) {
    return sendWebhookResponse(request, response, 403, "Forbidden", "verify_token_mismatch");
  }

  try {
    const supabase = createSupabaseClient(env);
    await recordWebhookActivity(
      supabase,
      "messenger_webhook_verified",
      "Messenger webhook verification challenge accepted.",
      { verification_method: "meta_get_challenge" },
    );
  } catch {
    return sendWebhookResponse(
      request,
      response,
      500,
      "Webhook verification could not be recorded",
      "verification_record_failed",
    );
  }

  return sendWebhookResponse(request, response, 200, challenge, "verification_success");
};

const receiveWebhook = async (request, response, env, createSupabaseClient) => {
  const signature = request.headers?.["x-hub-signature-256"];
  const signatureMatch = typeof signature === "string"
    ? /^sha256=([a-f0-9]{64})$/i.exec(signature)
    : null;
  if (!signatureMatch) {
    return sendWebhookResponse(request, response, 401, "Unauthorized", "signature_missing_or_malformed");
  }

  const appSecret = env.META_APP_SECRET;
  if (!appSecret) {
    return sendWebhookResponse(request, response, 500, "Webhook is not configured", "configuration_missing");
  }

  let rawBody;
  try {
    rawBody = await readRawBody(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return sendPayloadTooLarge(request, response);
    }
    return sendWebhookResponse(request, response, 400, "Invalid request body", "body_read_failed");
  }

  const expectedSignature = createHmac("sha256", appSecret).update(rawBody).digest();
  const receivedSignature = Buffer.from(signatureMatch[1], "hex");
  if (!timingSafeEqual(expectedSignature, receivedSignature)) {
    return sendWebhookResponse(request, response, 401, "Unauthorized", "signature_invalid");
  }

  let supabase;
  try {
    supabase = createSupabaseClient(env);
    await recordWebhookActivity(
      supabase,
      "messenger_webhook_post_received",
      "Received a signed Messenger webhook POST.",
      { body_bytes: rawBody.length },
    );
  } catch {
    return sendWebhookResponse(
      request,
      response,
      500,
      "Could not record webhook delivery",
      "post_activity_record_failed",
    );
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return sendWebhookResponse(request, response, 400, "Invalid JSON payload", "invalid_json");
  }

  if (
    !payload
    || typeof payload !== "object"
    || Array.isArray(payload)
    || payload.object !== "page"
    || !Array.isArray(payload.entry)
  ) {
    return sendWebhookResponse(request, response, 400, "Unsupported webhook object", "unsupported_payload");
  }

  const pageId = env.META_PAGE_ID;
  if (!pageId) {
    return sendWebhookResponse(request, response, 500, "Webhook is not configured", "configuration_missing");
  }

  let events;
  try {
    events = parseMessengerEvents(payload, pageId);
  } catch {
    return sendWebhookResponse(request, response, 400, "Invalid webhook payload", "invalid_payload");
  }

  if (events.length === 0) return sendWebhookResponse(request, response, 200, "EVENT_RECEIVED");

  try {
    for (const event of events) {
      const { data, error } = await supabase.rpc("record_messenger_incoming_message", {
        p_messenger_psid: event.messengerPsid,
        p_meta_message_id: event.metaMessageId,
        p_message_text: event.messageText,
        p_created_at: event.createdAt,
      });

      if (error) {
        return sendWebhookResponse(request, response, 500, "Could not process webhook event", "message_persist_failed");
      }
      if (typeof data !== "boolean") {
        return sendWebhookResponse(
          request,
          response,
          500,
          "Could not process webhook event",
          "message_persist_response_invalid",
        );
      }
    }
  } catch {
    return sendWebhookResponse(request, response, 500, "Could not process webhook event", "message_persist_failed");
  }

  return sendWebhookResponse(request, response, 200, "EVENT_RECEIVED");
};

export const createMessengerWebhookHandler = ({
  env = process.env,
  createSupabaseClient = createMessengerSupabaseClient,
} = {}) => async function handler(request, response) {
  logRequest(request);
  try {
    if (request.method === "GET") {
      return await verifyWebhook(request, response, env, createSupabaseClient);
    }
    if (request.method === "POST") {
      return await receiveWebhook(request, response, env, createSupabaseClient);
    }

    response.setHeader("Allow", "GET, POST");
    return sendWebhookResponse(request, response, 405, "Method Not Allowed", "method_not_allowed");
  } catch {
    return sendWebhookResponse(request, response, 500, "Internal server error", "unexpected_error");
  }
};

export default createMessengerWebhookHandler();
