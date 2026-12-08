(function () {
  "use strict";

  const app = window.JRC;
  const feedback = document.getElementById("checkout-feedback");
  const form = document.getElementById("checkout-form");
  const submitButton = document.getElementById("submit-order");
  const itemsContainer = document.getElementById("checkout-items");
  const addressField = document.getElementById("address-field");
  let cart = [];
  let products = [];
  let hasUnavailableItems = false;

  function showMessage(message, isError) {
    feedback.textContent = message;
    feedback.classList.toggle("is-error", Boolean(isError));
  }

  function readCart() {
    try {
      const saved = JSON.parse(sessionStorage.getItem("jrc-cart-v1") || "[]");
      if (!Array.isArray(saved)) return [];
      return saved.filter(function (line) {
        return line && typeof line.productId === "string" &&
          Number.isInteger(Number(line.quantity)) && Number(line.quantity) >= 1 && Number(line.quantity) <= 50;
      });
    } catch (error) {
      return [];
    }
  }

  function totalPrice() {
    return cart.reduce(function (sum, line) {
      const product = products.find(function (item) { return item.id === line.productId; });
      return sum + (product ? lineUnitPrice(line, product) * Number(line.quantity) : 0);
    }, 0);
  }

  function optionProducts(line) {
    const options = line.options || {};
    const ids = [options.side_product_id].concat(options.addon_product_ids || []).filter(Boolean);
    return ids.map(function (id) {
      return products.find(function (item) { return item.id === id; });
    });
  }

  function lineUnitPrice(line, product) {
    const extras = optionProducts(line).reduce(function (sum, item) {
      return sum + (item ? Number(item.price) : 0);
    }, 0);
    return Number(product.price) + extras;
  }

  function optionSummary(line) {
    const options = line.options || {};
    const labels = [];
    const spiceLabels = { mild: "Pedas ringan", medium: "Pedas sedang", hot: "Pedas" };
    const textureLabels = { soft: "Lebih lembut", standard: "Tekstur standar", crispy: "Lebih renyah" };
    const sweetnessLabels = { regular: "Manis normal", less_sweet: "Kurangi manis" };
    if (spiceLabels[options.spice_level]) labels.push(spiceLabels[options.spice_level]);
    if (textureLabels[options.texture]) labels.push(textureLabels[options.texture]);
    if (sweetnessLabels[options.sweetness]) labels.push(sweetnessLabels[options.sweetness]);
    optionProducts(line).forEach(function (item) {
      if (item) labels.push(item.name);
      else labels.push("Tambahan tidak tersedia");
    });
    if (options.note) labels.push("Catatan: " + options.note);
    return labels.map(app.escapeHtml).join(" · ");
  }

  function renderSummary() {
    const lines = cart.map(function (line) {
      const product = products.find(function (item) { return item.id === line.productId; }) ||
        app.products.find(function (item) { return item.id === line.productId; });
      if (!product) return '<article class="summary-item"><div class="unavailable-item">?</div><div><b>Menu tidak tersedia</b><small>Periksa kembali katalog</small><button type="button" class="summary-remove" data-cart-remove data-line-index="' + cart.indexOf(line) + '">Hapus</button></div><strong>—</strong></article>';
      const options = optionSummary(line);
      const linePrice = lineUnitPrice(line, product) * line.quantity;
      return '<article class="summary-item"><img src="' + app.imageUrl(product.image_url) + '" alt="" loading="lazy"><div><b>' + app.escapeHtml(product.name) + '</b><small>' + line.quantity + ' × ' + app.formatPrice(lineUnitPrice(line, product)) + '</small>' +
        (options ? '<small class="summary-options">' + options + '</small>' : "") +
        '<div class="summary-item-actions"><div class="quantity-control"><button type="button" data-cart-change="-1" data-line-index="' + cart.indexOf(line) + '" aria-label="Kurangi jumlah ' + app.escapeHtml(product.name) + '">−</button><b>' + line.quantity + '</b><button type="button" data-cart-change="1" data-line-index="' + cart.indexOf(line) + '" aria-label="Tambah jumlah ' + app.escapeHtml(product.name) + '">+</button></div><button type="button" class="summary-remove" data-cart-remove data-line-index="' + cart.indexOf(line) + '">Hapus</button></div></div><strong>' + app.formatPrice(linePrice) + '</strong></article>';
    }).join("");
    itemsContainer.innerHTML = lines || '<p class="empty-admin">Keranjang kosong. <a href="menu.html">Pilih menu dulu.</a></p>';
    const total = totalPrice();
    document.getElementById("summary-subtotal").textContent = app.formatPrice(total);
    document.getElementById("summary-total").textContent = app.formatPrice(total);
    submitButton.disabled = !app.isConfigured || !cart.length || !products.length || hasUnavailableItems;
    if (!app.isConfigured) showMessage("Database belum dikonfigurasi. Pesanan online belum bisa dibuat.", true);
    else if (!cart.length) showMessage("Keranjang kosong. Kembali ke menu untuk memilih canai.", true);
    else if (hasUnavailableItems) showMessage("Ada menu di keranjang yang sudah tidak tersedia. Kembali ke katalog untuk memilih ulang.", true);
    else if (!products.length) showMessage("Produk belum berhasil dimuat. Coba muat ulang halaman.", true);
  }

  async function loadProducts() {
    cart = readCart();
    if (!cart.length) {
      products = app.products.slice();
      hasUnavailableItems = false;
      renderSummary();
      return;
    }
    if (app.isConfigured && app.client) {
      const ids = cart.reduce(function (all, line) {
        const options = line.options || {};
        return all.concat([line.productId, options.side_product_id], options.addon_product_ids || []);
      }, []).filter(Boolean);
      const { data, error } = await app.client.from("products")
        .select("id,name,price,category,product_kind,image_url,is_available")
        .in("id", ids)
        .eq("is_available", true);
      if (error) {
        products = [];
        showMessage("Menu belum bisa dimuat: " + error.message, true);
      } else {
        products = data || [];
        hasUnavailableItems = cart.some(function (line) {
          return optionProducts(line).some(function (option) { return !option; }) ||
            !products.some(function (product) { return product.id === line.productId; });
        });
      }
    } else {
      products = app.products.slice();
    }
    renderSummary();
  }

  function updateDeliveryFields() {
    const deliveryType = form.elements.deliveryType.value;
    addressField.hidden = deliveryType !== "delivery";
    addressField.querySelector("textarea").required = deliveryType === "delivery";
  }

  async function createOrder(event) {
    event.preventDefault();
    if (!app.isConfigured || !app.client || !cart.length) {
      showMessage("Database belum siap. Pesanan belum dikirim.", true);
      return;
    }

    const data = new FormData(form);
    const phone = String(data.get("phone")).trim();
    if (!/^[0-9+() .-]{8,24}$/.test(phone)) {
      showMessage("Periksa kembali nomor WhatsApp.", true);
      return;
    }
    const buttonLabel = submitButton.innerHTML;
    submitButton.disabled = true;
    submitButton.textContent = "Menyimpan pesanan...";
    showMessage("", false);
    const { data: result, error } = await app.client.rpc("create_order", {
      p_customer_name: String(data.get("name")).trim(),
      p_customer_phone: phone,
      p_delivery_type: String(data.get("deliveryType")),
      p_address: String(data.get("address") || "").trim(),
      p_note: String(data.get("note") || "").trim(),
      p_payment_method: "manual",
      p_items: cart.map(function (line) {
        return { product_id: line.productId, quantity: line.quantity, options: line.options || {} };
      })
    });

    if (error) {
      submitButton.disabled = false;
      submitButton.innerHTML = buttonLabel;
      showMessage("Pesanan belum tersimpan: " + error.message, true);
      return;
    }

    const order = Array.isArray(result) ? result[0] : result;
    sessionStorage.setItem("jrc-current-order-v1", JSON.stringify({
      orderId: order.order_id,
      orderCode: order.order_code,
      total: order.total,
      phone: phone
    }));
    sessionStorage.removeItem("jrc-cart-v1");
    window.location.href = "payment.html";
  }

  form.addEventListener("change", updateDeliveryFields);
  form.addEventListener("submit", createOrder);
  itemsContainer.addEventListener("click", function (event) {
    const removeButton = event.target.closest("[data-cart-remove]");
    const quantityButton = event.target.closest("[data-cart-change]");
    const button = removeButton || quantityButton;
    if (!button) return;
    const index = Number(button.dataset.lineIndex);
    const line = cart[index];
    if (!line) return;
    if (removeButton) cart.splice(index, 1);
    else {
      const next = line.quantity + Number(quantityButton.dataset.cartChange);
      if (next > 50) {
        showMessage("Maksimal 50 porsi untuk satu menu.", true);
        return;
      }
      if (next < 1) cart.splice(index, 1);
      else line.quantity = next;
    }
    app.writeCart(cart);
    loadProducts();
  });
  updateDeliveryFields();
  loadProducts();
}());
