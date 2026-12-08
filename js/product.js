(function () {
  "use strict";

  const app = window.JRC;
  const detail = document.getElementById("product-detail");
  const productId = new URLSearchParams(window.location.search).get("id");
  let product = null;
  let additions = [];
  let additionsUnavailable = false;
  let quantity = 1;
  let toastTimer;

  function categoryLabel(item) {
    if (item.product_kind === "side") return "SIDE DISH";
    if (item.product_kind === "addon") return "TAMBAHAN";
    if (item.product_kind === "drink") return "MINUMAN";
    if (item.product_kind === "dessert") return "DESSERT";
    return item.category === "sweet" ? "CANAI MANIS" : "CANAI GURIH";
  }

  function renderChoices() {
    const sideDishes = additions.filter(function (item) { return item.product_kind === "side"; });
    const extras = additions.filter(function (item) { return item.product_kind === "addon"; });
    if (product.product_kind !== "main") return "";

    const spice = product.category === "savory"
      ? '<label class="modifier-field">Level pedas<select name="spice_level"><option value="mild">Ringan</option><option value="medium" selected>Sedang</option><option value="hot">Pedas</option></select></label>'
      : '<input type="hidden" name="spice_level" value="not_applicable">';
    const sweetness = product.category === "sweet"
      ? '<label class="modifier-field">Tingkat manis<select name="sweetness"><option value="regular" selected>Normal</option><option value="less_sweet">Kurangi manis</option></select></label>'
      : '<input type="hidden" name="sweetness" value="not_applicable">';
    const sideOptions = sideDishes.map(function (item) {
      return '<label class="choice-option"><input type="radio" name="side_product_id" value="' + app.escapeHtml(item.id) + '">' +
        '<span><b>' + app.escapeHtml(item.name) + '</b><small>' + app.formatPrice(item.price) + '</small></span></label>';
    }).join("");
    const addonOptions = extras.map(function (item) {
      return '<label class="choice-option"><input type="checkbox" name="addon_product_ids" value="' + app.escapeHtml(item.id) + '">' +
        '<span><b>' + app.escapeHtml(item.name) + '</b><small>' + app.formatPrice(item.price) + '</small></span></label>';
    }).join("");
    return '<section class="modifier-section"><h2>Atur canaimu</h2><p class="modifier-intro">Pilihan ini opsional kecuali jika kamu memang ingin tambahan.</p>' +
      '<div class="modifier-grid">' + spice + sweetness +
      '<label class="modifier-field">Tekstur canai<select name="texture"><option value="standard" selected>Standar</option><option value="soft">Lebih lembut</option><option value="crispy">Lebih renyah</option></select></label></div>' +
      '<fieldset class="modifier-choice-group"><legend>Side dish <small>pilih maksimal satu</small></legend><div class="choice-option-list">' +
      '<label class="choice-option"><input type="radio" name="side_product_id" value="" checked><span><b>Tanpa side dish</b><small>Rp 0</small></span></label>' + sideOptions +
      '</div></fieldset>' +
      '<fieldset class="modifier-choice-group"><legend>Extra tambahan <small>maksimal tiga</small></legend><div class="choice-option-list">' + addonOptions + '</div></fieldset>' +
      '</section>';
  }

  function render() {
    document.title = product.name + " — Juragan Roti Canai";
    document.getElementById("product-crumb").textContent = product.name;
    const rating = Number(product.rating_average) > 0
      ? '<span class="product-rating"><b>★</b> ' + Number(product.rating_average).toFixed(1) + ' <small>(' + Number(product.review_count || 0) + ' ulasan)</small></span>'
      : '<span class="product-rating-empty">Belum ada ulasan</span>';
    const options = renderChoices();
    detail.innerHTML = '<div class="product-detail-photo"><img src="' + app.imageUrl(product.image_url) + '" alt="' + app.escapeHtml(product.name) + '"></div>' +
      '<div class="product-detail-copy"><p class="eyebrow">' + categoryLabel(product) + '</p><h1>' + app.escapeHtml(product.name) + '</h1>' +
      '<p class="product-detail-rating">' + rating + '</p><p class="product-detail-description">' + app.escapeHtml(product.description) + '</p>' +
      '<p class="product-detail-price"><span>Harga satuan</span><b>' + app.formatPrice(product.price) + '</b></p>' +
      '<form id="product-order-form">' + options +
      '<label class="modifier-field product-note-field">Catatan khusus <span>(opsional)</span><textarea name="note" maxlength="240" rows="2" placeholder="Contoh: sambal dipisah"></textarea></label>' +
      '<div class="detail-order-bar"><div class="quantity-picker"><button type="button" data-quantity="-1" aria-label="Kurangi jumlah">−</button><output id="product-quantity" aria-live="polite">1</output><button type="button" data-quantity="1" aria-label="Tambah jumlah">+</button></div>' +
      '<span class="detail-total"><small>Subtotal menu</small><b id="product-total">' + app.formatPrice(product.price) + '</b></span>' +
      '<button class="button button-red detail-add-button" type="submit">Tambah ke keranjang <span aria-hidden="true">↗</span></button></div>' +
      '<p class="detail-total-note">Harga tambahan akan dihitung ulang oleh database saat checkout.</p></form></div>';
    bindForm();
    updatePrice();
    if (additionsUnavailable) {
      detail.insertAdjacentHTML("beforeend", '<p class="form-feedback is-error">Pilihan tambahan belum bisa dimuat; modifikasi dasar tetap tersedia.</p>');
    }
  }

  function getSelections() {
    const form = document.getElementById("product-order-form");
    if (product.product_kind !== "main") {
      return { note: String(new FormData(form).get("note") || "").trim() };
    }
    const selectedAddons = Array.from(form.querySelectorAll('input[name="addon_product_ids"]:checked')).map(function (input) {
      return input.value;
    });
    return {
      spice_level: form.elements.spice_level ? form.elements.spice_level.value : "not_applicable",
      texture: form.elements.texture ? form.elements.texture.value : "standard",
      sweetness: form.elements.sweetness ? form.elements.sweetness.value : "not_applicable",
      side_product_id: form.elements.side_product_id ? form.elements.side_product_id.value : "",
      addon_product_ids: selectedAddons,
      note: String(new FormData(form).get("note") || "").trim()
    };
  }

  function updatePrice() {
    const selections = getSelections();
    const chosenIds = [selections.side_product_id].concat(selections.addon_product_ids).filter(Boolean);
    const extras = chosenIds.reduce(function (sum, id) {
      const item = additions.find(function (entry) { return entry.id === id; });
      return sum + (item ? Number(item.price) : 0);
    }, 0);
    document.getElementById("product-total").textContent = app.formatPrice((Number(product.price) + extras) * quantity);
    document.getElementById("product-quantity").textContent = String(quantity);
  }

  function bindForm() {
    const form = document.getElementById("product-order-form");
    form.addEventListener("change", function (event) {
      if (event.target.name === "addon_product_ids") {
        const selected = form.querySelectorAll('input[name="addon_product_ids"]:checked');
        if (selected.length > 3) {
          event.target.checked = false;
          notify("Pilih maksimal tiga tambahan.");
        }
      }
      updatePrice();
    });
    form.addEventListener("input", updatePrice);
    form.addEventListener("click", function (event) {
      const button = event.target.closest("[data-quantity]");
      if (!button) return;
      quantity = Math.min(50, Math.max(1, quantity + Number(button.dataset.quantity)));
      updatePrice();
    });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const cart = app.readCart();
      const options = getSelections();
      const existing = cart.find(function (line) {
        return line.productId === product.id && JSON.stringify(line.options || {}) === JSON.stringify(options);
      });
      if (existing) {
        if (existing.quantity + quantity > 50) {
          notify("Maksimal 50 porsi untuk pilihan menu yang sama.");
          return;
        }
        existing.quantity += quantity;
      } else {
        cart.push({
          lineId: "line-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
          productId: product.id,
          quantity: quantity,
          options: options
        });
      }
      app.writeCart(cart);
      updateCartCount();
      notify(product.name + " ditambahkan ke keranjang.");
    });
  }

  function updateCartCount() {
    const count = app.readCart().reduce(function (sum, line) { return sum + line.quantity; }, 0);
    document.querySelectorAll("[data-cart-count]").forEach(function (element) {
      element.textContent = String(count);
    });
  }

  function notify(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove("is-visible"); }, 2200);
  }

  async function loadProduct() {
    if (!productId) {
      detail.innerHTML = '<p class="empty-state">Pilih menu dari katalog untuk melihat detailnya.</p>';
      return;
    }
    if (app.isConfigured && app.client) {
      const results = await Promise.all([
        app.client.from("products").select("id,name,description,price,category,product_kind,image_url,is_available,is_featured").eq("id", productId).eq("is_available", true).maybeSingle(),
        app.client.from("products").select("id,name,price,product_kind,is_available").eq("category", "addition").eq("is_available", true),
        app.client.rpc("get_product_ratings")
      ]);
      if (results[0].error) {
        detail.innerHTML = '<p class="empty-state">Detail menu belum bisa dimuat: ' + app.escapeHtml(results[0].error.message) + '</p>';
        return;
      }
      product = results[0].data;
      if (!product) {
        detail.innerHTML = '<p class="empty-state">Menu tidak ditemukan atau sedang tidak tersedia. <a href="menu.html">Kembali ke katalog</a>.</p>';
        return;
      }
      additions = results[1].error ? [] : results[1].data || [];
      additionsUnavailable = Boolean(results[1].error);
      if (results[2].data) {
        const rating = results[2].data.find(function (entry) { return entry.product_id === productId; });
        if (rating) {
          product.rating_average = Number(rating.average_rating);
          product.review_count = Number(rating.review_count);
        }
      }
    } else {
      product = app.products.find(function (item) { return item.id === productId; });
      additions = app.products.filter(function (item) { return item.category === "addition" && item.is_available; });
    }
    if (!product) {
      detail.innerHTML = '<p class="empty-state">Menu tidak ditemukan atau sedang tidak tersedia. <a href="menu.html">Kembali ke katalog</a>.</p>';
      return;
    }
    render();
  }

  updateCartCount();
  loadProduct();
}());
