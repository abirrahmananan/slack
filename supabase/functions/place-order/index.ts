import { withSupabase } from "npm:@supabase/server@1.9.1";
import { getClientIpAddress } from "../_shared/client-ip.js";
import { parseSelectedOptions, validateProductChoices } from "./productChoices.js";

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

const cleanString = (value: unknown, maxLength: number) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
    ? value.trim()
    : null;

const cleanAttributionValue = (value: unknown) =>
  typeof value === "string" && value.length <= 512 ? value : null;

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

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 32_000) {
    return jsonResponse({ error: "Order request is too large." }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 32_000) {
      return jsonResponse({ error: "Order request is too large." }, 413);
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Request body must be a JSON object." }, 400);
  }

  if (typeof body.honeypot === "string" && body.honeypot.trim()) {
    return jsonResponse({ error: "Order request could not be verified." }, 400);
  }

  const customerName = cleanString(body.customerName, 100);
  const phoneInput = cleanString(body.phone, 40);
  const address = cleanString(body.address, 500);
  const idempotencyKey = cleanString(body.idempotencyKey, 36);
  const turnstileToken = cleanString(body.turnstileToken, 2048);
  if (!customerName || customerName.length < 2 || !phoneInput || !address || address.length < 8) {
    return jsonResponse({ error: "Enter a valid name, phone number, and delivery address." }, 400);
  }
  if (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return jsonResponse({ error: "Order request identifier is invalid. Refresh checkout and try again." }, 400);
  }
  if (!turnstileToken) {
    return jsonResponse({ error: "Complete human verification and try again." }, 400);
  }

  const phoneDigits = phoneInput.replace(/\D/g, "");
  const internationalPhone = phoneDigits.startsWith("880") ? phoneDigits.slice(3) : "";
  const localPhone = internationalPhone
    ? (internationalPhone.startsWith("0") ? internationalPhone : `0${internationalPhone}`)
    : phoneDigits;
  if (!/^01[3-9]\d{8}$/.test(localPhone)) {
    return jsonResponse({ error: "Enter a valid Bangladesh mobile number." }, 400);
  }
  const phone = localPhone;

  const rawItems = body.items;
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 20) {
    return jsonResponse({ error: "Your cart is empty or contains too many items." }, 400);
  }

  const requestedItems: Array<{
    productId: string;
    quantity: number;
    size: string | null;
    selectedOptions: Record<string, string>;
  }> = [];
  for (const item of rawItems) {
    if (!item || typeof item !== "object") {
      return jsonResponse({ error: "One or more cart items are invalid." }, 400);
    }
    const candidate = item as Record<string, unknown>;
    const productId = cleanString(candidate.productId, 36);
    const quantity = candidate.quantity;
    const size = candidate.size === null || candidate.size === undefined
      ? null
      : cleanString(candidate.size, 80);
    const selectedOptions = parseSelectedOptions(candidate.selectedOptions);
    if (
      !productId
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)
      || !Number.isInteger(quantity)
      || Number(quantity) < 1
      || Number(quantity) > 10
      || (candidate.size !== null && candidate.size !== undefined && !size)
      || !selectedOptions
    ) {
      return jsonResponse({ error: "One or more cart items are invalid. Review the cart and try again." }, 400);
    }
    requestedItems.push({
      productId: productId.toLowerCase(),
      quantity: Number(quantity),
      size,
      selectedOptions,
    });
  }

  const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!turnstileSecret) {
    console.error("Secure order submission is missing Turnstile configuration.");
    return jsonResponse({ error: "Secure checkout is not configured. Please contact the store." }, 503);
  }

  let turnstileResult: { success?: boolean; hostname?: string };
  try {
    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: turnstileSecret, response: turnstileToken }),
    });
    if (!verifyResponse.ok) {
      console.error("Turnstile verification endpoint returned an error.", verifyResponse.status);
      return jsonResponse({ error: "Human verification is temporarily unavailable. Please try again." }, 502);
    }
    turnstileResult = await verifyResponse.json();
  } catch (error) {
    console.error(
      "Could not verify the Turnstile token.",
      error instanceof Error ? error.name : "Unknown verification error.",
    );
    return jsonResponse({ error: "Human verification is temporarily unavailable. Please try again." }, 502);
  }
  if (!turnstileResult.success || !turnstileResult.hostname) {
    return jsonResponse({ error: "Human verification expired or failed. Please try again." }, 400);
  }

  const attribution = body.attribution && typeof body.attribution === "object"
    ? body.attribution as Record<string, unknown>
    : {};
  const origin = request.headers.get("origin");
  let eventSourceUrl: string | null = null;
  const submittedEventSourceUrl = cleanString(attribution.eventSourceUrl, 2048);
  if (origin && submittedEventSourceUrl) {
    try {
      const parsedOrigin = new URL(origin);
      const submittedUrl = new URL(submittedEventSourceUrl);
      if (
        ["http:", "https:"].includes(parsedOrigin.protocol)
        && ["http:", "https:"].includes(submittedUrl.protocol)
        && parsedOrigin.hostname === turnstileResult.hostname
        && submittedUrl.origin === parsedOrigin.origin
      ) {
        eventSourceUrl = `${submittedUrl.origin}${submittedUrl.pathname}`;
      }
    } catch {
      eventSourceUrl = null;
    }
  }
  if (!eventSourceUrl) {
    return jsonResponse({ error: "Checkout must be submitted from the verified store website." }, 400);
  }

  const adminClient = ctx.supabaseAdmin;
  const { data: existingSubmission, error: existingError } = await adminClient
    .from("order_submissions")
    .select("id,phone,status,meta_event_id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existingError) {
    console.error("Could not check the order idempotency key.", existingError.code || "Unknown database error.");
    return jsonResponse({ error: "Could not securely validate the order. Please try again." }, 500);
  }
  if (existingSubmission) {
    if (existingSubmission.phone !== phone) {
      return jsonResponse({ error: "Order request identifier has already been used." }, 409);
    }
    return jsonResponse({
      submissionId: existingSubmission.id,
      eventId: existingSubmission.meta_event_id,
      status: existingSubmission.status,
      message: "Order request was already received.",
    }, 200);
  }

  const { count, error: rateLimitError } = await adminClient
    .from("order_submissions")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (rateLimitError) {
    console.error("Could not apply the order submission rate limit.", rateLimitError.code || "Unknown database error.");
    return jsonResponse({ error: "Could not securely validate the order. Please try again." }, 500);
  }
  if ((count || 0) >= 3) {
    return jsonResponse({ error: "Too many recent order attempts for this phone number. Please contact the store." }, 429);
  }

  const productIds = [...new Set(requestedItems.map((item) => item.productId))];
  const { data: products, error: productsError } = await adminClient
    .from("products")
    .select("id,name,image,type,price,stock,delivery_charge,size_options,option_groups")
    .in("id", productIds);
  if (productsError) {
    console.error("Could not verify checkout products.", productsError.code || "Unknown database error.");
    return jsonResponse({ error: "Could not verify product availability. Please try again." }, 500);
  }
  const productById = new Map((products || []).map((product) => [product.id, product]));
  const requestedStock = new Map<string, number>();
  for (const item of requestedItems) {
    const product = productById.get(item.productId);
    if (!product || Number(product.stock) < 1) {
      return jsonResponse({ error: "A selected product is no longer available. Refresh the page and review your cart." }, 409);
    }
    const choiceValidation = validateProductChoices(
      product.size_options,
      product.option_groups,
      item.size,
      item.selectedOptions,
    );
    if (choiceValidation === "invalid-catalog") {
      console.error("A catalog product has invalid choice settings.", product.id);
      return jsonResponse({ error: "A product's choices could not be verified. Please contact the store." }, 500);
    }
    if (choiceValidation === "invalid-selection") {
      return jsonResponse({ error: "Select valid choices for each product in your cart." }, 400);
    }
    if (!Number.isFinite(Number(product.price)) || Number(product.price) <= 0) {
      console.error("A catalog product has an invalid price.", product.id);
      return jsonResponse({ error: "A product price could not be verified. Please contact the store." }, 500);
    }
    requestedStock.set(item.productId, (requestedStock.get(item.productId) || 0) + item.quantity);
  }
  for (const [productId, quantity] of requestedStock) {
    if (Number(productById.get(productId)?.stock) < quantity) {
      return jsonResponse({ error: "There is not enough stock for one or more items. Refresh the page and try again." }, 409);
    }
  }

  const deliveryCharge = Math.max(...requestedItems.map((item) =>
    Math.max(0, Number(productById.get(item.productId)?.delivery_charge) || 0)
  ));
  let total = 0;
  const verifiedItems = requestedItems.map((item, index) => {
    const product = productById.get(item.productId)!;
    const unitPrice = Math.round(Number(product.price) * 100) / 100;
    const itemDeliveryCharge = index === 0 ? deliveryCharge : 0;
    const itemTotal = Math.round((unitPrice * item.quantity + itemDeliveryCharge) * 100) / 100;
    total = Math.round((total + itemTotal) * 100) / 100;
    return {
      product_id: product.id,
      product_name: product.name,
      product_image: product.image,
      quantity: item.quantity,
      size: item.size,
      selected_options: item.selectedOptions,
      unit_price: unitPrice,
      delivery_charge: itemDeliveryCharge,
      total: itemTotal,
    };
  });
  if (!Number.isFinite(total) || total <= 0 || total > 99_999_999.99) {
    return jsonResponse({ error: "The order total is outside the supported range." }, 400);
  }

  const { data: submission, error: insertError } = await adminClient
    .from("order_submissions")
    .insert({
      idempotency_key: idempotencyKey,
      customer_name: customerName,
      phone,
      address,
      items: verifiedItems,
      total,
      fbp: cleanAttributionValue(attribution.fbp),
      fbc: cleanAttributionValue(attribution.fbc),
      client_user_agent: cleanAttributionValue(attribution.userAgent)
        || request.headers.get("user-agent")?.slice(0, 512)
        || null,
      client_ip_address: getClientIpAddress(request.headers.get("x-forwarded-for")),
      event_source_url: eventSourceUrl,
    })
    .select("id,meta_event_id")
    .single();
  if (insertError) {
    if (insertError.code === "23505") {
      const { data: duplicate, error: duplicateError } = await adminClient
        .from("order_submissions")
        .select("id,phone,status,meta_event_id")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (duplicateError) {
        console.error("Could not retrieve the duplicate order request.", duplicateError.code || "Unknown database error.");
        return jsonResponse({ error: "Could not confirm your order request. Please contact the store." }, 500);
      }
      if (duplicate?.phone === phone) {
        return jsonResponse({
          submissionId: duplicate.id,
          eventId: duplicate.meta_event_id,
          status: duplicate.status,
          message: "Order request was already received.",
        }, 200);
      }
      return jsonResponse({ error: "Order request identifier has already been used." }, 409);
    }
    console.error("Could not save the order for review.", insertError.code || "Unknown database error.");
    return jsonResponse({ error: "Could not save your order request. Please try again." }, 500);
  }

  return jsonResponse({
    submissionId: submission.id,
    eventId: submission.meta_event_id,
    status: "pending_review",
    message: "Order request received for review.",
  }, 201);
    },
  ),
};
