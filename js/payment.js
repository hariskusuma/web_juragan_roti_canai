(function () {
  "use strict";

  const app = window.JRC;
  let order = null;
  let refreshing = false;

  function showOrderUnavailable() {
    document.getElementById("payment-code").textContent = "Tidak ditemukan";
    document.getElementById("payment-heading").textContent = "Pesanan tidak ditemukan.";
    document.getElementById("payment-heading-emphasis").textContent = "";
    document.getElementById("payment-status").textContent = "Pesanan tidak tersedia";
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
    document.getElementById("payment-heading").textContent = "Memeriksa pembayaran";
    document.getElementById("payment-heading-emphasis").textContent = "pesananmu...";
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
    const simulated = paid && data.payment_method === "demo";
    document.getElementById("payment-heading").textContent = simulated ? "Pembayaran simulasi" : paid ? "Pembayaran" : "Menunggu";
    document.getElementById("payment-heading-emphasis").textContent = simulated ? "berhasil." : paid ? "dikonfirmasi." : "pembayaran.";
    document.getElementById("payment-status").textContent = simulated
      ? "Pembayaran simulasi berhasil"
      : paid ? "Pembayaran dikonfirmasi" : "Menunggu pembayaran";
    document.getElementById("payment-message").textContent = simulated
      ? "Pesananmu berhasil dibuat. Ini hanya simulasi; tidak ada uang yang ditarik atau ditransfer."
      : paid ? "Admin telah mengonfirmasi pembayaran pesananmu."
        : "Pesanan ini belum dibayar. Hubungi admin untuk konfirmasi.";
    document.getElementById("payment-refresh").textContent = simulated
      ? "Selesai — kamu bisa lanjut melihat status pesanan."
      : "Status diperiksa otomatis setiap 15 detik.";
    document.querySelector(".payment-result-icon").textContent = paid ? "✓" : "…";
  }

  if (readOrder()) {
    refreshStatus();
    window.setInterval(refreshStatus, 15000);
  }
}());
