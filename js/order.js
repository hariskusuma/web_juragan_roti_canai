(function () {
  "use strict";

  const app = window.JRC;
  const feedback = document.getElementById("order-feedback");
  const labels = [
    ["pending", "Pesanan diterima", "Menunggu dapur"],
    ["preparing", "Sedang disiapkan", "Canai pilihanmu sedang diproses"],
    ["ready", "Siap diambil / dikirim", "Pesanan siap menuju kepadamu"],
    ["completed", "Selesai", "Selamat menikmati!"]
  ];
  let request = null;
  let inFlight = false;
  let reviewInFlight = false;

  function readRequest() {
    const search = new URLSearchParams(window.location.search);
    if (search.get("code")) {
      document.getElementById("order-code").textContent = search.get("code");
    }
    try {
      request = JSON.parse(sessionStorage.getItem("jrc-current-order-v1") || "null");
      if (request && request.orderCode && request.phone) {
        request = { orderCode: request.orderCode, phone: request.phone };
        return;
      }
    } catch (error) {
      request = null;
    }
    try {
      request = JSON.parse(sessionStorage.getItem("jrc-track-request-v1") || "null");
    } catch (error) {
      request = null;
    }
  }

  function showMessage(message, isError) {
    feedback.textContent = message;
    feedback.classList.toggle("is-error", Boolean(isError));
  }

  function statusMarkup(order) {
    const cancelled = order.status === "cancelled";
    const currentIndex = labels.findIndex(function (entry) { return entry[0] === order.status; });
    const steps = cancelled
      ? '<div class="timeline-cancelled"><span>×</span><div><b>Pesanan dibatalkan</b><small>Hubungi admin jika kamu memerlukan bantuan.</small></div></div>'
      : labels.map(function (entry, index) {
        const state = index < currentIndex || order.status === "completed" ? "is-done" : index === currentIndex ? "is-current" : "";
        return '<div class="timeline-step ' + state + '"><span>' + (index < currentIndex || order.status === "completed" ? "✓" : String(index + 1).padStart(2, "0")) + '</span><div><b>' + entry[1] + '</b><small>' + entry[2] + '</small></div></div>';
      }).join("");
    const items = (order.items || []).map(function (item) {
      const options = item.options || {};
      const details = [];
      const spice = { mild: "Pedas ringan", medium: "Pedas sedang", hot: "Pedas" };
      const texture = { soft: "Lebih lembut", standard: "Tekstur standar", crispy: "Lebih renyah" };
      const sweetness = { regular: "Manis normal", less_sweet: "Kurangi manis" };
      if (spice[options.spice_level]) details.push(spice[options.spice_level]);
      if (texture[options.texture]) details.push(texture[options.texture]);
      if (sweetness[options.sweetness]) details.push(sweetness[options.sweetness]);
      if (options.side_dish) details.push(options.side_dish.name);
      (options.additions || []).forEach(function (addition) { details.push(addition.name); });
      if (item.note) details.push("Catatan: " + item.note);
      return '<li><span>' + app.escapeHtml(item.quantity + " × " + item.name) +
        (details.length ? '<small>' + app.escapeHtml(details.join(" · ")) + '</small>' : "") +
        '</span><b>' + app.formatPrice(item.unit_price * item.quantity) + '</b></li>';
    }).join("");
    const reviewProducts = new Set();
    const reviews = order.status === "completed" ? (order.items || []).filter(function (item) {
      if (!item.product_id || item.reviewed || reviewProducts.has(item.product_id)) return false;
      reviewProducts.add(item.product_id);
      return true;
    }).map(function (item) {
      return '<form class="review-form" data-review-form data-review-product="' + app.escapeHtml(item.product_id) + '">' +
        '<b>' + app.escapeHtml(item.name) + '</b>' +
        '<label>Rating<select name="rating" required><option value="5">★★★★★ · Sangat suka</option><option value="4">★★★★ · Suka</option><option value="3">★★★ · Cukup</option><option value="2">★★ · Kurang</option><option value="1">★ · Tidak suka</option></select></label>' +
        '<label>Catatan <span>(opsional)</span><textarea name="comment" maxlength="500" rows="2" placeholder="Apa yang paling kamu suka?"></textarea></label>' +
        '<button class="button button-outline" type="submit">Kirim ulasan</button><p class="review-feedback" role="status"></p></form>';
    }).join("") : "";
    const reviewSection = order.status === "completed"
      ? '<section class="order-reviews"><p class="eyebrow">PESANAN SELESAI</p><h3>Bagaimana canai pilihanmu?</h3>' +
        (reviews || '<p class="review-thanks">Terima kasih sudah berbagi pengalaman dengan Juragan Roti Canai.</p>') + '</section>'
      : "";
    const payment = order.payment_status === "paid"
      ? order.payment_method === "demo" ? "Simulasi berhasil · tanpa transaksi nyata" : "Dikonfirmasi"
      : "Menunggu konfirmasi admin";
    return '<div class="timeline-list">' + steps + '</div>' +
      '<div class="order-detail-lines"><div><span>Cara menerima</span><b>' + (order.delivery_type === "delivery" ? "Delivery" : "Ambil sendiri") + '</b></div><div><span>Pembayaran</span><b>' + payment + '</b></div><div><span>Total produk</span><b>' + app.formatPrice(order.total) + '</b></div></div>' +
      '<ul class="tracked-items">' + items + '</ul>' + reviewSection;
  }

  async function refreshStatus() {
    if (!request || !request.orderCode || !request.phone || !app.isConfigured || !app.client || inFlight) return;
    inFlight = true;
    const { data, error } = await app.client.rpc("track_order", {
      p_order_code: request.orderCode,
      p_phone: request.phone
    });
    inFlight = false;
    if (error) {
      showMessage("Status belum bisa diperbarui. Akan dicoba lagi otomatis.", true);
      return;
    }
    if (!data) {
      showMessage("Pesanan tidak ditemukan. Periksa kode dan nomor WhatsApp.", true);
      return;
    }
    document.getElementById("order-code").textContent = data.order_code;
    document.getElementById("status-timeline").innerHTML = statusMarkup(data);
    showMessage("Diperbarui " + new Intl.DateTimeFormat("id-ID", { timeStyle: "short" }).format(new Date()) + " · status dicek otomatis.", false);
  }

  async function submitReview(event) {
    const form = event.target.closest("[data-review-form]");
    if (!form) return;
    event.preventDefault();
    if (!request || !app.isConfigured || !app.client || reviewInFlight) return;
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    const feedbackElement = form.querySelector(".review-feedback");
    reviewInFlight = true;
    button.disabled = true;
    feedbackElement.textContent = "Mengirim ulasan...";
    const { error } = await app.client.rpc("submit_product_review", {
      p_order_code: request.orderCode,
      p_phone: request.phone,
      p_product_id: form.dataset.reviewProduct,
      p_rating: Number(values.get("rating")),
      p_comment: String(values.get("comment") || "").trim()
    });
    reviewInFlight = false;
    button.disabled = false;
    if (error) {
      feedbackElement.textContent = "Ulasan belum terkirim: " + error.message;
      feedbackElement.classList.add("is-error");
      return;
    }
    await refreshStatus();
    showMessage("Ulasan berhasil dikirim. Terima kasih sudah berbagi!", false);
  }

  document.getElementById("order-lookup-form").addEventListener("submit", function (event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    request = {
      orderCode: String(data.get("orderCode")).trim(),
      phone: String(data.get("phone")).trim()
    };
    sessionStorage.setItem("jrc-track-request-v1", JSON.stringify(request));
    refreshStatus();
  });
  document.getElementById("status-timeline").addEventListener("submit", submitReview);

  readRequest();
  if (!app.isConfigured || !app.client) {
    showMessage("Hubungkan Supabase untuk melihat status pesanan online.", true);
  } else if (request) {
    refreshStatus();
    window.setInterval(refreshStatus, 15000);
  } else {
    showMessage("Masukkan kode pesanan dan nomor WhatsApp untuk mulai melacak.", false);
  }
}());
