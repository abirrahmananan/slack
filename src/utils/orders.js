import { supabase } from "../lib/supabase";

const ORDERS_STORAGE_KEY = "shoulder-slack-orders";

export const getOrders = () => {
  try {
    return JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
};

const mapOrder = (order) => ({
  id: order.id,
  productId: order.product_id,
  customerName: order.customer_name,
  phone: order.phone,
  address: order.address,
  productName: order.product_name,
  productImage: order.product_image,
  quantity: order.quantity,
  size: order.size,
  selectedOptions: order.selected_options || {},
  unitPrice: Number(order.unit_price),
  deliveryCharge: Number(order.delivery_charge),
  total: Number(order.total),
  status: order.status,
  createdAt: order.created_at,
});

const mapOrderSubmission = (submission) => ({
  id: submission.id,
  customerName: submission.customer_name,
  phone: submission.phone,
  address: submission.address,
  items: submission.items.map((item) => ({
    productName: item.product_name,
    productImage: item.product_image,
    quantity: item.quantity,
    size: item.size,
    selectedOptions: item.selected_options || {},
    unitPrice: Number(item.unit_price),
    deliveryCharge: Number(item.delivery_charge),
    total: Number(item.total),
  })),
  total: Number(submission.total),
  status: submission.status,
  createdAt: submission.created_at,
});

export const loadOrders = async () => {
  if (!supabase) return getOrders();

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data.map(mapOrder);
};

export const loadOrderSubmissions = async () => {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("order_submissions")
    .select("id,customer_name,phone,address,items,total,status,created_at")
    .eq("status", "pending_review")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data.map(mapOrderSubmission);
};

const getOrderSubmissionError = async (error) => {
  const response = error?.context;
  if (!response || typeof response.clone !== "function") return error;

  try {
    const body = await response.clone().json();
    const message = typeof body?.error === "string"
      ? body.error
      : typeof body?.message === "string"
        ? body.message
        : "";
    if (message) return new Error(message);
  } catch {
    return new Error(`Checkout could not process the request (HTTP ${response.status}). Please try again or contact the store.`);
  }

  return new Error(`Checkout could not process the request (HTTP ${response.status}). Please try again or contact the store.`);
};

export const submitOrderForReview = async ({
  customerName,
  phone,
  address,
  items,
  turnstileToken,
  honeypot,
  idempotencyKey,
  attribution,
}) => {
  if (!supabase) throw new Error("Secure order submission is unavailable because Supabase is not configured.");

  const { data, error } = await supabase.functions.invoke("place-order", {
    body: {
      customerName,
      phone,
      address,
      items,
      turnstileToken,
      honeypot,
      idempotencyKey,
      attribution,
    },
  });

  if (error) throw await getOrderSubmissionError(error);
  if (data?.error) throw new Error(data.error);
  return data;
};

export const approveOrderSubmission = async (submissionId) => {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc("approve_order_submission", {
    p_submission_id: submissionId,
  });
  if (error) throw error;
  if (!data?.[0]?.submission_id || !data?.[0]?.order_ids?.length) {
    throw new Error("Approval did not create an order.");
  }
  return data[0];
};

export const rejectOrderSubmission = async (submissionId) => {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.rpc("reject_order_submission", {
    p_submission_id: submissionId,
  });
  if (error) throw error;
};

export const updateOrderStatus = async (orderId, status) => {
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Order not found or not allowed to update it.");
    return null;
  }

  const orders = getOrders().map((order) =>
    order.id === orderId ? { ...order, status } : order,
  );

  localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  return orders;
};

export const editOrder = async ({
  id,
  customerName,
  phone,
  address,
  productId,
  quantity,
  size,
  selectedOptions = {},
  unitPrice,
  deliveryCharge,
  status,
}) => {
  if (!supabase) {
    const orders = getOrders().map((order) => {
      if (order.id !== id) return order;
      const total = Number(unitPrice) * Number(quantity) + Number(deliveryCharge);
      return {
        ...order,
        customerName: customerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        productId,
        quantity: Number(quantity),
        size: size || null,
        selectedOptions,
        unitPrice: Number(unitPrice),
        deliveryCharge: Number(deliveryCharge),
        total,
        status,
      };
    });
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    return orders;
  }

  const { error } = await supabase.rpc("edit_order", {
    p_order_id: id,
    p_customer_name: customerName,
    p_phone: phone,
    p_address: address,
    p_product_id: productId || null,
    p_quantity: Number(quantity),
    p_size: size || null,
    p_selected_options: selectedOptions,
    p_unit_price: Number(unitPrice),
    p_delivery_charge: Number(deliveryCharge),
    p_status: status,
  });
  if (error) throw error;
  return null;
};

export const deleteOrder = async (orderId) => {
  if (!supabase) {
    const orders = getOrders().filter((order) => order.id !== orderId);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    return orders;
  }

  const { data, error } = await supabase
    .from("orders")
    .delete()
    .eq("id", orderId)
    .select("id")
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("Order was not found or you are not allowed to delete it.");
  return null;
};