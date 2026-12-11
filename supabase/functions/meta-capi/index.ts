
import { withSupabase } from "npm:@supabase/server@1.9.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const sha256 = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
};

const cleanCookieValue = (value: unknown) =>
  typeof value === "string" && value.length <= 512
    ? value
    : undefined;

export default {
  fetch: withSupabase(
    { auth: "none", cors: { headers: corsHeaders } },
    async (request, ctx) => {
      if (request.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
      }

      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405);
      }

      const contentLength = Number(
        request.headers.get("content-length") || 0
      );

      if (contentLength > 4096) {
        return jsonResponse({ error: "Request body is too large." }, 413);
      }

      let body: { submissionId?: unknown };

      try {
        const rawBody = await request.text();

        if (new TextEncoder().encode(rawBody).length > 4096) {
          return jsonResponse({ error: "Request body is too large." }, 413);
        }

        body = JSON.parse(rawBody);
      } catch {
        return jsonResponse({
          error: "Request body must be valid JSON.",
        }, 400);
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({
          error: "Request body must be a JSON object.",
        }, 400);
      }

      if (
        typeof body.submissionId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          body.submissionId
        )
      ) {
        return jsonResponse({
          error: "A valid order submission ID is required.",
        }, 400);
      }

      const adminClient = ctx.supabaseAdmin;
      const authorization = request.headers.get("authorization");
      const accessToken = authorization?.replace(/^Bearer\s+/i, "");

      if (!accessToken) {
        return jsonResponse({
          error: "Admin authentication is required.",
        }, 401);
      }

      const { data: authenticatedUser, error: authError } =
        await adminClient.auth.getUser(accessToken);

      if (authError || !authenticatedUser.user) {
        return jsonResponse({
          error: "Admin authentication is invalid.",
        }, 401);
      }

      const { data: adminRecord, error: adminError } =
        await adminClient
          .from("store_admins")
          .select("user_id")
          .eq("user_id", authenticatedUser.user.id)
          .maybeSingle();

      if (adminError) {
        console.error(
          "Could not verify Meta CAPI administrator access.",
          adminError.code || "Unknown database error."
        );

        return jsonResponse({
          error: "Could not verify admin access.",
        }, 500);
      }

      if (!adminRecord) {
        return jsonResponse({
          error: "Store admin access is required.",
        }, 403);
      }

      const [
        { data: submission, error: submissionError },
        { data: officialOrders, error: ordersError },
        { data: settings, error: settingsError },
      ] = await Promise.all([
        adminClient
          .from("order_submissions")
          .select(
            "id,meta_event_id,customer_name,phone,status,reviewed_at,fbp,fbc,client_user_agent,client_ip_address,event_source_url"
          )
          .eq("id", body.submissionId)
          .maybeSingle(),

        adminClient
          .from("orders")
          .select("id,product_id,quantity,unit_price,total,status")
          .eq("source_submission_id", body.submissionId),

        adminClient
          .from("meta_pixel_settings")
          .select("enabled,pixel_id,capi_token,test_event_code")
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (submissionError || ordersError || settingsError) {
        const databaseError =
          submissionError || ordersError || settingsError;

        console.error(
          "Could not load the approved order or Meta CAPI settings.",
          databaseError.code || "Unknown database error."
        );

        return jsonResponse({
          error: "Could not load the approved order tracking settings.",
        }, 500);
      }

      if (
        !submission ||
        submission.status !== "approved" ||
        !officialOrders?.length
      ) {
        return jsonResponse({
          error: "Only an approved order request can trigger Purchase.",
        }, 403);
      }

      if (
        officialOrders.some((order) => order.status === "Cancelled")
      ) {
        return jsonResponse({
          skipped: true,
          reason: "cancelled_order",
        }, 409);
      }

      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          submission.meta_event_id || ""
        )
      ) {
        return jsonResponse({
          error: "The approved order has no valid Purchase event ID.",
        }, 500);
      }

      if (!settings?.enabled) {
        return jsonResponse({ skipped: true });
      }

      if (
        !settings.pixel_id ||
        !/^\d+$/.test(settings.pixel_id) ||
        !settings.capi_token
      ) {
        return jsonResponse({
          error: "Meta CAPI is enabled but not fully configured.",
        }, 500);
      }

      const normalizedPhone = submission.phone.replace(/\D/g, "");

      const phone =
        normalizedPhone.startsWith("0") && normalizedPhone.length === 11
          ? `880${normalizedPhone.slice(1)}`
          : normalizedPhone;

      const normalizedName = submission.customer_name
        .trim()
        .toLowerCase()
        .replace(/\p{P}/gu, "")
        .normalize("NFC");

      const nameParts = normalizedName.split(/\s+/);
      const firstName = nameParts.shift() || "";
      const lastName = nameParts.join(" ");

      const userAgent = submission.client_user_agent || undefined;

      const eventSourceInput = submission.event_source_url;
      let eventSourceUrl: string | undefined;

      if (eventSourceInput) {
        try {
          const parsedReferer = new URL(eventSourceInput);

          if (!["http:", "https:"].includes(parsedReferer.protocol)) {
            throw new Error("Unsupported event source URL protocol.");
          }

          eventSourceUrl =
            `${parsedReferer.origin}${parsedReferer.pathname}`;
        } catch {
          eventSourceUrl = undefined;
        }
      }

      const userData: Record<string, unknown> = {
        country: await sha256("bd"),
      };

      if (phone) {
        userData.ph = [await sha256(phone)];
      }

      if (firstName) {
        userData.fn = [await sha256(firstName)];
      }

      if (lastName) {
        userData.ln = [await sha256(lastName)];
      }

      if (!userAgent) {
        return jsonResponse({
          error: "The browser user agent is required for a website Purchase event.",
        }, 400);
      }

      userData.client_user_agent = userAgent;

      if (
        typeof submission.client_ip_address === "string" &&
        submission.client_ip_address
      ) {
        userData.client_ip_address =
          submission.client_ip_address.split("/")[0];
      }

      const fbp = cleanCookieValue(submission.fbp);
      const fbc = cleanCookieValue(submission.fbc);

      if (fbp) userData.fbp = fbp;
      if (fbc) userData.fbc = fbc;

      if (!eventSourceUrl) {
        return jsonResponse({
          error: "The website URL is required for a Purchase event.",
        }, 400);
      }

      const itemCount = officialOrders.reduce(
        (count, order) =>
          count +
          (Number.isInteger(order.quantity)
            ? Number(order.quantity)
            : 0),
        0
      );

      const orderValue = officialOrders.reduce(
        (value, order) => value + Number(order.total),
        0
      );

      if (
        !Number.isInteger(itemCount) ||
        itemCount < 1 ||
        !Number.isFinite(orderValue) ||
        orderValue <= 0 ||
        !submission.reviewed_at ||
        !Number.isFinite(Date.parse(submission.reviewed_at))
      ) {
        return jsonResponse({
          error: "The approved order data is incomplete.",
        }, 500);
      }

      const contents = officialOrders
        .filter((order) => typeof order.product_id === "string")
        .map((order) => ({
          id: order.product_id,
          quantity: order.quantity,
          item_price: Number(order.unit_price),
        }));

      const contentIds = [
        ...new Set(contents.map((item) => item.id)),
      ];

      const customData: Record<string, unknown> = {
        currency: "BDT",
        value: Math.round(orderValue * 100) / 100,
        content_type: "product",
        num_items: itemCount,
        order_id: officialOrders
          .map((order) => order.id)
          .join(","),
      };

      if (contentIds.length) {
        customData.content_ids = contentIds;
      }

      if (contents.length) {
        customData.contents = contents;
      }

      const event: Record<string, unknown> = {
        event_name: "Purchase",
        event_time: Math.floor(
          Date.parse(submission.reviewed_at) / 1000
        ),
        event_id: submission.meta_event_id,
        action_source: "website",
        user_data: userData,
        custom_data: customData,
        event_source_url: eventSourceUrl,
      };

      const payload: Record<string, unknown> = {
        data: [event],
      };

      if (settings.test_event_code) {
        payload.test_event_code = settings.test_event_code;
      }

      // Create the event claim.
      const { error: claimError } = await adminClient
        .from("meta_capi_events")
        .insert({
          submission_id: body.submissionId,
          event_id: submission.meta_event_id,
          event_name: "Purchase",
          status: "processing",
        });

      let claimed = !claimError;
      let existingStatus: string | undefined;

      // Retry only previously failed events.
      if (claimError?.code === "23505") {
        const { data: retryClaim, error: retryClaimError } =
          await adminClient
            .from("meta_capi_events")
            .update({
              status: "processing",
              updated_at: new Date().toISOString(),
              response: null,
            })
            .eq("submission_id", body.submissionId)
            .eq("event_id", submission.meta_event_id)
            .eq("status", "failed")
            .select("submission_id")
            .maybeSingle();

        if (retryClaimError) {
          console.error(
            "Could not claim the Meta Purchase event for retry.",
            retryClaimError.code || "Unknown database error."
          );

          return jsonResponse({
            error: "Could not safely claim the Meta Purchase event.",
          }, 500);
        }

        claimed = Boolean(retryClaim);

        if (!claimed) {
          const { data: existingEvent, error: existingEventError } =
            await adminClient
              .from("meta_capi_events")
              .select("event_id,status")
              .eq("submission_id", body.submissionId)
              .maybeSingle();

          if (
            existingEventError ||
            !existingEvent ||
            existingEvent.event_id !== submission.meta_event_id
          ) {
            return jsonResponse({
              error: "Could not verify the Meta Purchase event status.",
            }, 500);
          }

          existingStatus = existingEvent.status;
        }
      } else if (claimError) {
        console.error(
          "Could not claim the Meta Purchase event.",
          claimError.code || "Unknown database error."
        );

        return jsonResponse({
          error: "Could not safely claim the Meta Purchase event.",
        }, 500);
      }

      if (!claimed) {
        return jsonResponse({
          duplicate: true,
          status: existingStatus,
          eventsReceived: existingStatus === "sent" ? 1 : 0,
          eventId: submission.meta_event_id,
        });
      }

      // Save event status and Meta response in Supabase.
      const updateEventStatus = async (
        status: "sent" | "failed" | "indeterminate",
        response?: unknown
      ) => {
        const updateData: Record<string, unknown> = {
          status,
          updated_at: new Date().toISOString(),
        };

        if (response !== undefined) {
          updateData.response = response;
        }

        const { error } = await adminClient
          .from("meta_capi_events")
          .update(updateData)
          .eq("submission_id", body.submissionId)
          .eq("event_id", submission.meta_event_id);

        if (error) {
          console.error(
            `Could not record Meta Purchase event status "${status}".`,
            error.code || "Unknown database error."
          );

          return false;
        }

        return true;
      };

      let metaResponse: Response;

      try {
        metaResponse = await fetch(
          `https://graph.facebook.com/v25.0/${encodeURIComponent(settings.pixel_id)}/events?access_token=${encodeURIComponent(settings.capi_token)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          }
        );
      } catch (error) {
        console.error(
          "Could not reach Meta Conversions API.",
          error instanceof Error ? error.name : "Unknown network error."
        );

        const saved = await updateEventStatus("indeterminate", {
          error: "network_error",
        });

        if (!saved) {
          return jsonResponse({
            error: "Meta delivery is uncertain and its status could not be recorded.",
          }, 500);
        }

        return jsonResponse({
          error: "Could not reach Meta Conversions API.",
        }, 502);
      }

      let metaResult: unknown;

      try {
        metaResult = await metaResponse.json();
      } catch {
        const saved = await updateEventStatus(
          metaResponse.ok ? "indeterminate" : "failed",
          {
            error: "invalid_meta_response",
            http_status: metaResponse.status,
          }
        );

        if (!saved) {
          return jsonResponse({
            error: "Meta's response was invalid and its status could not be recorded.",
          }, 500);
        }

        return jsonResponse({
          error: "Meta returned an invalid response for the Purchase event.",
        }, 502);
      }

      if (!metaResponse.ok) {
        const saved = await updateEventStatus("failed", metaResult);

        if (!saved) {
          return jsonResponse({
            error: "Meta rejected the Purchase event, but its status could not be recorded.",
          }, 500);
        }

        console.error(
          "Meta Conversions API rejected the Purchase event.",
          metaResponse.status
        );

        return jsonResponse({
          error: "Meta rejected the Purchase event. Check your Pixel ID and API token.",
        }, 502);
      }

      if (!metaResult || typeof metaResult !== "object") {
        const saved = await updateEventStatus(
          "indeterminate",
          { error: "unexpected_meta_response" }
        );

        if (!saved) {
          return jsonResponse({
            error: "Meta's response was unexpected and its status could not be recorded.",
          }, 500);
        }

        return jsonResponse({
          error: "Meta returned an unexpected response for the Purchase event.",
        }, 502);
      }

      const eventsReceived =
        (metaResult as Record<string, unknown>).events_received;

      if (eventsReceived !== 1) {
        const finalStatus =
          eventsReceived === 0 ? "failed" : "indeterminate";

        const saved = await updateEventStatus(
          finalStatus,
          metaResult
        );

        if (!saved) {
          return jsonResponse({
            error: "Meta did not confirm the Purchase event and its status could not be recorded.",
          }, 500);
        }

        return jsonResponse({
          error: "Meta did not confirm receipt of the Purchase event.",
        }, 502);
      }

      // Save successful Meta response.
      if (!(await updateEventStatus("sent", metaResult))) {
        return jsonResponse({
          error: "Meta accepted the Purchase event, but its status could not be recorded.",
        }, 500);
      }

      return jsonResponse({
        eventsReceived,
        eventId: submission.meta_event_id,
      });
    }
  ),
};
