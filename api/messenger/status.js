import { createMessengerSupabaseClient } from "./supabase.js";

const isConfigured = (value) =>
  typeof value === "string" && value.trim().length > 0;

const sendJson = (response, status, body) => {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
};

const getLatestTimestamp = (data) =>
  typeof data?.created_at === "string" && !Number.isNaN(Date.parse(data.created_at))
    ? data.created_at
    : null;

const getLatestActivity = (supabase, eventType) =>
  supabase
    .from("ai_activity_logs")
    .select("created_at")
    .eq("event_type", eventType)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

export const createMessengerStatusHandler = ({
  env = process.env,
  createSupabaseClient = createMessengerSupabaseClient,
} = {}) => async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  const supabaseUrl = env.SUPABASE_URL;
  const supabaseKey = isConfigured(env.SUPABASE_SECRET_KEY)
    ? env.SUPABASE_SECRET_KEY
    : env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseConfigured = isConfigured(supabaseUrl) && isConfigured(supabaseKey);
  const status = {
    apiStatus: "available",
    databaseConfigured,
    databaseConnected: false,
    metaConfigured: [
      env.META_PAGE_ID,
      env.META_APP_SECRET,
      env.META_VERIFY_TOKEN,
    ].every(isConfigured),
    pageAccessTokenConfigured: isConfigured(env.META_PAGE_ACCESS_TOKEN),
    webhookVerified: false,
    webhookVerifiedAt: null,
    lastIncomingPostAt: null,
    lastIncomingMessageAt: null,
    automaticRepliesActive: false,
  };

  if (databaseConfigured) {
    try {
      const supabase = createSupabaseClient({
        ...env,
        SUPABASE_SECRET_KEY: supabaseKey,
      });
      const [messages, verification, incomingPosts] = await Promise.all([
        supabase
          .from("messenger_messages")
          .select("created_at")
          .eq("direction", "incoming")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        getLatestActivity(supabase, "messenger_webhook_verified"),
        getLatestActivity(supabase, "messenger_webhook_post_received"),
      ]);

      if (messages.error || verification.error || incomingPosts.error) {
        console.error("Could not check Messenger status database connection.", "database_query_failed");
      } else {
        status.databaseConnected = true;
        status.lastIncomingMessageAt = getLatestTimestamp(messages.data);
        status.webhookVerifiedAt = getLatestTimestamp(verification.data);
        status.webhookVerified = Boolean(status.webhookVerifiedAt);
        status.lastIncomingPostAt = getLatestTimestamp(incomingPosts.data);
      }
    } catch {
      console.error("Could not check Messenger status database connection.", "database_check_failed");
    }
  }

  return sendJson(response, 200, status);
};

export default createMessengerStatusHandler();
