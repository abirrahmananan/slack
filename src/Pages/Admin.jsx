import React, { useCallback, useEffect, useState } from "react";
import {
  approveOrderSubmission,
  deleteOrder,
  editOrder,
  getOrders,
  loadOrderSubmissions,
  loadOrders,
  rejectOrderSubmission,
  updateOrderStatus,
} from "../utils/orders";
import { addProduct, deleteProduct, getProducts, loadProducts, updateProduct, uploadProductImage, uploadProductVideo } from "../utils/products";
import { getHeroImages, loadHeroImages, saveHeroImages } from "../utils/siteSettings";
import { notifyMetaPixelSettingsChanged, sendMetaCapiPurchase } from "../utils/metaPixel";
import { supabase } from "../lib/supabase";
import { getCategories, getCategorySlug, saveCategories } from "../utils/categories";
import {
  getCategoryProductTypeId,
  getProductTypeLabel,
  inferProductTypeFromCategoryName,
  isCustomCategoryProductType,
} from "../utils/productTypes";
import { convertImageToWebP } from "../utils/media";
import {
  getNavbarPages,
  loadNavbarConfiguration,
  saveNavbarPages,
} from "../utils/navigation";
import TagInput from "../components/TagInput";
import ProductChoices from "../components/ProductChoices";
import {
  DEFAULT_SHIRT_SIZE_OPTIONS,
  getProductSizeOptions,
  normalizeOptionTags,
  normalizeProductOptionGroups,
} from "../utils/productOptions";

const formatOrderDate = (createdAt) => {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
};

const formatOrderTime = (createdAt) => {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(date);
};

const formatSelectedOptions = (options = {}) =>
  Object.entries(options).map(([name, value]) => `${name}: ${value}`).join(", ");

const getOrderDateKey = (createdAt) => {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "unknown";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

const formatOrderDay = (dateKey) => {
  if (dateKey === "unknown") return "Date unavailable";
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { dateStyle: "full" })
    .format(new Date(year, month - 1, day, 12));
};

const getMetaPixelSettingsError = (error, action) => {
  const message = error?.message || "Unknown Supabase error.";
  if (error?.code === "PGRST205" || message.includes("meta_pixel_settings")) {
    return `Supabase cannot find the Meta Pixel settings table. Run supabase/setup.sql in your Supabase Dashboard's SQL Editor, make sure it completes successfully, then refresh this page. The setup script also reloads the API schema cache. Details: ${message}`;
  }
  return `Could not ${action} Meta Pixel settings: ${message}`;
};

