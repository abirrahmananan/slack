import { createMessengerSupabaseClient } from "./supabase.js";

const isConfigured = (value) =>
  typeof value === "string" && value.trim().length > 0;

const sendJson = (response, status, body) => {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
};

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
    lastIncomingMessageAt: null,
    automaticRepliesActive: false,
  };

  if (databaseConfigured) {
    try {
      const supabase = createSupabaseClient({
        ...env,
        SUPABASE_SECRET_KEY: supabaseKey,
      });
      const { data, error } = await supabase
        .from("messenger_messages")
        .select("created_at")
        .eq("direction", "incoming")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error(
          "Could not check Messenger status database connection.",
          error.code || "Unknown database error.",
        );
      } else {
        status.databaseConnected = true;
        if (
          typeof data?.created_at === "string"
          && !Number.isNaN(Date.parse(data.created_at))
        ) {
          status.lastIncomingMessageAt = data.created_at;
        }
      }
    } catch (error) {
      console.error(
        "Could not check Messenger status database connection.",
        error?.code || "Server configuration or database error.",
      );
    }
  }

  return sendJson(response, 200, status);
};

export default createMessengerStatusHandler();
