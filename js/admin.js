(function () {
  "use strict";

  const app = window.JRC;
  const loginView = document.getElementById("login-view");
  const dashboardView = document.getElementById("dashboard-view");
  const loginFeedback = document.getElementById("login-feedback");
  const dashboardFeedback = document.getElementById("dashboard-feedback");
  const productFeedback = document.getElementById("product-feedback");
  const statuses = [
    ["pending", "Baru"],
    ["preparing", "Sedang dimasak"],
    ["ready", "Siap diambil / dikirim"],
    ["completed", "Selesai"],
    ["cancelled", "Dibatalkan"]
  ];
  const paymentStatuses = [
    ["unpaid", "Belum dibayar"],
    ["paid", "Dibayar"],
    ["refunded", "Dikembalikan"]
  ];
  const productKindLabels = {
    main: "Menu utama",
    side: "Side dish",
    addon: "Extra / topping",
    drink: "Minuman",
    dessert: "Dessert"
  };
  let orders = [];
  let products = [];
  let reviews = [];
  let refreshTimer = null;

  function showMessage(element, message, isError) {
    element.textContent = message;
    element.classList.toggle("is-error", Boolean(isError));
  }

  function setView(isLoggedIn) {
    loginView.hidden = isLoggedIn;
    dashboardView.hidden = !isLoggedIn;
    document.getElementById("admin-user-actions").hidden = !isLoggedIn;
  }

  function statusLabel(status) {
    const item = statuses.find(function (entry) { return entry[0] === status; });
    return item ? item[1] : status;
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(value));
  }

  function renderMetrics() {
    const active = orders.filter(function (order) {
      return order.status === "pending" || order.status === "preparing" || order.status === "ready";
    }).length;
    const done = orders.filter(function (order) { return order.status === "completed"; });
    const sales = done.reduce(function (sum, order) { return sum + Number(order.total); }, 0);
    document.getElementById("metrics-grid").innerHTML =
      '<article class="metric-card"><span>Pesanan aktif</span><b>' + active + '</b></article>' +
      '<article class="metric-card"><span>Menu tersedia</span><b>' + products.filter(function (product) { return product.is_available; }).length + '</b></article>' +
      '<article class="metric-card"><span>Penjualan selesai</span><b>' + app.formatPrice(sales) + '</b></article>' +
      '<article class="metric-card"><span>Ulasan tampil</span><b>' + reviews.filter(function (review) { return review.is_visible; }).length + '</b></article>';
  }

  function renderOrders() {
    const target = document.getElementById("orders-list");
    const sorted = orders.slice().sort(function (a, b) {
      return new Date(b.created_at) - new Date(a.created_at);
    });
    document.getElementById("orders-count").textContent = sorted.length + " terbaru";
    if (!sorted.length) {
      target.innerHTML = '<p class="empty-admin">Belum ada pesanan masuk.</p>';
      return;
    }

    target.innerHTML = sorted.map(function (order) {
      const items = (order.order_items || []).map(function (item) {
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
        return app.escapeHtml(item.quantity + " × " + item.product_name + (details.length ? " (" + details.join(", ") + ")" : ""));
      }).join(" · ");
      const options = statuses.map(function (entry) {
        return '<option value="' + entry[0] + '" ' + (entry[0] === order.status ? "selected" : "") + '>' + entry[1] + '</option>';
      }).join("");
      const paymentOptions = paymentStatuses.map(function (entry) {
        return '<option value="' + entry[0] + '" ' + (entry[0] === order.payment_status ? "selected" : "") + '>' + entry[1] + '</option>';
      }).join("");
      return '<article class="order-admin-card"><div class="order-admin-main">' +
        '<div><span class="order-admin-id">' + app.escapeHtml(order.order_code) + '</span><h3>' + app.escapeHtml(order.customer_name) + '</h3><p>' + app.escapeHtml(formatDate(order.created_at)) + '</p></div>' +
        '<div><p>' + (order.delivery_type === "delivery" ? "Delivery · " + app.escapeHtml(order.address) : "Ambil sendiri") + '</p><p>WhatsApp: ' + app.escapeHtml(order.phone) + '</p><p class="order-items">' + (items || "Rincian tidak tersedia") + '</p></div>' +
        '<div class="order-admin-total"><b>' + app.formatPrice(order.total) + '</b><label class="sr-only" for="status-' + app.escapeHtml(order.id) + '">Status pesanan</label><select id="status-' + app.escapeHtml(order.id) + '" data-order-status="' + app.escapeHtml(order.id) + '">' + options + '</select><label class="sr-only" for="payment-' + app.escapeHtml(order.id) + '">Status pembayaran</label><select id="payment-' + app.escapeHtml(order.id) + '" data-order-payment="' + app.escapeHtml(order.id) + '">' + paymentOptions + '</select></div>' +
        '</div></article>';
    }).join("");
  }

  function renderProducts() {
    const target = document.getElementById("product-admin-list");
    if (!products.length) {
      target.innerHTML = '<p class="empty-admin">Belum ada produk. Tambahkan menu pertama.</p>';
      return;
    }
    target.innerHTML = products.map(function (product) {
      return '<article class="product-admin-item"><img src="' + app.imageUrl(product.image_url) + '" alt="" loading="lazy">' +
        '<div><h3>' + app.escapeHtml(product.name) + '</h3><p>' + app.formatPrice(product.price) + ' · ' + (productKindLabels[product.product_kind] || product.product_kind) + (product.product_kind === "main" ? " · " + (product.category === "sweet" ? "Manis" : "Gurih") : "") + '</p><span class="availability-tag ' + (product.is_available ? "" : "is-off") + '">' + (product.is_available ? "TERSEDIA" : "NONAKTIF") + '</span></div>' +
        '<div class="product-admin-actions"><button type="button" data-edit-product="' + app.escapeHtml(product.id) + '">Edit</button><button type="button" data-delete-product="' + app.escapeHtml(product.id) + '">Hapus</button></div></article>';
    }).join("");
  }

  function renderReviews() {
    const target = document.getElementById("reviews-list");
    const sorted = reviews.slice().sort(function (a, b) {
      return new Date(b.created_at) - new Date(a.created_at);
    });
    document.getElementById("reviews-count").textContent = sorted.length + " ulasan";
    if (!sorted.length) {
      target.innerHTML = '<p class="empty-admin">Belum ada ulasan dari pesanan selesai.</p>';
      return;
    }
    target.innerHTML = sorted.map(function (review) {
      const stateLabel = review.is_visible ? "TAMPIL" : "DISEMBUNYIKAN";
      const buttonLabel = review.is_visible ? "Sembunyikan" : "Tampilkan";
      return '<article class="review-admin-card"><div class="review-admin-meta"><span>' + app.escapeHtml(review.products ? review.products.name : "Menu") + '</span><b class="review-stars" aria-label="Rating ' + review.rating + ' dari 5">' + "★".repeat(review.rating) + '</b><span>' + app.escapeHtml(review.orders ? review.orders.order_code : "") + '</span></div>' +
        '<p class="review-admin-comment">' + (review.comment ? app.escapeHtml(review.comment) : '<span>Tanpa catatan tambahan.</span>') + '</p>' +
        '<div class="review-admin-footer"><span>' + app.escapeHtml(formatDate(review.created_at)) + ' · ' + stateLabel + '</span><button type="button" class="button button-outline" data-review-visibility="' + app.escapeHtml(review.id) + '" data-visible="' + String(review.is_visible) + '">' + buttonLabel + '</button></div></article>';
    }).join("");
  }

  async function loadDashboard() {
    showMessage(dashboardFeedback, "Memuat data dapur...", false);
    const results = await Promise.all([
      app.client.from("products").select("id,name,description,price,category,product_kind,image_url,is_available,is_featured").order("name"),
      app.client.from("orders").select("id,order_code,customer_name,phone,delivery_type,address,total,status,payment_method,payment_status,created_at,order_items(id,product_name,quantity,unit_price,note,options)").order("created_at", { ascending: false }).limit(100),
      app.client.from("product_reviews").select("id,rating,comment,is_visible,created_at,products(name),orders(order_code)").order("created_at", { ascending: false }).limit(100)
    ]);
    const productResult = results[0];
    const orderResult = results[1];
    const reviewResult = results[2];
    if (productResult.error || orderResult.error || reviewResult.error) {
      const error = productResult.error || orderResult.error || reviewResult.error;
      showMessage(dashboardFeedback, "Data belum bisa dimuat: " + error.message, true);
      return;
    }
    products = productResult.data || [];
    orders = orderResult.data || [];
    reviews = reviewResult.data || [];
    renderMetrics();
    renderOrders();
    renderProducts();
    renderReviews();
    showMessage(dashboardFeedback, "Data dapur berhasil diperbarui.", false);
  }

  function clearProductForm() {
    const form = document.getElementById("product-form");
    form.reset();
    document.getElementById("product-id").value = "";
    document.getElementById("product-available").checked = true;
    document.getElementById("product-kind").value = "main";
    updateFlavorVisibility();
    document.getElementById("product-form-title").textContent = "Tambah menu";
    document.getElementById("save-product-button").textContent = "Simpan menu";
    document.getElementById("cancel-edit-button").hidden = true;
    showMessage(productFeedback, "", false);
  }

  function editProduct(id) {
    const product = products.find(function (item) { return item.id === id; });
    if (!product) return;
    document.getElementById("product-id").value = product.id;
    document.getElementById("product-name").value = product.name;
    document.getElementById("product-description").value = product.description;
    document.getElementById("product-price").value = product.price;
    document.getElementById("product-kind").value = product.product_kind || "main";
    document.getElementById("product-category").value = product.category === "sweet" ? "sweet" : "savory";
    updateFlavorVisibility();
    document.getElementById("product-image").value = product.image_url;
    document.getElementById("product-featured").checked = Boolean(product.is_featured);
    document.getElementById("product-available").checked = Boolean(product.is_available);
    document.getElementById("product-form-title").textContent = "Edit menu";
    document.getElementById("save-product-button").textContent = "Simpan perubahan";
    document.getElementById("cancel-edit-button").hidden = false;
    document.getElementById("product-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function saveProduct(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const imageUrl = document.getElementById("product-image").value.trim();
    if (!/^(assets\/[A-Za-z0-9_./-]+|https:\/\/[^\s]+)$/i.test(imageUrl)) {
      showMessage(productFeedback, "Gambar harus berupa path assets/ atau URL HTTPS.", true);
      return;
    }
    const id = document.getElementById("product-id").value;
    const productKind = document.getElementById("product-kind").value;
    const product = {
      name: document.getElementById("product-name").value.trim(),
      description: document.getElementById("product-description").value.trim(),
      price: Number(document.getElementById("product-price").value),
      category: productKind === "main" ? document.getElementById("product-category").value
        : productKind === "side" || productKind === "addon" ? "addition" : productKind,
      product_kind: productKind,
      image_url: imageUrl,
      is_featured: document.getElementById("product-featured").checked,
      is_available: document.getElementById("product-available").checked
    };
    const button = document.getElementById("save-product-button");
    button.disabled = true;
    const result = id
      ? await app.client.from("products").update(product).eq("id", id)
      : await app.client.from("products").insert(product);
    button.disabled = false;
    if (result.error) {
      showMessage(productFeedback, "Produk belum tersimpan: " + result.error.message, true);
      return;
    }
    clearProductForm();
    showMessage(productFeedback, "Menu berhasil disimpan.", false);
    await loadDashboard();
  }

  async function deleteProduct(id) {
    const product = products.find(function (item) { return item.id === id; });
    if (!product || !window.confirm('Hapus menu "' + product.name + '"?')) return;
    const { error } = await app.client.from("products").delete().eq("id", id);
    if (error) {
      showMessage(dashboardFeedback, "Menu belum terhapus: " + error.message, true);
      return;
    }
    await loadDashboard();
  }

  async function changeStatus(select) {
    const { error } = await app.client.from("orders")
      .update({ status: select.value })
      .eq("id", select.dataset.orderStatus);
    if (error) {
      showMessage(dashboardFeedback, "Status belum berubah: " + error.message, true);
      await loadDashboard();
      return;
    }
    showMessage(dashboardFeedback, "Status pesanan berhasil diperbarui.", false);
    await loadDashboard();
  }

  async function changePaymentStatus(select) {
    const { error } = await app.client.from("orders")
      .update({ payment_status: select.value })
      .eq("id", select.dataset.orderPayment);
    if (error) {
      showMessage(dashboardFeedback, "Status pembayaran belum berubah: " + error.message, true);
      await loadDashboard();
      return;
    }
    showMessage(dashboardFeedback, "Status pembayaran berhasil diperbarui.", false);
    await loadDashboard();
  }

  async function changeReviewVisibility(button) {
    const review = reviews.find(function (item) { return item.id === button.dataset.reviewVisibility; });
    if (!review) return;
    button.disabled = true;
    const { error } = await app.client.from("product_reviews")
      .update({ is_visible: !review.is_visible })
      .eq("id", review.id);
    if (error) {
      showMessage(dashboardFeedback, "Visibilitas ulasan belum berubah: " + error.message, true);
      button.disabled = false;
      return;
    }
    showMessage(dashboardFeedback, review.is_visible ? "Ulasan disembunyikan." : "Ulasan ditampilkan.", false);
    await loadDashboard();
  }

  function updateFlavorVisibility() {
    const isMain = document.getElementById("product-kind").value === "main";
    document.getElementById("product-flavor-field").hidden = !isMain;
  }

  async function verifyAdmin() {
    const { data, error } = await app.client.rpc("is_admin");
    if (error) {
      showMessage(loginFeedback, "Akun belum bisa diverifikasi sebagai admin: " + error.message, true);
      return false;
    }
    if (!data) {
      showMessage(loginFeedback, "Akun ini belum terdaftar sebagai admin.", true);
      return false;
    }
    return true;
  }

  async function enterDashboard(user) {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) {
      await app.client.auth.signOut();
      return;
    }
    document.getElementById("admin-email").textContent = user.email || "Admin";
    setView(true);
    await loadDashboard();
    if (!refreshTimer) refreshTimer = window.setInterval(loadDashboard, 30000);
  }

  if (!app.isConfigured || !app.client) {
    document.querySelector('#login-form button[type="submit"]').disabled = true;
    document.getElementById("setup-hint").textContent = "Akun admin dan database akan tersedia setelah URL serta publishable key Supabase di js/config.js diatur.";
  } else {
    document.getElementById("login-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const button = event.currentTarget.querySelector('button[type="submit"]');
      button.disabled = true;
      showMessage(loginFeedback, "Memeriksa akun...", false);
      const { data, error } = await app.client.auth.signInWithPassword({
        email: String(form.get("email")).trim(),
        password: String(form.get("password"))
      });
      button.disabled = false;
      if (error) {
        showMessage(loginFeedback, "Gagal masuk: " + error.message, true);
        return;
      }
      await enterDashboard(data.user);
    });

    app.client.auth.getSession().then(function (result) {
      if (result.error) {
        showMessage(loginFeedback, "Sesi admin tidak bisa dibaca: " + result.error.message, true);
        return;
      }
      if (result.data.session) enterDashboard(result.data.session.user);
    });
  }

  document.getElementById("logout-button").addEventListener("click", async function () {
    if (!app.client) return;
    const { error } = await app.client.auth.signOut();
    if (error) {
      showMessage(dashboardFeedback, "Gagal keluar: " + error.message, true);
      return;
    }
    if (refreshTimer) {
      window.clearInterval(refreshTimer);
      refreshTimer = null;
    }
    setView(false);
    showMessage(loginFeedback, "Kamu sudah keluar dari dashboard.", false);
  });
  document.getElementById("refresh-button").addEventListener("click", loadDashboard);
  document.getElementById("product-form").addEventListener("submit", saveProduct);
  document.getElementById("product-kind").addEventListener("change", updateFlavorVisibility);
  document.getElementById("cancel-edit-button").addEventListener("click", clearProductForm);
  document.getElementById("product-admin-list").addEventListener("click", function (event) {
    const edit = event.target.closest("[data-edit-product]");
    const remove = event.target.closest("[data-delete-product]");
    if (edit) editProduct(edit.dataset.editProduct);
    if (remove) deleteProduct(remove.dataset.deleteProduct);
  });
  document.getElementById("orders-list").addEventListener("change", function (event) {
    if (event.target.matches("[data-order-status]")) changeStatus(event.target);
    if (event.target.matches("[data-order-payment]")) changePaymentStatus(event.target);
  });
  document.getElementById("reviews-list").addEventListener("click", function (event) {
    const button = event.target.closest("[data-review-visibility]");
    if (button) changeReviewVisibility(button);
  });
  document.querySelector(".admin-tabs").addEventListener("click", function (event) {
    const button = event.target.closest("[data-tab]");
    if (!button) return;
    document.querySelectorAll(".admin-tab").forEach(function (tab) {
      const selected = tab === button;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });
    document.getElementById("orders-view").hidden = button.dataset.tab !== "orders";
    document.getElementById("products-view").hidden = button.dataset.tab !== "products";
    document.getElementById("reviews-view").hidden = button.dataset.tab !== "reviews";
  });
}());
