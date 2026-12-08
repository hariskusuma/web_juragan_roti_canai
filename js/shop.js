(function () {
  "use strict";

  const app = window.JRC;
  const grid = document.getElementById("product-grid");
  const cartPanel = document.getElementById("cart-panel");
  const cartOverlay = document.querySelector(".cart-overlay");
  const cartContent = document.getElementById("cart-content");
  const cart = app.readCart();
  let allProducts = app.products.slice();
  let toastTimer;
  cartPanel.inert = true;

  function safeText(value) {
    return app.escapeHtml(value);
  }

  function showMessage(element, message, isError) {
    element.textContent = message;
    element.classList.toggle("is-error", Boolean(isError));
  }

  function notify(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2400);
  }

  function productCard(product, index) {
    const category = product.product_kind === "drink" ? "MINUMAN"
      : product.product_kind === "dessert" ? "DESSERT"
        : product.product_kind === "side" ? "SIDE DISH"
          : product.product_kind === "addon" ? "TAMBAHAN"
            : product.category === "sweet" ? "MANIS" : "GURIH";
    const rating = Number(product.rating_average) > 0
      ? '<span class="product-rating"><b>★</b> ' + Number(product.rating_average).toFixed(1) + ' <small>(' + Number(product.review_count || 0) + ')</small></span>'
      : '<span class="product-rating-empty">Belum ada ulasan</span>';
    return '<article class="product-card" style="--card-index:' + index + '">' +
      '<div class="product-image-wrap"><img src="' + app.imageUrl(product.image_url) + '" alt="' + safeText(product.name) + '" loading="lazy">' +
      '<span class="product-category">' + category + '</span>' +
      (product.is_featured ? '<span class="product-featured">PILIHAN JURAGAN</span>' : "") + '</div>' +
      '<div class="product-info"><div class="product-title-line"><h3>' + safeText(product.name) + '</h3><span class="product-price">' + app.formatPrice(product.price) + '</span></div>' +
      '<div class="product-rating-line">' + rating + '</div>' +
      '<p>' + safeText(product.description) + '</p><a class="add-button" href="product.html?id=' + encodeURIComponent(product.id) + '"><span>Atur pesanan</span><b aria-hidden="true">↗</b></a></div>' +
      '</article>';
  }

  function renderProducts() {
    const visible = allProducts.filter(function (product) {
      return product.is_available && product.is_featured;
    }).slice(0, 4);
    grid.innerHTML = visible.length
      ? visible.map(productCard).join("")
      : '<p class="empty-state">Menu unggulan akan segera ditambahkan.</p>';
  }

  function updateCartCount() {
    const count = cart.reduce(function (sum, line) { return sum + line.quantity; }, 0);
    document.querySelectorAll("[data-cart-count]").forEach(function (element) {
      element.textContent = String(count);
    });
    app.writeCart(cart);
  }

  function renderCart() {
    if (!cart.length) {
      cartContent.innerHTML = '<div class="cart-empty"><span class="cart-empty-mark">J</span><h3>Keranjang masih kosong.</h3><p>Menu hangatmu tinggal dipilih.</p><button class="button button-red" type="button" data-action="close-cart">Lihat menu</button></div>';
      return;
    }

    const lines = cart.map(function (line, index) {
      const product = allProducts.find(function (item) { return item.id === line.productId; });
      if (!product) return '<div class="cart-line-unavailable"><b>Menu tidak lagi tersedia</b><button type="button" data-action="remove" data-index="' + index + '">Hapus dari keranjang</button></div>';
      const optionProducts = getOptionProducts(line);
      const options = formatCartOptions(line, optionProducts);
      const unitPrice = Number(product.price) + optionProducts.reduce(function (sum, item) { return sum + Number(item.price); }, 0);
      return '<div class="cart-line"><img src="' + app.imageUrl(product.image_url) + '" alt="" loading="lazy"><div class="cart-line-info"><h3>' + safeText(product.name) + '</h3><span>' + line.quantity + ' × ' + app.formatPrice(unitPrice) + '</span>' +
        (options ? '<small class="cart-line-options">' + options + '</small>' : "") +
        '<div class="quantity-control"><button type="button" data-action="quantity" data-index="' + index + '" data-change="-1" aria-label="Kurangi">−</button><b>' + line.quantity + '</b><button type="button" data-action="quantity" data-index="' + index + '" data-change="1" aria-label="Tambah">+</button></div></div><button class="remove-line" type="button" data-action="remove" data-index="' + index + '" aria-label="Hapus ' + safeText(product.name) + '">×</button></div>';
    }).join("");
    const total = cart.reduce(function (sum, line) {
      const product = allProducts.find(function (item) { return item.id === line.productId; });
      const extras = getOptionProducts(line).reduce(function (extraSum, item) { return extraSum + Number(item.price); }, 0);
      return sum + (product ? (Number(product.price) + extras) * line.quantity : 0);
    }, 0);

    cartContent.innerHTML = '<div class="cart-lines">' + lines + '</div>' +
      '<div class="checkout-total"><span>Total sementara</span><b>' + app.formatPrice(total) + '</b></div>' +
      '<p class="checkout-disclaimer">Harga akhir akan dihitung ulang saat pesanan dibuat.</p>' +
      '<button class="button button-red button-full" type="button" data-action="checkout">Lanjut ke checkout <span aria-hidden="true">↗</span></button>';
  }

  function getOptionProducts(line) {
    const options = line.options || {};
    const ids = [options.side_product_id].concat(options.addon_product_ids || []).filter(Boolean);
    return ids.map(function (id) {
      return allProducts.find(function (item) { return item.id === id; });
    }).filter(Boolean);
  }

  function formatCartOptions(line, selectedProducts) {
    const options = line.options || {};
    const details = [];
    const spiceLabels = { mild: "Pedas ringan", medium: "Pedas sedang", hot: "Pedas" };
    const textureLabels = { soft: "Lebih lembut", standard: "Tekstur standar", crispy: "Lebih renyah" };
    const sweetnessLabels = { regular: "Manis normal", less_sweet: "Kurangi manis" };
    if (spiceLabels[options.spice_level]) details.push(spiceLabels[options.spice_level]);
    if (textureLabels[options.texture]) details.push(textureLabels[options.texture]);
    if (sweetnessLabels[options.sweetness]) details.push(sweetnessLabels[options.sweetness]);
    selectedProducts.forEach(function (item) { details.push(item.name); });
    if (options.note) details.push("Catatan: " + options.note);
    return details.map(safeText).join(" · ");
  }

  function openCart() {
    renderCart();
    cartPanel.classList.add("is-open");
    cartPanel.inert = false;
    cartPanel.setAttribute("aria-hidden", "false");
    cartOverlay.hidden = false;
    document.body.classList.add("cart-is-open");
    document.querySelector('[data-action="open-cart"]').setAttribute("aria-expanded", "true");
  }

  function closeCart() {
    cartPanel.classList.remove("is-open");
    cartPanel.inert = true;
    cartPanel.setAttribute("aria-hidden", "true");
    cartOverlay.hidden = true;
    document.body.classList.remove("cart-is-open");
    document.querySelector('[data-action="open-cart"]').setAttribute("aria-expanded", "false");
  }

  function trackOrder(event) {
    event.preventDefault();
    const feedback = document.getElementById("track-feedback");
    if (!app.isConfigured || !app.client) {
      showMessage(feedback, "Pelacakan online tersedia setelah Supabase dikonfigurasi.", true);
      return;
    }
    const data = new FormData(event.currentTarget);
    sessionStorage.setItem("jrc-track-request-v1", JSON.stringify({
      orderCode: String(data.get("orderCode")).trim(),
      phone: String(data.get("phone")).trim()
    }));
    window.location.href = "order.html";
  }

  document.addEventListener("click", function (event) {
    const action = event.target.closest("[data-action]");
    if (!action) return;
    if (action.dataset.action === "open-cart") openCart();
    if (action.dataset.action === "close-cart") closeCart();
    if (action.dataset.action === "checkout" && cart.length) {
      app.writeCart(cart);
      window.location.href = "checkout.html";
    }
    if (action.dataset.action === "quantity") {
      const line = cart[Number(action.dataset.index)];
      if (line) {
        if (Number(action.dataset.change) > 0 && line.quantity >= 50) {
          notify("Maksimal 50 porsi untuk satu menu.");
          return;
        }
        line.quantity += Number(action.dataset.change);
        if (line.quantity < 1) cart.splice(Number(action.dataset.index), 1);
        updateCartCount();
        renderCart();
      }
    }
    if (action.dataset.action === "remove") {
      cart.splice(Number(action.dataset.index), 1);
      updateCartCount();
      renderCart();
    }
  });

  document.getElementById("track-form").addEventListener("submit", trackOrder);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeCart();
  });

  async function loadProducts() {
    if (app.isConfigured && app.client) {
      const { data, error } = await app.client.from("products")
        .select("id,name,description,price,category,product_kind,image_url,is_available,is_featured")
        .eq("is_available", true)
        .order("is_featured", { ascending: false })
        .order("name");
      if (!error && data) allProducts = data;
      else notify("Menu contoh ditampilkan. Periksa koneksi Supabase.");
      const { data: ratings, error: ratingError } = await app.client.rpc("get_product_ratings");
      if (!ratingError && ratings) {
        allProducts = allProducts.map(function (product) {
          const rating = ratings.find(function (item) { return item.product_id === product.id; });
          return Object.assign({}, product, {
            rating_average: rating ? Number(rating.average_rating) : 0,
            review_count: rating ? Number(rating.review_count) : 0
          });
        });
      } else {
        notify("Rating belum bisa dimuat. Periksa skema Supabase.");
      }
    } else {
      document.querySelector(".menu-note").innerHTML = '<span class="status-pip"></span> Pilihan menu · pratinjau';
    }
    renderProducts();
  }

  updateCartCount();
  loadProducts();
}());
