(function () {
  "use strict";

  const app = window.JRC;
  let order = null;
  let refreshing = false;

  function showOrderUnavailable() {
    document.getElementById("payment-code").textContent = "Tidak ditemukan";
    document.getElementById("payment-message").textContent = "Kembali ke toko untuk membuat pesanan baru.";
    document.getElementById("payment-refresh").textContent = "Rincian pesanan hanya tersedia pada sesi browser saat checkout.";
    document.querySelector(".payment-result-icon").textContent = "!";
  }

  function readOrder() {
    try {
      order = JSON.parse(sessionStorage.getItem("jrc-current-order-v1") || "null");
    } catch (error) {
      order = null;
    }
    if (!order || !order.orderCode || !order.phone) {
      showOrderUnavailable();
      return false;
    }
    document.getElementById("payment-code").textContent = order.orderCode;
    document.getElementById("payment-total").textContent = app.formatPrice(order.total);
    return true;
  }

  async function refreshStatus() {
    if (!order || !app.isConfigured || !app.client || refreshing) return;
    refreshing = true;
    const { data, error } = await app.client.rpc("track_order", {
      p_order_code: order.orderCode,
      p_phone: order.phone
    });
    refreshing = false;
    if (error || !data) {
      document.getElementById("payment-message").textContent = "Belum dapat memperbarui status. Coba lagi sebentar.";
      return;
    }
    const paid = data.payment_status === "paid";
    document.getElementById("payment-status").textContent = paid ? "Pembayaran dikonfirmasi" : "Menunggu konfirmasi";
    document.getElementById("payment-message").textContent = paid
      ? "Admin telah mengonfirmasi pembayaran pesananmu."
      : "Admin akan menghubungimu untuk mengonfirmasi cara pembayaran.";
    document.querySelector(".payment-result-icon").textContent = paid ? "✓" : "…";
  }

  if (readOrder()) {
    refreshStatus();
    window.setInterval(refreshStatus, 15000);
  }
}());