const Admin = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecked, setAuthChecked] = useState(!supabase);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState(supabase ? "" : "Supabase is not configured. Check the VITE_SUPABASE environment variables.");
  const [activeMenu, setActiveMenu] = useState("Dashboard");
  const [orders, setOrders] = useState(getOrders);
  const [ordersError, setOrdersError] = useState("");
  const [ordersNotice, setOrdersNotice] = useState("");
  const [editingOrder, setEditingOrder] = useState(null);
  const [isSavingEditedOrder, setIsSavingEditedOrder] = useState(false);
  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const isLoadingOrders = isAuthenticated && !hasLoadedOrders;
  const [orderSubmissions, setOrderSubmissions] = useState([]);
  const [submissionsError, setSubmissionsError] = useState("");
  const [submissionsNotice, setSubmissionsNotice] = useState("");
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(true);
  const [reviewingSubmissionId, setReviewingSubmissionId] = useState("");
  const [purchaseRetryId, setPurchaseRetryId] = useState("");
  const [products, setProducts] = useState(getProducts);
  const [editingProduct, setEditingProduct] = useState(null);
  const [hasSizeOptions, setHasSizeOptions] = useState(false);
  const [sizeOptions, setSizeOptions] = useState([]);
  const [hasOptionGroups, setHasOptionGroups] = useState(false);
  const [optionGroups, setOptionGroups] = useState([]);
  const [search, setSearch] = useState("");
  const [productError, setProductError] = useState("");
  const [productNotice, setProductNotice] = useState("");
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [heroImages, setHeroImages] = useState(getHeroImages);
  const [heroImageError, setHeroImageError] = useState("");
  const [heroImageNotice, setHeroImageNotice] = useState("");
  const [isSavingHeroImage, setIsSavingHeroImage] = useState(false);
  const [categories, setCategories] = useState(getCategories);
  const [categoryName, setCategoryName] = useState("");
  const [categoryNameEdits, setCategoryNameEdits] = useState({});
  const [categoryError, setCategoryError] = useState("");
  const [categoryNotice, setCategoryNotice] = useState("");
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [navbarPages, setNavbarPages] = useState(getNavbarPages);
  const [navbarError, setNavbarError] = useState("");
  const [navbarNotice, setNavbarNotice] = useState("");
  const [isSavingNavbar, setIsSavingNavbar] = useState(false);
  const [isLoadingNavbar, setIsLoadingNavbar] = useState(true);
  const [hasLoadedNavbar, setHasLoadedNavbar] = useState(false);
  const [metaPixelSettings, setMetaPixelSettings] = useState({
    enabled: false,
    pixelId: "",
    testEventCode: "",
    capiToken: "",
    hasCapiToken: false,
  });
  const [metaPixelError, setMetaPixelError] = useState("");
  const [metaPixelNotice, setMetaPixelNotice] = useState("");
  const [hasLoadedMetaPixelSettings, setHasLoadedMetaPixelSettings] = useState(false);

  const setProductChoiceFields = (product = null) => {
    const sizes = getProductSizeOptions(product);
    const groups = product?.optionGroups || [];
    setSizeOptions(sizes);
    setHasSizeOptions(sizes.length > 0);
    setOptionGroups(groups.map((group) => ({ name: group.name, values: [...group.values] })));
    setHasOptionGroups(groups.length > 0);
  };
  const [isSavingMetaPixel, setIsSavingMetaPixel] = useState(false);
  const [aiAgentTab, setAiAgentTab] = useState("Overview");
  const [aiAgentSettings, setAiAgentSettings] = useState({
    enabled: false,
    automatic_replies: false,
  });
  const [aiAgentStats, setAiAgentStats] = useState({
    conversations: 0,
    customers: 0,
    incomingMessages: 0,
    outgoingMessages: 0,
    pendingHandoffs: 0,
    pendingLearning: 0,
  });
  const [aiRecentActivity, setAiRecentActivity] = useState([]);
  const [aiAgentError, setAiAgentError] = useState("");
  const [aiAgentNotice, setAiAgentNotice] = useState("");
  const [hasLoadedAiAgent, setHasLoadedAiAgent] = useState(false);
  const [hasLoadedAiAgentData, setHasLoadedAiAgentData] = useState(false);
  const [isSavingAiAgent, setIsSavingAiAgent] = useState(false);
  const [messengerStatus, setMessengerStatus] = useState(null);
  const [messengerStatusError, setMessengerStatusError] = useState("");
  const [isLoadingMessengerStatus, setIsLoadingMessengerStatus] = useState(false);

  const refreshMessengerStatus = useCallback(async () => {
    setIsLoadingMessengerStatus(true);
    setMessengerStatusError("");

    try {
      const response = await fetch("/api/messenger/status", { cache: "no-store" });
      if (!response.ok) throw new Error("Status API request failed.");

      const status = await response.json();
      const booleanFields = [
        "databaseConfigured",
        "databaseConnected",
        "metaConfigured",
        "pageAccessTokenConfigured",
        "webhookVerified",
        "automaticRepliesActive",
      ];
      const timestampFields = [
        "webhookVerifiedAt",
        "lastIncomingPostAt",
        "lastIncomingMessageAt",
      ];
      if (
        status?.apiStatus !== "available"
        || booleanFields.some((field) => typeof status[field] !== "boolean")
        || timestampFields.some((field) => (
          status[field] !== null
          && (
            typeof status[field] !== "string"
            || Number.isNaN(Date.parse(status[field]))
          )
        ))
        || status.webhookVerified !== Boolean(status.webhookVerifiedAt)
      ) {
        throw new Error("Status API response was invalid.");
      }

      setMessengerStatus(status);
    } catch {
      setMessengerStatus(null);
      setMessengerStatusError("Messenger status is temporarily unavailable. Please try again.");
    } finally {
      setIsLoadingMessengerStatus(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadHeroImages()
      .then((images) => {
        if (active) setHeroImages(images);
      })
      .catch((error) => {
        if (active) setHeroImageError(`Could not load home hero images: ${error.message}`);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || activeMenu !== "Meta Pixel+CAPI") return undefined;

    let active = true;
    supabase
      .from("meta_pixel_settings")
      .select("enabled,pixel_id,test_event_code,has_capi_token")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) throw error;
        if (!active) return;
        setMetaPixelSettings({
          enabled: data?.enabled || false,
          pixelId: data?.pixel_id || "",
          testEventCode: data?.test_event_code || "",
          capiToken: "",
          hasCapiToken: data?.has_capi_token || false,
        });
      })
      .catch((error) => {
        if (active) setMetaPixelError(getMetaPixelSettingsError(error, "load"));
      })
      .finally(() => {
        if (active) setHasLoadedMetaPixelSettings(true);
      });

    return () => {
      active = false;
    };
  }, [activeMenu, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || activeMenu !== "AI Sales Agent" || !supabase) return undefined;

    let active = true;

    const loadAiAgentDashboard = async () => {
      setAiAgentError("");
      setHasLoadedAiAgent(false);
      setHasLoadedAiAgentData(false);
      setAiAgentStats({
        conversations: 0,
        customers: 0,
        incomingMessages: 0,
        outgoingMessages: 0,
        pendingHandoffs: 0,
        pendingLearning: 0,
      });
      setAiAgentSettings({ enabled: false, automatic_replies: false });
      setAiRecentActivity([]);
      try {
        const [
          conversations,
          customers,
          incomingMessages,
          outgoingMessages,
          pendingHandoffs,
          pendingLearning,
          settings,
          activity,
        ] = await Promise.all([
          supabase.from("messenger_conversations").select("id", { count: "exact", head: true }),
          supabase.from("messenger_customers").select("id", { count: "exact", head: true }),
          supabase.from("messenger_messages").select("id", { count: "exact", head: true }).eq("direction", "incoming"),
          supabase.from("messenger_messages").select("id", { count: "exact", head: true }).eq("direction", "outgoing"),
          supabase.from("messenger_conversations").select("id", { count: "exact", head: true }).eq("handoff_status", "human"),
          supabase.from("ai_learning_candidates").select("id", { count: "exact", head: true }).eq("status", "pending"),
          supabase.from("ai_agent_settings").select("enabled,automatic_replies").eq("id", 1).maybeSingle(),
          supabase.from("ai_activity_logs").select("id,event_type,message,created_at").order("created_at", { ascending: false }).limit(6),
        ]);

        const results = [conversations, customers, incomingMessages, outgoingMessages, pendingHandoffs, pendingLearning, settings, activity];
        const failed = results.find((result) => result.error);
        if (failed?.error) throw failed.error;
        if (!active) return;

        setAiAgentStats({
          conversations: conversations.count || 0,
          customers: customers.count || 0,
          incomingMessages: incomingMessages.count || 0,
          outgoingMessages: outgoingMessages.count || 0,
          pendingHandoffs: pendingHandoffs.count || 0,
          pendingLearning: pendingLearning.count || 0,
        });
        setAiAgentSettings({
          enabled: settings.data?.enabled || false,
          automatic_replies: settings.data?.automatic_replies || false,
        });
        setAiRecentActivity(activity.data || []);
        setHasLoadedAiAgentData(true);
      } catch (error) {
        if (active) setAiAgentError(`Could not load AI Sales Agent data: ${error.message}`);
      } finally {
        if (active) setHasLoadedAiAgent(true);
      }
    };

    void loadAiAgentDashboard();
    return () => {
      active = false;
    };
  }, [activeMenu, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || activeMenu !== "AI Sales Agent") return undefined;
    void Promise.resolve().then(refreshMessengerStatus);
    return undefined;
  }, [activeMenu, isAuthenticated, refreshMessengerStatus]);

  useEffect(() => {
    if (!supabase) return undefined;

    let active = true;
    const verifyAdmin = async (user) => {
      if (!user) {
        if (active) {
          setIsAuthenticated(false);
          setAuthChecked(true);
        }
        return;
      }

      try {
        const { data, error } = await supabase
          .from("store_admins")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) throw error;
        if (!active) return;
        setIsAuthenticated(Boolean(data));
        setAuthChecked(true);
        if (!data) setLoginError("This account is not enabled for store administration.");
        else setLoginError("");
      } catch (error) {
        if (!active) return;
        setIsAuthenticated(false);
        setAuthChecked(true);
        setLoginError(`Could not verify admin access: ${error.message}`);
      }
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      void verifyAdmin(data.session?.user || null);
    }).catch((error) => {
      if (!active) return;
      setIsAuthenticated(false);
      setAuthChecked(true);
      setLoginError(`Could not check your session: ${error.message}`);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => void verifyAdmin(session?.user || null), 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return undefined;

    let active = true;
    loadOrders()
      .then((savedOrders) => {
        if (active) {
          setOrders(savedOrders);
          setOrdersError("");
        }
      })
      .catch((error) => {
        if (active) setOrdersError(`Could not load customer orders: ${error.message}`);
      })
      .finally(() => {
        if (active) setHasLoadedOrders(true);
      });

    loadProducts()
      .then((catalog) => {
        if (active) setProducts(catalog);
      })
      .catch((error) => {
        if (active) setProductError(`Could not load the Supabase catalog: ${error.message}`);
      });

    loadNavbarConfiguration()
      .then(({ categories: savedCategories, pages }) => {
        if (!active) return;
        setCategories(savedCategories);
        setNavbarPages(pages);
        setHasLoadedNavbar(true);
      })
      .catch((error) => {
        if (active) {
          setCategoryError(`Could not load categories: ${error.message}`);
          setNavbarError(`Could not load navbar pages: ${error.message}`);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingCategories(false);
          setIsLoadingNavbar(false);
        }
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || activeMenu !== "Order Review") return undefined;

    let active = true;
    loadOrderSubmissions()
      .then((submissions) => {
        if (active) {
          setOrderSubmissions(submissions);
          setSubmissionsError("");
        }
      })
      .catch((error) => {
        if (active) setSubmissionsError(`Could not load order requests: ${error.message}`);
      })
      .finally(() => {
        if (active) setIsLoadingSubmissions(false);
      });

    return () => {
      active = false;
    };
  }, [activeMenu, isAuthenticated]);

  const customers = Object.values(orders.reduce((customerMap, order) => {
    const customer = customerMap[order.phone] || {
      name: order.customerName,
      phone: order.phone,
      orderCount: 0,
      totalSpent: 0,
    };
    customer.orderCount += 1;
    customer.totalSpent += order.total;
    customerMap[order.phone] = customer;
    return customerMap;
  }, {}));
  const filteredOrders = orders.filter((order) =>
    `${order.id} ${order.customerName} ${order.phone} ${order.productName}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const groupedOrders = filteredOrders.reduce((groups, order) => {
    const dateKey = getOrderDateKey(order.createdAt);
    if (!groups.has(dateKey)) groups.set(dateKey, []);
    groups.get(dateKey).push(order);
    return groups;
  }, new Map());
  const sortedOrderGroups = [...groupedOrders.entries()].sort(([firstDate], [secondDate]) => {
    if (firstDate === "unknown") return 1;
    if (secondDate === "unknown") return -1;
    return secondDate.localeCompare(firstDate);
  });
  const productCategoryOptions = [...new Map(
    ["T-Shirt", "Wallet", ...categories.map((category) => category.name), ...products.map((product) => product.category)]
      .filter((name) => typeof name === "string" && name.trim())
      .map((name) => [name.trim().toLocaleLowerCase(), name.trim()]),
  ).values()];
  const categoryProductTypeOptions = [
    { value: "shirt", label: "T-Shirt" },
    { value: "wallet", label: "Wallet" },
    { value: "gadget", label: "Gadget" },
    ...new Map(
      categories
        .map((category) => category.productType)
        .filter(isCustomCategoryProductType)
        .map((productType) => [
          productType,
          { value: productType, label: getProductTypeLabel(productType, categories) },
        ]),
    ).values(),
  ];
  const getCategoryProductType = (categoryName) => {
    const normalizedCategory = categoryName.toLocaleLowerCase();
    const categorySettings = categories.find(
      (item) => item.name.toLocaleLowerCase() === normalizedCategory,
    );
    const existingProduct = products.find(
      (product) => product.category?.trim().toLocaleLowerCase() === normalizedCategory,
    );
    return categorySettings?.productType
      || inferProductTypeFromCategoryName(categoryName)
      || existingProduct?.type
      || "shirt";
  };
  const productPageOptions = productCategoryOptions.map((category) => {
    return { category, type: getCategoryProductType(category), value: category };
  });

  const handleStatusChange = async (orderId, status) => {
    setOrdersError("");
    setOrdersNotice("");
    try {
      const updatedOrders = await updateOrderStatus(orderId, status);
      if (updatedOrders) {
        setOrders(updatedOrders);
      } else {
        try {
          setOrders(await loadOrders());
        } catch (error) {
          setOrdersError(`Order status was updated, but the order list could not be refreshed: ${error.message}`);
        }
      }
      try {
        setProducts(await loadProducts());
      } catch (error) {
        setProductError(`Order status was updated, but product stock could not be refreshed: ${error.message}`);
      }
    } catch (error) {
      setOrdersError(`Could not update order status: ${error.message}`);
    }
  };

  const handleOpenOrderEditor = (order) => {
    setOrdersError("");
    setOrdersNotice("");
    const product = products.find((item) => item.id === order.productId);
    const orderSizes = product ? getProductSizeOptions(product) : [];
    const currentSizeIsValid = orderSizes.includes(order.size);
    let initialSize = currentSizeIsValid ? order.size : "";
    if (!initialSize) initialSize = orderSizes[0] || "";
    setEditingOrder({
      ...order,
      productId: order.productId || "",
      quantity: String(order.quantity),
      size: initialSize,
      selectedOptions: order.selectedOptions || {},
      unitPrice: String(order.unitPrice),
      deliveryCharge: String(order.deliveryCharge),
    });
  };

  const handleEditOrderField = (event) => {
    const { name, value } = event.target;
    setEditingOrder((current) => ({ ...current, [name]: value }));
  };

  const handleEditOrderProduct = (event) => {
    const productId = event.target.value;
    const selectedProduct = products.find((product) => product.id === productId);
    const availableSizes = selectedProduct ? getProductSizeOptions(selectedProduct) : [];
    setEditingOrder((current) => ({
      ...current,
      productId,
      productName: selectedProduct?.name || current.productName,
      productImage: selectedProduct?.image || current.productImage,
      unitPrice: selectedProduct ? String(selectedProduct.price) : current.unitPrice,
      size: availableSizes.includes(current.size) ? current.size : availableSizes[0] || "",
      selectedOptions: {},
    }));
  };

  const handleSaveEditedOrder = async (event) => {
    event.preventDefault();
    setOrdersError("");
    setOrdersNotice("");
    setIsSavingEditedOrder(true);
    try {
      const savedOrders = await editOrder(editingOrder);
      setEditingOrder(null);
      setOrdersNotice(`Order #${editingOrder.id} was updated. Any Purchase event already sent to Meta keeps its original checkout details.`);
      if (savedOrders) {
        setOrders(savedOrders);
      } else {
        try {
          setOrders(await loadOrders());
        } catch (error) {
          setOrdersError(`Order was updated, but the order list could not be refreshed: ${error.message}`);
        }
      }
      try {
        setProducts(await loadProducts());
      } catch (error) {
        setProductError(`Order was updated, but product stock could not be refreshed: ${error.message}`);
      }
    } catch (error) {
      setOrdersError(`Could not update order: ${error.message}`);
    } finally {
      setIsSavingEditedOrder(false);
    }
  };

  const handleDeleteOrder = async (order) => {
    const confirmed = window.confirm(
      `Delete order #${order.id}? Its reserved stock will be restored. Any Purchase event already sent to Meta cannot be withdrawn.`,
    );
    if (!confirmed) return;

    setOrdersError("");
    setOrdersNotice("");
    try {
      const deletedOrders = await deleteOrder(order.id);
      setOrdersNotice(`Order #${order.id} was deleted and its stock reservation was restored.`);
      if (deletedOrders) {
        setOrders(deletedOrders);
      } else {
        try {
          setOrders(await loadOrders());
        } catch (error) {
          setOrdersError(`Order was deleted, but the order list could not be refreshed: ${error.message}`);
        }
      }
      try {
        setProducts(await loadProducts());
      } catch (error) {
        setProductError(`Order was deleted, but product stock could not be refreshed: ${error.message}`);
      }
    } catch (error) {
      setOrdersError(`Could not delete order: ${error.message}`);
    }
  };

  const renderOrderStatus = (order, controlId) => (
    <select
      id={controlId}
      value={order.status}
      onChange={(event) => handleStatusChange(order.id, event.target.value)}
      aria-label={`Status for order ${order.id}`}
      className="w-full rounded-lg border px-3 py-2 text-sm sm:w-auto"
    >
      <option>Pending</option>
      <option>Processing</option>
      <option>Shipped</option>
      <option>Delivered</option>
      <option>Cancelled</option>
    </select>
  );

  const renderOrderActions = (order, compact = false) => (
    <div className={`flex gap-2 ${compact ? "w-full" : ""}`}>
      <button
        type="button"
        onClick={() => handleOpenOrderEditor(order)}
        className={`rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-100 ${compact ? "flex-1" : ""}`}
      >
        Edit
      </button>
      <button
        type="button"
        onClick={() => handleDeleteOrder(order)}
        className={`rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 ${compact ? "flex-1" : ""}`}
      >
        Delete
      </button>
    </div>
  );

  const handleReviewSubmission = async (submission, action) => {
    setSubmissionsError("");
    setSubmissionsNotice("");
    setReviewingSubmissionId(submission.id);
    try {
      if (action === "reject") {
        await rejectOrderSubmission(submission.id);
        setSubmissionsNotice(`Order request from ${submission.customerName} was rejected. No official order was created.`);
      } else {
        const approval = await approveOrderSubmission(submission.id);
        const eventResult = await Promise.allSettled([
          sendMetaCapiPurchase(approval.submission_id),
        ]);
        const purchaseResult = eventResult[0];
        const failedEvents = eventResult.filter((result) => result.status === "rejected").length;
        const skippedEvents = eventResult.filter((result) =>
          result.status === "fulfilled" && result.value?.skipped
        ).length;
        const duplicatePurchase = purchaseResult.status === "fulfilled" && purchaseResult.value?.duplicate;
        if (failedEvents || skippedEvents) setPurchaseRetryId(approval.submission_id);
        let eventMessage = "";
        if (duplicatePurchase && purchaseResult.value.status === "sent") {
          eventMessage = " Meta Purchase was already sent; the duplicate request was ignored.";
        } else if (duplicatePurchase && purchaseResult.value.status === "processing") {
          eventMessage = " Meta Purchase is already claimed and may still be processing; the duplicate request was ignored.";
        } else if (duplicatePurchase) {
          eventMessage = " Meta Purchase has an uncertain delivery status; it was not sent again to prevent duplicates.";
        } else if (failedEvents) {
          eventMessage = ` ${failedEvents} Meta Purchase event(s) could not be sent; check Meta CAPI settings and retry after resolving the error.`;
        } else if (skippedEvents) {
          eventMessage = " Meta Purchase was skipped because Meta CAPI is disabled.";
        }
        setSubmissionsNotice(`Order request approved and added to Orders.${eventMessage}`);
      }
    } catch (error) {
      setSubmissionsError(`Could not ${action} this order request: ${error.message}`);
      setReviewingSubmissionId("");
      return;
    }

    if (action === "approve") {
      try {
        setOrders(await loadOrders());
      } catch (error) {
        setOrdersError(`Order was approved, but the official order list could not be refreshed: ${error.message}`);
      }
      try {
        setProducts(await loadProducts());
      } catch (error) {
        setProductError(`Order was approved, but product stock could not be refreshed: ${error.message}`);
      }
    }
    try {
      setOrderSubmissions(await loadOrderSubmissions());
    } catch (error) {
      setSubmissionsError(`Request was processed, but the review queue could not be refreshed: ${error.message}`);
    } finally {
      setReviewingSubmissionId("");
    }
  };

  const handleRetryPurchaseEvent = async () => {
    if (!purchaseRetryId) return;
    setSubmissionsError("");
    try {
      const result = await sendMetaCapiPurchase(purchaseRetryId);
      if (result?.skipped) {
        setSubmissionsNotice("The order is approved, but Meta Purchase is still skipped because Meta CAPI is disabled.");
        return;
      }
      setPurchaseRetryId("");
      if (result?.duplicate) {
        const message = result.status === "sent"
          ? "Meta Purchase was already sent; the duplicate request was ignored."
          : result.status === "processing"
            ? "Meta Purchase is already claimed and may still be processing; the duplicate request was ignored."
            : "Meta Purchase has an uncertain delivery status; it was not sent again to prevent duplicates.";
        setSubmissionsNotice(message);
        return;
      }
      setSubmissionsNotice("Meta Purchase event sent for the approved order.");
    } catch (error) {
      setSubmissionsError(`Could not send Meta Purchase for the approved order: ${error.message}`);
    }
  };

  const handleAddProduct = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const productPage = productPageOptions.find((option) => option.value === formData.get("productPage"));
    const imageFile = formData.get("image");
    const backImageFile = formData.get("backImage");
    const videoFile = formData.get("video");
    const hasNewImage = imageFile instanceof File && imageFile.size > 0;
    const hasNewBackImage = backImageFile instanceof File && backImageFile.size > 0;
    const hasNewVideo = videoFile instanceof File && videoFile.size > 0;

    for (const [file, label] of [[imageFile, "front"], [backImageFile, "back"]]) {
      if (!(file instanceof File) || file.size === 0) continue;
      if (!file.type.startsWith("image/")) {
        setProductError(`Choose a valid ${label} image file.`);
        return;
      }
      if (file.size > 1024 * 1024) {
        setProductError(`Choose a ${label} image smaller than 1 MB.`);
        return;
      }
    }
    if (!editingProduct && (!hasNewImage || !hasNewBackImage)) {
      setProductError("Choose both front and back product images.");
      return;
    }
    if (!productPage) {
      setProductError("Choose a product type and store page.");
      return;
    }
    let savedSizeOptions;
    let savedOptionGroups;
    try {
      savedSizeOptions = hasSizeOptions ? normalizeOptionTags(sizeOptions) : [];
      if (hasSizeOptions && !savedSizeOptions.length) {
        throw new Error("Add at least one size choice or turn off the size option.");
      }
      savedOptionGroups = hasOptionGroups ? normalizeProductOptionGroups(optionGroups) : [];
      if (hasOptionGroups && !savedOptionGroups.length) {
        throw new Error("Add at least one named option group or turn off additional choices.");
      }
    } catch (error) {
      setProductError(error.message);
      return;
    }
    if (hasNewVideo && !["video/mp4", "video/webm", "video/quicktime"].includes(videoFile.type)) {
      setProductError("Choose an MP4, WebM, or QuickTime video.");
      return;
    }
    if (hasNewVideo && videoFile.size > 6 * 1024 * 1024) {
      setProductError("Choose a video that is 6 MB or smaller.");
      return;
    }

    setProductError("");
    setIsSavingProduct(true);
    try {
      const frontImage = hasNewImage ? await convertImageToWebP(imageFile) : null;
      const backImageFileWebp = hasNewBackImage ? await convertImageToWebP(backImageFile) : null;
      if (frontImage?.size > 1024 * 1024 || backImageFileWebp?.size > 1024 * 1024) {
        throw new Error("Each converted WebP image must be 1 MB or smaller.");
      }

      const image = frontImage ? await uploadProductImage(frontImage) : editingProduct.image;
      const backImage = hasNewBackImage
        ? await uploadProductImage(backImageFileWebp)
        : editingProduct?.backImage || null;
      const video = hasNewVideo
        ? await uploadProductVideo(videoFile)
        : formData.get("removeVideo") === "on"
          ? null
          : editingProduct?.video || null;
      const deliveryChargeInput = String(formData.get("deliveryCharge") ?? "").trim();
      const parsedDeliveryCharge = deliveryChargeInput === "" ? 60 : Number(deliveryChargeInput);
      const productData = {
        name: formData.get("name").trim(),
        type: productPage.type,
        category: productPage.category,
        price: Number(formData.get("price")),
        stock: Number(formData.get("stock")),
        deliveryCharge: Number.isFinite(parsedDeliveryCharge) ? Math.max(0, parsedDeliveryCharge) : 60,
        description: formData.get("description").trim(),
        image,
        backImage,
        video,
        sizeOptions: savedSizeOptions,
        optionGroups: savedOptionGroups,
      };

      if (editingProduct) await updateProduct(editingProduct.id, productData);
      else await addProduct(productData);

      setProducts(await loadProducts());
      setProductNotice(editingProduct ? "Product updated." : "Product added to the catalog.");
      setProductError("");
      setEditingProduct(null);
      setProductChoiceFields();
      form.reset();
      setActiveMenu("Products");
    } catch (error) {
      setProductError(`Could not save product: ${error.message}`);
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`Delete ${product.name}?`)) return;

    try {
      setProducts(await deleteProduct(product.id));
      setProductNotice("Product deleted.");
      setProductError("");
    } catch (error) {
      setProductError(`Could not delete product: ${error.message}`);
    }
  };

  const handleAddCategory = async (event) => {
    event.preventDefault();
    const name = categoryName.trim();
    const slug = getCategorySlug(name);

    if (!name || !slug) {
      setCategoryError("Enter a category name containing letters or numbers.");
      return;
    }
    if (categories.some((category) => category.slug === slug
      || category.name.toLocaleLowerCase() === name.toLocaleLowerCase()
      || (category.aliases || []).some((alias) => alias.toLocaleLowerCase() === name.toLocaleLowerCase()))) {
      setCategoryError("A category with this name already exists.");
      return;
    }

    setCategoryError("");
    setCategoryNotice("");
    setIsSavingCategory(true);
    try {
      const navOrder = categories.reduce(
        (highestOrder, category, index) => Math.max(highestOrder, Number(category.navOrder) || index + 1),
        0,
      ) + 1;
      const productType = inferProductTypeFromCategoryName(name) || getCategoryProductTypeId(slug);
      const newCategory = {
        name,
        slug,
        productType,
        showInNav: true,
        navOrder,
      };
      const savedCategories = await saveCategories([...categories, newCategory]);
      setCategories(savedCategories);
      setNavbarPages(getNavbarPages());
      setCategoryName("");
      setCategoryNotice(`“${name}” category page was created. Its product type is ${getProductTypeLabel(productType, [...categories, newCategory])}; you can change this below.`);
    } catch (error) {
      setCategoryError(`Could not create category: ${error.message}`);
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleSaveCategorySettings = async () => {
    setCategoryError("");
    setCategoryNotice("");
    setIsSavingCategory(true);
    try {
      const savedCategories = await saveCategories(categories);
      setCategories(savedCategories);
      setNavbarPages(getNavbarPages());
      setCategoryNotice("Category page settings saved.");
    } catch (error) {
      setCategoryError(`Could not save category settings: ${error.message}`);
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleRenameCategory = async (event, category) => {
    event.preventDefault();
    const name = String(categoryNameEdits[category.slug] ?? category.name).trim();

    if (!name) {
      setCategoryError("Enter a category page name.");
      return;
    }
    if (categories.some((item) =>
      item.slug !== category.slug
      && (item.name.toLocaleLowerCase() === name.toLocaleLowerCase()
        || (item.aliases || []).some((alias) => alias.toLocaleLowerCase() === name.toLocaleLowerCase())),
    )) {
      setCategoryError("A category with this name already exists.");
      return;
    }
    if (name === category.name) return;

    setCategoryError("");
    setCategoryNotice("");
    setIsSavingCategory(true);
    try {
      const aliases = [...(category.aliases || []), category.name];
      const savedCategories = await saveCategories(categories.map((item) => (
        item.slug === category.slug ? { ...item, name, aliases } : item
      )));
      setCategories(savedCategories);
      setCategoryNameEdits((current) => ({ ...current, [category.slug]: name }));
      setNavbarPages(getNavbarPages());
      setCategoryNotice(`Category page renamed to “${name}”. Its existing URL and product assignments are preserved.`);
    } catch (error) {
      setCategoryError(`Could not rename category page: ${error.message}`);
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (category) => {
    if (!window.confirm(`Delete the "${category.name}" page? Products and their category assignments will be kept.`)) return;

    setCategoryError("");
    setCategoryNotice("");
    setIsSavingCategory(true);
    try {
      const savedCategories = await saveCategories(
        categories.filter((item) => item.slug !== category.slug),
      );
      setCategories(savedCategories);

      try {
        setNavbarPages(await saveNavbarPages(getNavbarPages()));
      } catch (error) {
        setCategoryError(`The page was deleted, but navbar settings could not be updated: ${error.message}`);
        return;
      }

      setCategoryNotice(`“${category.name}” page deleted. Its products and category assignments were kept.`);
    } catch (error) {
      setCategoryError(`Could not delete category page: ${error.message}`);
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleSaveNavbar = async () => {
    setNavbarError("");
    setNavbarNotice("");
    setIsSavingNavbar(true);
    try {
      const savedPages = await saveNavbarPages(navbarPages);
      setNavbarPages(savedPages);
      setNavbarNotice("Main navbar settings saved.");
    } catch (error) {
      setNavbarError(`Could not save navbar settings: ${error.message}`);
    } finally {
      setIsSavingNavbar(false);
    }
  };

  const updateNavbarPage = (pageId, changes) => {
    setNavbarPages((current) => current.map((page) => (
      page.id === pageId ? { ...page, ...changes } : page
    )));
    setNavbarError("");
    setNavbarNotice("");
  };

  const handleSaveHeroImage = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const submittedImages = [];

    for (let index = 0; index < heroImages.length; index += 1) {
      const imageFile = formData.get(`heroImageFile-${index}`);
      const hasNewImage = imageFile instanceof File && imageFile.size > 0;

      if (hasNewImage) {
        if (!imageFile.type.startsWith("image/")) {
          setHeroImageError(`Choose a valid image file for slide ${index + 1}.`);
          return;
        }
        if (imageFile.size > 1024 * 1024) {
          setHeroImageError(`Choose an image smaller than 1 MB for slide ${index + 1}.`);
          return;
        }
      } else {
        const imageUrl = formData.get(`heroImageUrl-${index}`).trim();
        try {
          const parsedUrl = new URL(imageUrl);
          if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("Invalid protocol");
          submittedImages.push(imageUrl);
        } catch {
          setHeroImageError(`Enter a valid HTTP or HTTPS image URL for slide ${index + 1}, or upload an image.`);
          return;
        }
      }

      if (hasNewImage) submittedImages.push(null);
    }

    setHeroImageError("");
    setHeroImageNotice("");
    setIsSavingHeroImage(true);
    try {
      const images = await Promise.all(submittedImages.map(async (image, index) => {
        if (image) return image;
        return uploadProductImage(formData.get(`heroImageFile-${index}`));
      }));
      await saveHeroImages(images);
      setHeroImages(images);
      setHeroImageNotice("All four home page hero images were saved.");
      form.reset();
    } catch (error) {
      setHeroImageError(`Could not save the home hero image: ${error.message}`);
    } finally {
      setIsSavingHeroImage(false);
    }
  };

  const handleSaveAiAgentSetting = async (field, value) => {
    if (field !== "enabled" && field !== "automatic_replies") {
      setAiAgentError("Unsupported AI setting. Only enabled and automatic_replies can be updated.");
      return;
    }
    if (typeof value !== "boolean") {
      setAiAgentError("AI setting values must be boolean.");
      return;
    }
    if (!isAuthenticated) {
      setAiAgentError("Sign in as an authorized administrator to update AI settings.");
      return;
    }
    if (!supabase) {
      setAiAgentError("Supabase is not configured. AI agent settings cannot be saved.");
      return;
    }

    setAiAgentError("");
    setAiAgentNotice("");
    setIsSavingAiAgent(true);
    try {
      const nextSettings = { ...aiAgentSettings, [field]: value };
      const { error } = await supabase
        .from("ai_agent_settings")
        .upsert({ id: 1, ...nextSettings, updated_at: new Date().toISOString() });
      if (error) throw error;
      setAiAgentSettings(nextSettings);
      setAiAgentNotice(field === "enabled"
        ? `AI Agent setting ${value ? "enabled" : "disabled"}. Backend integration is pending; this does not activate a bot.`
        : `Automatic Replies setting ${value ? "enabled" : "disabled"}. Backend integration is pending; no automatic replies are sent.`);
    } catch (error) {
      setAiAgentError(`Could not save AI Sales Agent settings: ${error.message}`);
    } finally {
      setIsSavingAiAgent(false);
    }
  };

  const handleSaveMetaPixel = async (event) => {
    event.preventDefault();
    const pixelId = metaPixelSettings.pixelId.trim();
    const capiToken = metaPixelSettings.capiToken.trim();
    const testEventCode = metaPixelSettings.testEventCode.trim();

    if (metaPixelSettings.enabled && !/^\d+$/.test(pixelId)) {
      setMetaPixelError("Enter a valid numeric Meta Pixel ID before enabling tracking.");
      return;
    }
    if (metaPixelSettings.enabled && !capiToken && !metaPixelSettings.hasCapiToken) {
      setMetaPixelError("Enter a Conversions API access token before enabling tracking.");
      return;
    }
    if (!supabase) {
      setMetaPixelError("Supabase is not configured. Meta Pixel settings cannot be saved.");
      return;
    }

    setMetaPixelError("");
    setMetaPixelNotice("");
    setIsSavingMetaPixel(true);
    let privateSettingsSaved = false;
    try {
      const settings = {
        enabled: metaPixelSettings.enabled,
        pixel_id: pixelId,
        test_event_code: testEventCode || null,
        updated_at: new Date().toISOString(),
      };
      let result;

      if (capiToken) {
        result = await supabase
          .from("meta_pixel_settings")
          .upsert({ id: 1, ...settings, capi_token: capiToken });
      } else if (metaPixelSettings.hasCapiToken) {
        result = await supabase
          .from("meta_pixel_settings")
          .update(settings)
          .eq("id", 1);
      } else {
        result = await supabase
          .from("meta_pixel_settings")
          .insert({ id: 1, ...settings, capi_token: null });
      }
      if (result.error) throw result.error;
      privateSettingsSaved = true;
      setMetaPixelSettings((current) => ({
        ...current,
        pixelId,
        testEventCode,
        capiToken: "",
        hasCapiToken: current.hasCapiToken || Boolean(capiToken),
      }));

      const { error } = await supabase
        .from("site_settings")
        .upsert([
          { key: "meta_pixel_enabled", value: String(metaPixelSettings.enabled) },
          { key: "meta_pixel_id", value: pixelId },
        ]);
      if (error) throw error;

      setMetaPixelNotice("Meta Pixel and Conversions API settings saved.");
      notifyMetaPixelSettingsChanged();
    } catch (error) {
      setMetaPixelError(
        privateSettingsSaved
          ? `Private CAPI settings were saved, but the storefront Pixel settings could not be updated: ${error.message}`
          : getMetaPixelSettingsError(error, "save"),
      );
    } finally {
      setIsSavingMetaPixel(false);
    }
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    if (!supabase) {
      setLoginError("Supabase is not configured. Check the VITE_SUPABASE environment variables.");
      return;
    }

    setIsAuthenticating(true);
    setLoginError("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error("Supabase did not return a signed-in user.");

      const { data: admin, error: adminError } = await supabase
        .from("store_admins")
        .select("user_id")
        .eq("user_id", data.user.id)
        .maybeSingle();

      if (adminError || !admin) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) throw signOutError;
        if (adminError) throw adminError;
        throw new Error("This account is not enabled for store administration.");
      }

      setIsAuthenticated(true);
      setAuthChecked(true);
    } catch (error) {
      setLoginError(error.message || "Could not sign in. Please try again.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const menuItems = [
    { name: "Dashboard", icon: "📊" },
    { name: "Orders", icon: "📦" },
    { name: "Order Review", icon: "🔎" },
    { name: "Products", icon: "👕" },
    { name: "Customers", icon: "👥" },
    { name: "Add Product", icon: "➕" },
    { name: "Category", icon: "🗂️" },
    { name: "Navbar", icon: "↔️" },
    { name: "Settings", icon: "⚙️" },
    { name: "Meta Pixel+CAPI", icon: "📈" },
    { name: "AI Sales Agent", icon: "🤖" },
  ];

  if (!authChecked) {
    return <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4 text-sm text-gray-600">Checking admin access...</main>;
  }

  if (!isAuthenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm rounded-xl bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-gray-900">Admin Login</h1>
          <p className="mt-2 text-sm text-gray-500">Sign in to manage Shoulder Slack.</p>
          <label className="mt-6 block text-sm font-medium text-gray-700" htmlFor="admin-email">
            Email
          </label>
          <input
            id="admin-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full rounded-lg border px-3 py-2 outline-none focus:border-red-500"
            required
          />
          <label className="mt-4 block text-sm font-medium text-gray-700" htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border px-3 py-2 outline-none focus:border-red-500"
            required
          />
          {loginError && <p role="alert" className="mt-3 text-sm text-red-600">{loginError}</p>}
          <button type="submit" disabled={isAuthenticating} className="mt-6 w-full rounded-lg bg-black px-4 py-3 font-semibold text-white transition hover:bg-red-600 disabled:opacity-60">
            {isAuthenticating ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 z-50 hidden h-screen w-64 bg-black text-white md:block">

        {/* Logo */}
        <div className="flex h-20 items-center border-b border-gray-800 px-6">
          <h1 className="text-2xl font-bold">
            <span className="text-red-500">ANAN</span> Store
          </h1>
        </div>

        {/* Menu */}
        <nav className="mt-6 px-3">
          {menuItems.map((item) => (
            <button
              key={item.name}
              onClick={() => setActiveMenu(item.name)}
              className={`mb-2 flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left transition ${
                activeMenu === item.name
                  ? "bg-red-600 text-white"
                  : "text-gray-400 hover:bg-gray-800 hover:text-white"
              }`}
            >
              <span className="text-lg">{item.icon}</span>
              <span className="font-medium">{item.name}</span>
            </button>
          ))}
        </nav>

        {/* Logout */}
        <button onClick={() => supabase?.auth.signOut()} className="absolute bottom-6 left-4 right-4 rounded-xl bg-gray-800 px-4 py-3 text-left text-gray-300 transition hover:bg-red-600 hover:text-white">
          🚪 Logout
        </button>
      </aside>

      {/* Main */}
      <main className="md:ml-64">

        <div className="px-4 pt-4 md:hidden">
          <label htmlFor="admin-section" className="sr-only">Admin section</label>
          <select
            id="admin-section"
            value={activeMenu}
            onChange={(event) => setActiveMenu(event.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm font-medium text-gray-900"
          >
            {menuItems.map((item) => <option key={item.name}>{item.name}</option>)}
          </select>
        </div>

        {/* Top Navbar */}
        <header className="flex h-20 items-center justify-between border-b bg-white px-5 shadow-sm md:px-8">

          <div>
            <h2 className="text-xl font-bold text-gray-900">
              {activeMenu}
            </h2>
            <p className="text-sm text-gray-500">
              Welcome back, Admin
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">Admin</p>
              <p className="text-xs text-gray-500">Administrator</p>
            </div>

            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black font-bold text-white">
              A
            </div>
          </div>

        </header>

        {/* Dashboard */}
        {activeMenu === "Dashboard" && (
          <div className="p-5 md:p-8">

            {/* Stats */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">

              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm text-gray-500">Total Orders</p>
                <h3 className="mt-2 text-3xl font-bold">{orders.length}</h3>
                <p className="mt-2 text-sm text-gray-500">Orders received</p>
              </div>

              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm text-gray-500">Total Sales</p>
                <h3 className="mt-2 text-3xl font-bold">
                  ৳{orders.reduce((sum, order) => sum + order.total, 0).toLocaleString()}
                </h3>
                <p className="mt-2 text-sm text-gray-500">From submitted orders</p>
              </div>

              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm text-gray-500">Products</p>
                <h3 className="mt-2 text-3xl font-bold">{products.length}</h3>
                <p className="mt-2 text-sm text-gray-500">
                  T-shirt + Wallet + Gadget
                </p>
              </div>

              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm text-gray-500">Customers</p>
                <h3 className="mt-2 text-3xl font-bold">{customers.length}</h3>
                <p className="mt-2 text-sm text-gray-500">Unique customers</p>
              </div>

            </div>

            {/* Recent Orders */}
            <div className="mt-8 overflow-hidden rounded-2xl bg-white shadow-sm">

              <div className="flex items-center justify-between border-b p-5">
                <h3 className="text-lg font-bold">
                  Recent Orders
                </h3>

                <button
                  onClick={() => setActiveMenu("Orders")}
                  className="text-sm font-semibold text-red-600 hover:underline"
                >
                  View All
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left">

                  <thead className="bg-gray-50 text-sm text-gray-500">
                    <tr>
                      <th className="px-5 py-4">Order ID</th>
                      <th className="px-5 py-4">Date &amp; Time</th>
                      <th className="px-5 py-4">Customer</th>
                      <th className="px-5 py-4">Product</th>
                      <th className="px-5 py-4">Amount</th>
                      <th className="px-5 py-4">Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {orders.slice(0, 3).map((order) => (
                      <tr key={order.id} className="border-t">
                        <td className="px-5 py-4 font-semibold">#{order.id}</td>
                        <td className="px-5 py-4 whitespace-nowrap">{formatOrderDate(order.createdAt)}</td>
                        <td className="px-5 py-4">{order.customerName}</td>
                        <td className="px-5 py-4">
                          {order.productName}
                          {order.size && <span className="block text-xs text-gray-500">Size: {order.size}</span>}
                          {formatSelectedOptions(order.selectedOptions) && (
                            <span className="block text-xs text-gray-500">{formatSelectedOptions(order.selectedOptions)}</span>
                          )}
                        </td>
                        <td className="px-5 py-4 font-semibold">৳{order.total}</td>
                        <td className="px-5 py-4">{order.status}</td>
                      </tr>
                    ))}
                    {orders.length === 0 && (
                      <tr className="border-t">
                        <td colSpan="6" className="px-5 py-8 text-center text-gray-500">
                          No customer orders yet.
                        </td>
                      </tr>
                    )}
                  </tbody>

                </table>
              </div>
            </div>

          </div>
        )}

        {/* Orders */}
        {activeMenu === "Orders" && (
          <div className="p-3 sm:p-5 md:p-8">

            <div className="rounded-2xl bg-white p-3 shadow-sm sm:p-5 md:p-6">
              {ordersError && <p role="alert" className="mb-4 text-sm text-red-600">{ordersError}</p>}
              {ordersNotice && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{ordersNotice}</p>}
              <div className="mb-5 flex flex-col justify-between gap-4 sm:mb-6 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-xl font-bold">Orders by date</h3>
                  <p className="mt-1 text-sm text-gray-500">Each date has its own table. Order dates use your local timezone.</p>
                </div>

                <input
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search order..."
                  className="w-full rounded-xl border px-4 py-2 outline-none focus:border-red-500 sm:w-auto sm:min-w-56"
                />
              </div>

              {isLoadingOrders ? (
                <p className="py-8 text-center text-gray-500">Loading customer orders...</p>
              ) : sortedOrderGroups.length === 0 ? (
                <p className="py-8 text-center text-gray-500">
                  {orders.length === 0 ? "No customer orders yet." : "No matching orders."}
                </p>
              ) : (
                <div className="space-y-7">
                  {sortedOrderGroups.map(([dateKey, dateOrders]) => (
                    <section key={dateKey} className="overflow-hidden rounded-xl border border-gray-200">
                      <div className="flex flex-col gap-1 bg-gray-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
                        <h4 className="font-bold text-gray-900">{formatOrderDay(dateKey)}</h4>
                        <span className="text-sm text-gray-500">{dateOrders.length} order{dateOrders.length === 1 ? "" : "s"}</span>
                      </div>
                      <div className="space-y-3 p-3 md:hidden">
                        {dateOrders.map((order) => (
                          <article key={order.id} className="min-w-0 rounded-xl border border-gray-200 p-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="break-all text-sm font-bold text-gray-900">#{order.id}</p>
                                <p className="mt-1 text-xs text-gray-500">{formatOrderTime(order.createdAt)}</p>
                              </div>
                              <p className="shrink-0 text-lg font-bold text-gray-900">৳{order.total}</p>
                            </div>

                            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                              <div className="min-w-0">
                                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Customer</dt>
                                <dd className="mt-0.5 break-words font-medium text-gray-900">{order.customerName}</dd>
                              </div>
                              <div className="min-w-0">
                                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Phone</dt>
                                <dd className="mt-0.5 break-words text-gray-800">{order.phone}</dd>
                              </div>
                              <div className="min-w-0 sm:col-span-2">
                                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Product</dt>
                                <dd className="mt-0.5 break-words text-gray-800">
                                  {order.productName} × {order.quantity}{order.size ? ` / ${order.size}` : ""}
                                  {formatSelectedOptions(order.selectedOptions) && (
                                    <span className="block text-sm text-gray-500">{formatSelectedOptions(order.selectedOptions)}</span>
                                  )}
                                </dd>
                              </div>
                              <div className="min-w-0 sm:col-span-2">
                                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Delivery address</dt>
                                <dd className="mt-0.5 break-words text-gray-800">{order.address}</dd>
                              </div>
                            </dl>

                            <div className="mt-4">
                              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-500" htmlFor={`mobile-order-status-${order.id}`}>
                                Status
                              </label>
                              {renderOrderStatus(order, `mobile-order-status-${order.id}`)}
                            </div>
                            <div className="mt-3">{renderOrderActions(order, true)}</div>
                          </article>
                        ))}
                      </div>

                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full min-w-[1320px] text-left">
                          <thead className="bg-white">
                            <tr>
                              <th className="p-4">Order</th>
                              <th className="p-4">Time</th>
                              <th className="p-4">Customer</th>
                              <th className="p-4">Phone</th>
                              <th className="p-4">Product</th>
                              <th className="p-4">Delivery Address</th>
                              <th className="p-4">Amount</th>
                              <th className="p-4">Status</th>
                              <th className="p-4">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dateOrders.map((order) => (
                              <tr key={order.id} className="border-t hover:bg-gray-50">
                                <td className="p-4 font-semibold">#{order.id}</td>
                                <td className="whitespace-nowrap p-4">{formatOrderTime(order.createdAt)}</td>
                                <td className="p-4">{order.customerName}</td>
                                <td className="p-4">{order.phone}</td>
                                <td className="p-4">
                                  {order.productName} ({order.quantity}){order.size ? ` / ${order.size}` : ""}
                                  {formatSelectedOptions(order.selectedOptions) && (
                                    <span className="block text-xs text-gray-500">{formatSelectedOptions(order.selectedOptions)}</span>
                                  )}
                                </td>
                                <td className="p-4">{[order.address, order.district].filter(Boolean).join(", ")}</td>
                                <td className="p-4 font-semibold">৳{order.total}</td>
                                <td className="p-4">{renderOrderStatus(order, `desktop-order-status-${order.id}`)}</td>
                                <td className="p-4">{renderOrderActions(order)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}

        {activeMenu === "Order Review" && (
          <div className="p-5 md:p-8">
            <div className="rounded-2xl bg-white p-6 shadow-sm">
              <div className="mb-6">
                <h3 className="text-xl font-bold">COD requests awaiting review</h3>
                <p className="mt-1 text-sm text-gray-600">
                  Review each customer and product before approving. Only approved requests become official orders and trigger Meta Purchase.
                </p>
              </div>
              {submissionsError && <p role="alert" className="mb-4 text-sm text-red-600">{submissionsError}</p>}
              {submissionsNotice && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{submissionsNotice}</p>}
              {purchaseRetryId && (
                <button
                  type="button"
                  onClick={handleRetryPurchaseEvent}
                  className="mb-5 rounded-lg border border-green-700 px-4 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
                >
                  Retry Meta Purchase event
                </button>
              )}
              {isLoadingSubmissions ? (
                <p className="py-8 text-center text-gray-500">Loading order requests...</p>
              ) : orderSubmissions.length === 0 ? (
                <p className="py-8 text-center text-gray-500">No COD requests are waiting for review.</p>
              ) : (
                <div className="space-y-5">
                  {orderSubmissions.map((submission) => (
                    <article key={submission.id} className="rounded-xl border border-gray-200 p-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row">
                        <div>
                          <h4 className="font-bold text-gray-900">{submission.customerName}</h4>
                          <p className="mt-1 text-sm text-gray-600">{submission.phone}</p>
                          <p className="mt-1 text-sm text-gray-600">{submission.address}</p>
                        </div>
                        <p className="text-sm text-gray-500">{formatOrderDate(submission.createdAt)}</p>
                      </div>
                      <ul className="my-4 divide-y divide-gray-100 border-y border-gray-100">
                        {submission.items.map((item, index) => (
                          <li key={`${submission.id}-${index}`} className="flex items-center justify-between gap-4 py-3 text-sm">
                            <span className="text-gray-700">
                              {item.productName} × {item.quantity}{item.size ? ` / ${item.size}` : ""}
                              {formatSelectedOptions(item.selectedOptions) && (
                                <span className="block text-xs text-gray-500">{formatSelectedOptions(item.selectedOptions)}</span>
                              )}
                            </span>
                            <span className="whitespace-nowrap font-medium">৳{item.total.toFixed(2)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                        <p className="font-bold">Verified total: ৳{submission.total.toFixed(2)}</p>
                        <div className="flex gap-3">
                          <button
                            type="button"
                            onClick={() => handleReviewSubmission(submission, "reject")}
                            disabled={reviewingSubmissionId === submission.id}
                            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewSubmission(submission, "approve")}
                            disabled={reviewingSubmissionId === submission.id}
                            className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
                          >
                            {reviewingSubmissionId === submission.id ? "Processing..." : "Approve & Add Order"}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Products */}
        {activeMenu === "Products" && (
          <div className="p-5 md:p-8">

            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-2xl font-bold">
                Products
              </h3>

              <button
                onClick={() => {
                  setProductError("");
                  setProductNotice("");
                  setEditingProduct(null);
                  setProductChoiceFields({ type: "shirt" });
                  setActiveMenu("Add Product");
                }}
                className="rounded-xl bg-black px-5 py-3 font-semibold text-white hover:bg-red-600"
              >
                + Add Product
              </button>
            </div>

            {productNotice && <p role="status" className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{productNotice}</p>}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">

              {products.map((product) => (
                <div
                  key={product.id}
                  className="overflow-hidden rounded-2xl bg-white shadow-sm"
                >
                  <div className="grid grid-cols-2">
                    <img src={product.image} alt={`${product.name} front`} className="h-48 w-full bg-gray-100 object-cover" />
                    {product.backImage ? (
                      <img src={product.backImage} alt={`${product.name} back`} className="h-48 w-full bg-gray-100 object-cover" />
                    ) : (
                      <div className="flex h-48 items-center justify-center bg-gray-100 text-sm text-gray-400">No back image</div>
                    )}
                  </div>

                  <div className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-red-600">{getProductTypeLabel(product.type, categories)}</p>
                    <h4 className="mt-1 font-bold">{product.name}</h4>
                    <p className="mt-1 line-clamp-2 text-sm text-gray-500">{product.description}</p>

                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xl font-bold">৳{product.price}</span>
                      <span className="text-sm text-gray-500">Stock: {product.stock}</span>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setProductError("");
                          setProductNotice("");
                          setEditingProduct(product);
                          setProductChoiceFields(product);
                          setActiveMenu("Add Product");
                        }}
                        className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:border-black"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(product)}
                        className="flex-1 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}

            </div>

          </div>
        )}

        {/* Add Product */}
        {activeMenu === "Add Product" && (
          <div className="p-5 md:p-8">

            <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm md:p-8">

              <h3 className="mb-6 text-2xl font-bold">
                {editingProduct ? "Edit Product" : "Add New Product"}
              </h3>

              <form key={editingProduct?.id || "new-product"} onSubmit={handleAddProduct} className="space-y-5">

                <div>
                  <label htmlFor="product-name" className="mb-2 block font-medium">
                    Product Name
                  </label>
                  <input
                    id="product-name"
                    type="text"
                    name="name"
                    placeholder="Enter product name"
                    defaultValue={editingProduct?.name || ""}
                    required
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label htmlFor="product-page" className="mb-2 block font-medium">
                    Product Type / Store Page
                  </label>
                  <select
                    id="product-page"
                    name="productPage"
                    defaultValue={editingProduct?.category || (
                      editingProduct?.type === "wallet"
                        ? "Wallet"
                        : editingProduct?.type === "gadget"
                          ? "Gadgets"
                          : "T-Shirt"
                    )}
                    onChange={(event) => {
                      if (editingProduct) return;
                      const selectedPage = productPageOptions.find((option) => option.value === event.target.value);
                      const isShirtPage = selectedPage?.type === "shirt";
                      setSizeOptions(isShirtPage ? DEFAULT_SHIRT_SIZE_OPTIONS : []);
                      setHasSizeOptions(isShirtPage);
                    }}
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  >
                    {productPageOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.category}</option>
                    ))}
                  </select>
                  <p className="mt-2 text-sm text-gray-500">
                    Each page appears once. Its product type is configured in Store Categories.
                  </p>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">

                  <div>
                    <label htmlFor="product-price" className="mb-2 block font-medium">
                      Price
                    </label>

                    <input
                      id="product-price"
                      type="number"
                      name="price"
                      placeholder="850"
                      defaultValue={editingProduct?.price ?? ""}
                      min="0.01"
                      step="0.01"
                      required
                      className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="product-stock" className="mb-2 block font-medium">
                      Stock
                    </label>

                    <input
                      id="product-stock"
                      type="number"
                      name="stock"
                      placeholder="20"
                      defaultValue={editingProduct?.stock ?? ""}
                      min="0"
                      step="1"
                      required
                      className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                    />
                  </div>

                </div>

                <div>
                  <label htmlFor="product-delivery-charge" className="mb-2 block font-medium">
                    Custom Delivery Charge
                  </label>

                  <input
                    id="product-delivery-charge"
                    type="number"
                    name="deliveryCharge"
                    placeholder="60"
                    defaultValue={editingProduct?.deliveryCharge ?? 60}
                    min="0"
                    step="1"
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label htmlFor="product-description" className="mb-2 block font-medium">
                    Description
                  </label>

                  <textarea
                    id="product-description"
                    name="description"
                    rows="4"
                    placeholder="Product description..."
                    defaultValue={editingProduct?.description || ""}
                    required
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  ></textarea>
                </div>

                <section className="space-y-4 rounded-xl border border-gray-200 p-4">
                  <label className="flex items-start gap-3 text-sm font-medium text-gray-800">
                    <input
                      type="checkbox"
                      checked={hasSizeOptions}
                      onChange={(event) => setHasSizeOptions(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-red-600"
                    />
                    <span>Does this product have sizes? <span className="font-normal text-gray-500">(optional)</span></span>
                  </label>
                  {hasSizeOptions && (
                    <div className="pl-7">
                      <TagInput
                        label="Available sizes"
                        values={sizeOptions}
                        onChange={setSizeOptions}
                        placeholder="Type a size, then press Enter or Add"
                      />
                      <p className="mt-1 text-xs text-gray-500">Use text or numbers, for example S, M, 10, or 12.</p>
                    </div>
                  )}
                </section>

                <section className="space-y-4 rounded-xl border border-gray-200 p-4">
                  <label className="flex items-start gap-3 text-sm font-medium text-gray-800">
                    <input
                      type="checkbox"
                      checked={hasOptionGroups}
                      onChange={(event) => setHasOptionGroups(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-red-600"
                    />
                    <span>Does this product have additional choices? <span className="font-normal text-gray-500">(optional)</span></span>
                  </label>
                  {hasOptionGroups && (
                    <div className="space-y-4 pl-7">
                      {optionGroups.map((group, index) => (
                        <div key={index} className="space-y-3 rounded-lg bg-gray-50 p-3">
                          <div className="flex items-end gap-2">
                            <label className="min-w-0 flex-1 text-sm font-medium text-gray-700">
                              Choice name
                              <input
                                type="text"
                                value={group.name}
                                maxLength={60}
                                onChange={(event) => setOptionGroups((current) => current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, name: event.target.value } : item))}
                                placeholder="Color, Material, or Style"
                                className="mt-1 w-full rounded-lg border px-3 py-2"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setOptionGroups((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                              aria-label={`Remove option group ${group.name || index + 1}`}
                              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-white"
                            >
                              Remove
                            </button>
                          </div>
                          <TagInput
                            label="Choices"
                            values={group.values}
                            onChange={(values) => setOptionGroups((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, values } : item))}
                            placeholder="Type a choice, then press Enter or Add"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setOptionGroups((current) => [...current, { name: "", values: [] }])}
                        className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                      >
                        Add choice group
                      </button>
                    </div>
                  )}
                </section>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="product-image" className="mb-2 block font-medium">
                      Front Image
                    </label>
                    {editingProduct?.image && (
                      <img src={editingProduct.image} alt={`${editingProduct.name} current front`} className="mb-3 h-36 w-full rounded-lg bg-gray-100 object-cover" />
                    )}
                    <input
                      id="product-image"
                      type="file"
                      name="image"
                      accept="image/*"
                      required={!editingProduct}
                      className="w-full rounded-xl border p-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="product-back-image" className="mb-2 block font-medium">
                      Back Image
                    </label>
                    {editingProduct?.backImage && (
                      <img src={editingProduct.backImage} alt={`${editingProduct.name} current back`} className="mb-3 h-36 w-full rounded-lg bg-gray-100 object-cover" />
                    )}
                    <input
                      id="product-back-image"
                      type="file"
                      name="backImage"
                      accept="image/*"
                      required={!editingProduct}
                      className="w-full rounded-xl border p-3"
                    />
                  </div>
                  <p className="text-sm text-gray-500 sm:col-span-2">
                    Images are converted to WebP automatically. Source and converted images must each be 1 MB or smaller. When editing, leave an image blank to keep the current image.
                  </p>
                </div>

                <div>
                  <label htmlFor="product-video" className="mb-2 block font-medium">
                    Product Video <span className="font-normal text-gray-500">(optional)</span>
                  </label>
                  {editingProduct?.video && (
                    <div className="mb-3 space-y-3">
                      <video
                        src={editingProduct.video}
                        controls
                        playsInline
                        preload="metadata"
                        className="max-h-64 w-full rounded-lg bg-black"
                      >
                        Your browser does not support video playback.
                      </video>
                      <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input type="checkbox" name="removeVideo" className="h-4 w-4 accent-red-600" />
                        Remove current video
                      </label>
                    </div>
                  )}
                  <input
                    id="product-video"
                    type="file"
                    name="video"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="w-full rounded-xl border p-3"
                  />
                  <p className="mt-2 text-sm text-gray-500">
                    Upload a video up to 6 MB. Videos keep their original format so they remain playable. Leave it empty to show no video{editingProduct?.video ? " or keep the current video" : ""}.
                  </p>
                </div>

                {productError && <p role="alert" className="text-sm text-red-600">{productError}</p>}

                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="w-full rounded-xl bg-red-600 py-3 font-bold text-white transition hover:bg-black"
                >
                  {isSavingProduct ? "Saving Product..." : editingProduct ? "Save Changes" : "Add Product"}
                </button>
                {editingProduct && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProduct(null);
                      setProductChoiceFields();
                      setProductError("");
                      setActiveMenu("Products");
                    }}
                    className="w-full rounded-xl border border-gray-300 py-3 font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                )}

              </form>

            </div>

          </div>
        )}

        {activeMenu === "Category" && (
          <div className="p-5 md:p-8">
            <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-sm md:p-8">
              <h3 className="text-2xl font-bold">Store Categories</h3>
              <p className="mt-2 text-sm text-gray-500">
                Create category pages here and assign products to them in the product form. Use the Navbar section to choose which pages appear in the main navigation and arrange their order.
              </p>

              <form onSubmit={handleAddCategory} className="mt-6 flex flex-col gap-3 sm:flex-row">
                <label htmlFor="new-category-name" className="sr-only">Category name</label>
                <input
                  id="new-category-name"
                  type="text"
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                  placeholder="Enter category name"
                  required
                  className="min-w-0 flex-1 rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                />
                <button
                  type="submit"
                  disabled={isSavingCategory || isLoadingCategories}
                  className="rounded-xl bg-black px-6 py-3 font-semibold text-white transition hover:bg-red-600 disabled:opacity-60"
                >
                  {isLoadingCategories ? "Loading categories..." : isSavingCategory ? "Saving..." : "Create Category"}
                </button>
              </form>

              {categoryError && <p role="alert" className="mt-4 text-sm text-red-600">{categoryError}</p>}
              {categoryNotice && <p role="status" className="mt-4 text-sm text-green-700">{categoryNotice}</p>}

              <div className="mt-8">
                {isLoadingCategories ? (
                  <p className="mt-3 text-sm text-gray-500">Loading categories...</p>
                ) : categories.length ? (
                  <>
                    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                      {categories.map((category) => (
                      <li key={category.slug} className="space-y-3 px-4 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <form
                            onSubmit={(event) => handleRenameCategory(event, category)}
                            className="flex min-w-0 flex-1 items-center gap-2"
                          >
                            <label htmlFor={`category-name-${category.slug}`} className="sr-only">
                              Rename {category.name}
                            </label>
                            <input
                              id={`category-name-${category.slug}`}
                              type="text"
                              value={categoryNameEdits[category.slug] ?? category.name}
                              onChange={(event) => setCategoryNameEdits((current) => ({
                                ...current,
                                [category.slug]: event.target.value,
                              }))}
                              required
                              className="min-w-0 flex-1 rounded-lg border px-3 py-2 font-medium text-gray-800 outline-none focus:border-red-500"
                            />
                            <button
                              type="submit"
                              disabled={isSavingCategory || (categoryNameEdits[category.slug] ?? category.name).trim() === category.name}
                              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:border-red-600 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isSavingCategory ? "Saving..." : "Rename"}
                            </button>
                          </form>
                          <div className="flex items-center gap-3">
                            <a
                              href={`/category/${category.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-sm font-medium text-red-600 hover:underline"
                            >
                              View page
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(category)}
                              disabled={isSavingCategory}
                              className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 transition hover:border-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Delete Page
                            </button>
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`category-product-type-${category.slug}`} className="mb-1 block text-sm font-medium text-gray-700">
                            Product type for this page
                          </label>
                          <select
                            id={`category-product-type-${category.slug}`}
                            value={category.productType || getCategoryProductType(category.name)}
                            onChange={(event) => setCategories((current) => current.map((item) => (
                              item.slug === category.slug ? { ...item, productType: event.target.value } : item
                            )))}
                            className="w-full rounded-lg border px-3 py-2 outline-none focus:border-red-500 sm:max-w-xs"
                          >
                            {categoryProductTypeOptions.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </div>
                      </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={handleSaveCategorySettings}
                      disabled={isSavingCategory}
                      className="mt-4 rounded-xl bg-black px-5 py-3 font-semibold text-white transition hover:bg-red-600 disabled:opacity-60"
                    >
                      {isSavingCategory ? "Saving..." : "Save Category Settings"}
                    </button>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-gray-500">No category pages yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {activeMenu === "Navbar" && (
          <div className="p-5 md:p-8">
            <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-sm md:p-8">
              <h3 className="text-2xl font-bold">Main Navbar Pages</h3>
              <p className="mt-2 text-sm text-gray-500">
                Choose which pages to show and enter a unique positive order number for each visible page. Lower numbers appear earlier in the navbar.
              </p>

              {isLoadingNavbar ? (
                <p className="mt-6 text-sm text-gray-500">Loading navbar pages...</p>
              ) : (
                <>
                  <ul className="mt-6 divide-y divide-gray-100 rounded-xl border border-gray-200">
                    {navbarPages.map((page) => (
                      <li key={page.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                        <div>
                          <p className="font-medium text-gray-800">{page.label}</p>
                          <p className="text-sm text-gray-500">{page.path}</p>
                        </div>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={page.visible}
                            onChange={(event) => updateNavbarPage(page.id, { visible: event.target.checked })}
                            className="h-4 w-4 accent-red-600"
                          />
                          Show in navbar
                        </label>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          Order
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={page.order}
                            onChange={(event) => updateNavbarPage(page.id, {
                              order: Number(event.target.value),
                            })}
                            aria-label={`${page.label} navbar order`}
                            className="w-20 rounded-lg border px-2 py-1.5 outline-none focus:border-red-500"
                          />
                        </label>
                      </li>
                    ))}
                  </ul>

                  {navbarError && <p role="alert" className="mt-4 text-sm text-red-600">{navbarError}</p>}
                  {navbarNotice && <p role="status" className="mt-4 text-sm text-green-700">{navbarNotice}</p>}

                  <button
                    type="button"
                    onClick={handleSaveNavbar}
                    disabled={isSavingNavbar || !hasLoadedNavbar}
                    className="mt-5 rounded-xl bg-black px-6 py-3 font-semibold text-white transition hover:bg-red-600 disabled:opacity-60"
                  >
                    {isSavingNavbar ? "Saving..." : !hasLoadedNavbar ? "Settings unavailable" : "Save Navbar"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Customers */}
        {activeMenu === "Customers" && (
          <div className="p-5 md:p-8">

            <div className="rounded-2xl bg-white p-6 shadow-sm">
              <h3 className="mb-6 text-2xl font-bold">
                Customers
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left">

                  <thead className="bg-gray-50">
                    <tr>
                      <th className="p-4">Name</th>
                      <th className="p-4">Phone</th>
                      <th className="p-4">Orders</th>
                      <th className="p-4">Total Spent</th>
                    </tr>
                  </thead>

                  <tbody>
                    {customers.map((customer) => (
                      <tr
                        key={customer.phone}
                        className="border-t"
                      >
                        <td className="p-4 font-semibold">
                          {customer.name}
                        </td>
                        <td className="p-4">
                          {customer.phone}
                        </td>
                        <td className="p-4">
                          {customer.orderCount}
                        </td>
                        <td className="p-4 font-semibold">
                          ৳{customer.totalSpent.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                    {customers.length === 0 && (
                      <tr className="border-t">
                        <td colSpan="4" className="p-8 text-center text-gray-500">
                          No customers yet.
                        </td>
                      </tr>
                    )}
                  </tbody>

                </table>
              </div>
            </div>

          </div>
        )}

        {/* Settings */}
        {activeMenu === "Settings" && (
          <div className="p-5 md:p-8">

            <div className="mx-auto mb-6 max-w-4xl rounded-2xl bg-white p-6 shadow-sm">
              <h3 className="text-2xl font-bold">Home Page Hero Images</h3>
              <p className="mt-2 text-sm text-gray-500">
                Set the image used for each of the four home page carousel slides.
              </p>

              <form onSubmit={handleSaveHeroImage} className="mt-5 space-y-4">
                <div className="grid gap-5 sm:grid-cols-2">
                  {heroImages.map((image, index) => (
                    <div key={`hero-slide-${index}`} className="rounded-xl border border-gray-200 p-4">
                      <h4 className="mb-3 font-semibold">Slide {index + 1}</h4>
                      <img
                        src={image}
                        alt={`Current home page hero slide ${index + 1}`}
                        className="h-40 w-full rounded-lg bg-gray-100 object-cover"
                      />
                      <label htmlFor={`hero-image-url-${index}`} className="mb-2 mt-4 block text-sm font-medium">
                        Image URL
                      </label>
                      <input
                        id={`hero-image-url-${index}`}
                        type="text"
                        inputMode="url"
                        name={`heroImageUrl-${index}`}
                        value={image}
                        onChange={(event) => setHeroImages((current) => current.map(
                          (currentImage, imageIndex) => imageIndex === index ? event.target.value : currentImage,
                        ))}
                        placeholder="https://example.com/hero-image.jpg"
                        className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                      />
                      <label htmlFor={`hero-image-file-${index}`} className="mb-2 mt-4 block text-sm font-medium">
                        Or upload a new image
                      </label>
                      <input
                        id={`hero-image-file-${index}`}
                        type="file"
                        name={`heroImageFile-${index}`}
                        accept="image/*"
                        className="w-full rounded-xl border p-3"
                      />
                    </div>
                  ))}
                </div>
                <p className="text-sm text-gray-500">
                  Uploaded images must be 1 MB or smaller. Uploading requires Supabase storage to be configured.
                </p>
                {heroImageError && <p role="alert" className="text-sm text-red-600">{heroImageError}</p>}
                {heroImageNotice && <p role="status" className="text-sm text-green-700">{heroImageNotice}</p>}
                <button
                  type="submit"
                  disabled={isSavingHeroImage}
                  className="rounded-xl bg-black px-6 py-3 font-semibold text-white transition hover:bg-red-600 disabled:opacity-60"
                >
                  {isSavingHeroImage ? "Saving..." : "Save Hero Image"}
                </button>
              </form>
            </div>

            <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-sm">

              <h3 className="mb-6 text-2xl font-bold">
                Store Settings
              </h3>

              <div className="space-y-5">

                <div>
                  <label className="mb-2 block font-medium">
                    Store Name
                  </label>
                  <input
                    type="text"
                    defaultValue="ANAN Store"
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block font-medium">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    placeholder="01XXXXXXXXX"
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block font-medium">
                    Delivery Charge
                  </label>
                  <input
                    type="number"
                    defaultValue="60"
                    className="w-full rounded-xl border px-4 py-3 outline-none focus:border-red-500"
                  />
                </div>

                <button className="rounded-xl bg-black px-6 py-3 font-semibold text-white hover:bg-red-600">
                  Save Changes
                </button>

              </div>

            </div>

          </div>
        )}

        {activeMenu === "Meta Pixel+CAPI" && (
          <div className="p-5 md:p-8">
            <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-sm md:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-bold">Meta Pixel + Conversions API</h3>
                  <p className="mt-2 max-w-2xl text-sm text-gray-500">
                    The browser Pixel records PageView, ViewContent, AddToCart, and InitiateCheckout. Purchase is
                    sent server-side only after an authorized store admin approves a COD order.
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${
                  metaPixelSettings.enabled ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600"
                }`}>
                  {metaPixelSettings.enabled ? "Tracking enabled" : "Tracking disabled"}
                </span>
              </div>

              {!hasLoadedMetaPixelSettings ? (
                <p className="mt-6 text-sm text-gray-500">Loading Meta Pixel settings...</p>
              ) : (
                <form onSubmit={handleSaveMetaPixel} className="mt-7 space-y-6">
                  <div className="grid gap-4 sm:grid-cols-[200px_1fr] sm:items-center">
                    <label htmlFor="meta-pixel-type" className="text-sm font-medium text-gray-700">
                      Type of Pixel
                    </label>
                    <select
                      id="meta-pixel-type"
                      value="meta-capi"
                      disabled
                      className="w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-gray-700"
                    >
                      <option value="meta-capi">Meta Pixel + Conversions API</option>
                    </select>

                    <label htmlFor="meta-pixel-id" className="text-sm font-medium text-gray-700">
                      Pixel ID
                    </label>
                    <input
                      id="meta-pixel-id"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={metaPixelSettings.pixelId}
                      onChange={(event) => setMetaPixelSettings((current) => ({
                        ...current,
                        pixelId: event.target.value,
                      }))}
                      placeholder="e.g. 1234567890"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-red-500"
                    />

                    <label htmlFor="meta-capi-token" className="text-sm font-medium text-gray-700">
                      Conversions API Token
                    </label>
                    <div>
                      <input
                        id="meta-capi-token"
                        type="password"
                        autoComplete="new-password"
                        value={metaPixelSettings.capiToken}
                        onChange={(event) => setMetaPixelSettings((current) => ({
                          ...current,
                          capiToken: event.target.value,
                        }))}
                        placeholder={metaPixelSettings.hasCapiToken ? "Saved securely — leave blank to keep it" : "Paste your Meta access token"}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-red-500"
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        Use a Meta token with access to this Pixel/data source. It is stored in an admin-only table
                        and never sent to the browser.
                      </p>
                    </div>

                    <label htmlFor="meta-test-event-code" className="text-sm font-medium text-gray-700">
                      Test Event Code <span className="font-normal text-gray-400">(optional)</span>
                    </label>
                    <input
                      id="meta-test-event-code"
                      type="text"
                      autoComplete="off"
                      value={metaPixelSettings.testEventCode}
                      onChange={(event) => setMetaPixelSettings((current) => ({
                        ...current,
                        testEventCode: event.target.value,
                      }))}
                      placeholder="e.g. TEST12345"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-red-500"
                    />

                    <label htmlFor="meta-excluded-pages" className="text-sm font-medium text-gray-700">
                      Excluded Pages <span className="text-xs italic text-gray-400">(Premium only)</span>
                    </label>
                    <select
                      id="meta-excluded-pages"
                      disabled
                      className="w-full cursor-not-allowed rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-gray-500"
                    >
                      <option>All storefront pages are tracked</option>
                    </select>
                  </div>

                  <label className="flex items-start gap-3 rounded-xl border border-gray-200 p-4">
                    <input
                      type="checkbox"
                      checked={metaPixelSettings.enabled}
                      onChange={(event) => setMetaPixelSettings((current) => ({
                        ...current,
                        enabled: event.target.checked,
                      }))}
                      className="mt-1 h-4 w-4 accent-red-600"
                    />
                    <span>
                      <span className="block font-semibold text-gray-900">Enable Meta tracking</span>
                      <span className="mt-1 block text-sm text-gray-500">
                        Send storefront events from the Pixel and approved-order Purchase events through CAPI.
                      </span>
                    </span>
                  </label>

                  <p className="text-sm italic leading-6 text-gray-500">
                    Purchase events are never sent when a customer submits the form. Only an approved order can trigger
                    the server-side event.
                  </p>

                  {metaPixelError && <p role="alert" className="text-sm text-red-600">{metaPixelError}</p>}
                  {metaPixelNotice && <p role="status" className="text-sm text-green-700">{metaPixelNotice}</p>}

                  <button
                    type="submit"
                    disabled={isSavingMetaPixel}
                    className="rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isSavingMetaPixel ? "Saving..." : "Save Meta Pixel Settings"}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {activeMenu === "AI Sales Agent" && (
          <div className="p-4 md:p-6 xl:p-8">
            <div className="mb-6 flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600 text-2xl text-white shadow-sm">
                🤖
              </div>
              <div>
                <h2 className="text-2xl font-bold text-gray-900 md:text-3xl">AI Sales Agent</h2>
                <p className="mt-1 text-sm text-gray-500">
                  Manage your Messenger AI assistant, customer conversations, learning, and automation.
                </p>
              </div>
            </div>

            {!supabase ? (
              <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                Supabase is not configured. AI Sales Agent data cannot be loaded.
              </p>
            ) : !isAuthenticated ? (
              <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                Sign in as an authorized administrator to load AI Sales Agent data.
              </p>
            ) : !hasLoadedAiAgent ? (
              <div className="rounded-2xl bg-white p-6 text-sm text-gray-500 shadow-sm">Loading AI Sales Agent data...</div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                  {[
                    { label: "AI Agent Status", value: "Backend Pending", icon: "▶", color: "text-amber-500", bg: "bg-amber-100" },
                    { label: "Total Conversations", value: hasLoadedAiAgentData ? aiAgentStats.conversations.toLocaleString() : "—", icon: "💬", color: "text-indigo-500", bg: "bg-indigo-100" },
                    { label: "Total Customers", value: hasLoadedAiAgentData ? aiAgentStats.customers.toLocaleString() : "—", icon: "👥", color: "text-blue-500", bg: "bg-blue-100" },
                    { label: "Incoming Messages", value: hasLoadedAiAgentData ? aiAgentStats.incomingMessages.toLocaleString() : "—", icon: "📧", color: "text-sky-500", bg: "bg-sky-100" },
                    { label: "AI Replies", value: hasLoadedAiAgentData ? aiAgentStats.outgoingMessages.toLocaleString() : "—", icon: "↩", color: "text-violet-500", bg: "bg-violet-100" },
                    { label: "Pending Handoffs", value: hasLoadedAiAgentData ? aiAgentStats.pendingHandoffs.toLocaleString() : "—", icon: "🤝", color: "text-red-500", bg: "bg-red-100" },
                    { label: "Learning Approvals", value: hasLoadedAiAgentData ? aiAgentStats.pendingLearning.toLocaleString() : "—", icon: "🎓", color: "text-green-500", bg: "bg-green-100" },
                  ].map((card) => (
                    <div key={card.label} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                      <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-full ${card.bg} ${card.color}`}>
                        <span className="text-base">{card.icon}</span>
                      </div>
                      <p className="text-sm text-gray-500">{card.label}</p>
                      <p className="mt-1 text-2xl font-bold text-gray-900">{card.value}</p>
                      {card.label === "AI Agent Status" && (
                        <span className="mt-2 inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          Backend integration pending
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-6 overflow-x-auto rounded-xl border border-gray-100 bg-white p-1.5 shadow-sm">
                  <div className="flex min-w-max items-center gap-1">
                    {[
                      ["Overview", "⌂", false],
                      ["Conversations", "💬", true],
                      ["Customer Memory", "👥", true],
                      ["AI Learning Center", "💡", true],
                      ["AI Settings", "⚙", true],
                      ["Order Requests", "🛒", true],
                      ["Activity Logs", "☷", true],
                    ].map(([tab, icon, comingSoon]) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setAiAgentTab(tab)}
                        className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition ${
                          aiAgentTab === tab
                            ? "bg-red-600 text-white"
                            : "text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        <span>{icon}</span>
                        {tab}
                        {comingSoon && (
                          <span className={`rounded-full px-2 py-0.5 text-[10px] ${
                            aiAgentTab === tab ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                          }`}>
                            Coming Soon
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {aiAgentError && (
                  <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {aiAgentError}
                  </p>
                )}
                {aiAgentNotice && (
                  <p role="status" className="mt-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                    {aiAgentNotice}
                  </p>
                )}

                {aiAgentTab === "Overview" && (
                  <div className="mt-6 grid gap-5 lg:grid-cols-[1.55fr_1fr]">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:col-span-2">
                        <h3 className="flex items-center gap-2 font-bold text-gray-900">
                          <span className="text-red-600">⌁</span>
                          AI Agent Overview
                        </h3>
                        <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-amber-50 px-4 py-4">
                          <div className="flex items-center gap-3">
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-white">!</span>
                            <div>
                              <p className="font-semibold text-gray-900">Backend integration pending</p>
                              <p className="mt-1 text-sm text-gray-600">
                                Settings are saved as preferences only. The AI bot and automatic replies are not active until the Messenger webhook is implemented and tested.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isSavingAiAgent}
                            onClick={() => handleSaveAiAgentSetting("enabled", !aiAgentSettings.enabled)}
                            className="shrink-0 rounded-full bg-gray-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-60"
                          >
                            Turn {aiAgentSettings.enabled ? "off" : "on"} setting
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-gray-900">Recent Activity</h3>
                        </div>
                        <div className="mt-4 space-y-3">
                          {aiRecentActivity.length === 0 ? (
                            <p className="rounded-lg bg-gray-50 px-3 py-4 text-sm text-gray-500">
                              {hasLoadedAiAgentData ? "No Messenger activity recorded yet." : "Activity data is unavailable."}
                            </p>
                          ) : aiRecentActivity.map((activity) => (
                            <div key={activity.id} className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-0">
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-red-500" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-gray-800">{activity.message || activity.event_type}</p>
                                <p className="mt-1 text-xs text-gray-400">
                                  {activity.created_at ? formatOrderDate(activity.created_at) : "Just now"}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                        <button type="button" onClick={() => setAiAgentTab("Activity Logs")} className="mt-4 text-sm font-semibold text-gray-700 hover:text-red-600">
                          View All Activity →
                        </button>
                      </div>

                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="font-bold text-gray-900">Messenger Connection</h3>
                          <button
                            type="button"
                            onClick={() => void refreshMessengerStatus()}
                            disabled={isLoadingMessengerStatus}
                            className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isLoadingMessengerStatus ? "Refreshing..." : "Refresh Status"}
                          </button>
                        </div>
                        {messengerStatusError ? (
                          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">
                            {messengerStatusError}
                          </p>
                        ) : isLoadingMessengerStatus && !messengerStatus ? (
                          <p role="status" className="mt-4 rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-600">
                            Checking Messenger connection status...
                          </p>
                        ) : messengerStatus ? (
                          <dl className="mt-4 space-y-3">
                            {[
                              ["API Status", "Available", true],
                              [
                                "Supabase Database Connection",
                                messengerStatus.databaseConnected
                                  ? "Connected"
                                  : messengerStatus.databaseConfigured
                                    ? "Connection failed"
                                    : "Not configured",
                                messengerStatus.databaseConnected,
                              ],
                              [
                                "Meta Configuration",
                                messengerStatus.metaConfigured ? "Configured" : "Incomplete",
                                messengerStatus.metaConfigured,
                              ],
                              [
                                "Page Access Token Configuration",
                                messengerStatus.pageAccessTokenConfigured ? "Configured" : "Missing",
                                messengerStatus.pageAccessTokenConfigured,
                              ],
                              [
                                "Webhook Verification Status",
                                messengerStatus.webhookVerified ? "Verified" : "Not Verified",
                                messengerStatus.webhookVerified,
                              ],
                              [
                                "Webhook Verified At",
                                messengerStatus.webhookVerifiedAt
                                  ? formatOrderDate(messengerStatus.webhookVerifiedAt)
                                  : "No successful verification recorded",
                                messengerStatus.webhookVerified,
                              ],
                              [
                                "Last Incoming Webhook POST",
                                messengerStatus.lastIncomingPostAt
                                  ? formatOrderDate(messengerStatus.lastIncomingPostAt)
                                  : "No signed POST recorded",
                                Boolean(messengerStatus.lastIncomingPostAt),
                              ],
                              [
                                "Last Incoming Message",
                                messengerStatus.lastIncomingMessageAt
                                  ? formatOrderDate(messengerStatus.lastIncomingMessageAt)
                                  : "No messages recorded",
                                Boolean(messengerStatus.lastIncomingMessageAt),
                              ],
                              [
                                "Automatic Reply Status",
                                messengerStatus.automaticRepliesActive ? "Active" : "Disabled",
                                messengerStatus.automaticRepliesActive,
                              ],
                            ].map(([label, value, positive]) => (
                              <div key={label} className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                                <dt className="text-sm text-gray-600">{label}</dt>
                                <dd className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  positive ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                                }`}>
                                  {value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p role="status" className="mt-4 rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-600">
                            Messenger status has not been checked.
                          </p>
                        )}
                      </div>

                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:col-span-2">
                        <h3 className="font-bold text-gray-900">Quick Actions</h3>
                        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {[
                            ["Conversations", "💬", "Conversations"],
                            ["Knowledge Base", "📖", "AI Learning Center"],
                            ["AI Settings", "⚙", "AI Settings"],
                            ["Order Requests", "🛒", "Order Requests"],
                            ["Activity Logs", "📊", "Activity Logs"],
                            ["Customer Memory", "👥", "Customer Memory"],
                          ].map(([label, icon, tab]) => (
                            <button
                              key={label}
                              type="button"
                              onClick={() => setAiAgentTab(tab)}
                              className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-center text-sm font-semibold text-gray-800 transition hover:border-red-300 hover:bg-red-50"
                            >
                              <span className="text-xl">{icon}</span>
                              {label}
                              <span className="text-xs font-medium text-gray-500">Coming Soon</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                      <h3 className="font-bold text-gray-900">Settings (not active)</h3>
                      <p className="mt-2 text-sm text-amber-800">
                        Backend integration pending. These toggles save preferences only and do not start an AI bot or send Messenger replies.
                      </p>
                      <div className="mt-4 space-y-3">
                        {[
                          ["AI Agent setting", "enabled"],
                          ["Automatic Replies setting", "automatic_replies"],
                        ].map(([label, field]) => (
                          <label key={field} className="flex items-center justify-between rounded-xl border border-gray-200 px-4 py-3">
                            <span className="text-sm font-semibold text-gray-800">{label}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(aiAgentSettings[field])}
                              disabled={isSavingAiAgent}
                              onChange={(event) => handleSaveAiAgentSetting(field, event.target.checked)}
                              className="h-5 w-5 accent-red-600"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {aiAgentTab !== "Overview" && (
                  <div className="mt-6 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-xl font-bold text-gray-900">{aiAgentTab}</h3>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Coming Soon</span>
                    </div>
                    <p className="mt-2 text-sm text-gray-500">
                      This section is not integrated yet. Messenger backend integration and the features for this section are pending.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {editingOrder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-order-title"
          >
            <form
              onSubmit={handleSaveEditedOrder}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h2 id="edit-order-title" className="text-xl font-bold">Edit order #{editingOrder.id}</h2>
                  <p className="mt-1 text-sm text-gray-500">Order date: {formatOrderDate(editingOrder.createdAt)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  aria-label="Close edit order dialog"
                  className="rounded-lg px-3 py-1 text-2xl leading-none text-gray-500 hover:bg-gray-100"
                >
                  ×
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-gray-700">
                  Customer name
                  <input
                    name="customerName"
                    value={editingOrder.customerName}
                    onChange={handleEditOrderField}
                    maxLength="100"
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  Phone
                  <input
                    name="phone"
                    type="tel"
                    value={editingOrder.phone}
                    onChange={handleEditOrderField}
                    maxLength="40"
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
                  Delivery address
                  <textarea
                    name="address"
                    value={editingOrder.address}
                    onChange={handleEditOrderField}
                    maxLength="500"
                    rows="3"
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
                  Product
                  <select
                    name="productId"
                    value={editingOrder.productId}
                    onChange={handleEditOrderProduct}
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  >
                    {!editingOrder.productId && <option value="">Unlinked historical product</option>}
                    {editingOrder.productId
                      && !products.some((product) => product.id === editingOrder.productId)
                      && <option value={editingOrder.productId}>{editingOrder.productName} (current)</option>}
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>{product.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  Quantity
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    max="1000"
                    step="1"
                    value={editingOrder.quantity}
                    onChange={handleEditOrderField}
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <div className="block text-sm font-medium text-gray-700 sm:col-span-2">
                  <p>Product choices</p>
                  <ProductChoices
                    product={products.find((product) => product.id === editingOrder.productId)}
                    size={editingOrder.size}
                    selectedOptions={editingOrder.selectedOptions || {}}
                    onSizeChange={(size) => setEditingOrder((current) => ({ ...current, size }))}
                    onOptionChange={(name, value) => setEditingOrder((current) => ({
                      ...current,
                      selectedOptions: { ...(current.selectedOptions || {}), [name]: value },
                    }))}
                    className="mt-1"
                  />
                </div>
                <label className="block text-sm font-medium text-gray-700">
                  Unit price (৳)
                  <input
                    name="unitPrice"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editingOrder.unitPrice}
                    onChange={handleEditOrderField}
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  Delivery charge (৳)
                  <input
                    name="deliveryCharge"
                    type="number"
                    min="0"
                    step="0.01"
                    value={editingOrder.deliveryCharge}
                    onChange={handleEditOrderField}
                    required
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
                  Status
                  <select
                    name="status"
                    value={editingOrder.status}
                    onChange={handleEditOrderField}
                    className="mt-1 w-full rounded-lg border px-3 py-2"
                  >
                    <option>Pending</option>
                    <option>Processing</option>
                    <option>Shipped</option>
                    <option>Delivered</option>
                    <option>Cancelled</option>
                  </select>
                </label>
              </div>

              <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
                New total: ৳{(
                  (Number(editingOrder.unitPrice) || 0) * (Number(editingOrder.quantity) || 0)
                  + (Number(editingOrder.deliveryCharge) || 0)
                ).toFixed(2)}. Changing a product or quantity adjusts available stock. An already-sent Meta Purchase event is not changed.
              </p>
              {ordersError && <p role="alert" className="mt-3 text-sm text-red-600">{ordersError}</p>}

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="rounded-lg border border-gray-300 px-4 py-2 font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditedOrder}
                  className="rounded-lg bg-black px-5 py-2 font-semibold text-white hover:bg-red-600 disabled:opacity-60"
                >
                  {isSavingEditedOrder ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        )}

      </main>
    </div>
  );
};

export default Admin;