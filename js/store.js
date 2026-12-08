(function () {
  "use strict";

  const products = window.JRC_CATALOG || [];

  const config = window.JRC_CONFIG || {};
  const ready = Boolean(config.supabaseUrl && config.supabaseAnonKey && window.supabase);
  const client = ready ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { storage: window.sessionStorage }
  }) : null;

  function formatPrice(value) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(Number(value) || 0);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function imageUrl(value) {
    const url = String(value || "");
    if (/^(assets\/|https:\/\/)/i.test(url)) return escapeHtml(url);
    return "assets/images/menu-placeholder.svg";
  }

  function readCart() {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem("jrc-cart-v1") || "[]");
      if (!Array.isArray(saved)) return [];
      return saved.filter(function (line) {
        return line && typeof line.productId === "string" &&
          Number.isInteger(Number(line.quantity)) && Number(line.quantity) >= 1 && Number(line.quantity) <= 50;
      });
    } catch (error) {
      return [];
    }
  }

  function writeCart(lines) {
    window.sessionStorage.setItem("jrc-cart-v1", JSON.stringify(lines));
  }

  window.JRC = Object.freeze({
    client: client,
    isConfigured: ready,
    products: products,
    formatPrice: formatPrice,
    escapeHtml: escapeHtml,
    imageUrl: imageUrl,
    readCart: readCart,
    writeCart: writeCart
  });
}());
