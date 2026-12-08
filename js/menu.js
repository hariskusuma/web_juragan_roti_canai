(function () {
  "use strict";

  const app = window.JRC;
  const grid = document.getElementById("menu-grid");
  const search = document.getElementById("menu-search");
  const sort = document.getElementById("menu-sort");
  const requestedCategory = new URLSearchParams(window.location.search).get("category");
  let products = app.products.slice();
  let category = ["savory", "sweet", "addition", "drink", "dessert"].includes(requestedCategory) ? requestedCategory : "all";
  let previewMode = !app.isConfigured;
  let page = 1;

  function renderCard(product, index) {
    const categoryLabel = product.product_kind === "side" ? "SIDE DISH"
      : product.product_kind === "addon" ? "TAMBAHAN"
        : product.product_kind === "drink" ? "MINUMAN"
          : product.product_kind === "dessert" ? "DESSERT"
            : product.category === "sweet" ? "MANIS" : "GURIH";
    const rating = Number(product.rating_average) > 0
      ? '<span class="product-rating"><b>★</b> ' + Number(product.rating_average).toFixed(1) + ' <small>(' + Number(product.review_count || 0) + ')</small></span>'
      : '<span class="product-rating-empty">Belum ada ulasan</span>';
    return '<article class="product-card" style="--card-index:' + index + '">' +
      '<div class="product-image-wrap"><img src="' + app.imageUrl(product.image_url) + '" alt="' + app.escapeHtml(product.name) + '" loading="lazy">' +
      '<span class="product-category">' + categoryLabel + '</span>' +
      (product.is_featured ? '<span class="product-featured">PILIHAN JURAGAN</span>' : "") + '</div>' +
      '<div class="product-info"><div class="product-title-line"><h3>' + app.escapeHtml(product.name) + '</h3><span class="product-price">' + app.formatPrice(product.price) + '</span></div>' +
      '<div class="product-rating-line">' + rating + '</div>' +
      '<p>' + app.escapeHtml(product.description) + '</p><a class="add-button" href="product.html?id=' + encodeURIComponent(product.id) + '"><span>Atur pesanan</span><b aria-hidden="true">↗</b></a></div>' +
      '</article>';
  }

  function getVisibleProducts() {
    const query = search.value.trim().toLocaleLowerCase("id-ID");
    const list = products.filter(function (product) {
      const matchesCategory = category === "all" ||
        (category === "savory" && product.product_kind === "main" && product.category === "savory") ||
        (category === "sweet" && product.product_kind === "main" && product.category === "sweet") ||
        (category === "addition" && (product.product_kind === "side" || product.product_kind === "addon")) ||
        product.product_kind === category;
      const content = (product.name + " " + product.description).toLocaleLowerCase("id-ID");
      return product.is_available && matchesCategory && (!query || content.includes(query));
    });
    if (sort.value === "price-low") list.sort(function (a, b) { return a.price - b.price; });
    if (sort.value === "price-high") list.sort(function (a, b) { return b.price - a.price; });
    if (sort.value === "rating") list.sort(function (a, b) {
      return Number(b.rating_average || 0) - Number(a.rating_average || 0);
    });
    if (sort.value === "featured") list.sort(function (a, b) {
      return Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured));
    });
    return list;
  }

  function render() {
    const visible = getVisibleProducts();
    const pageSize = Number(document.getElementById("menu-page-size").value);
    const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
    page = Math.min(page, pageCount);
    const pageItems = visible.slice((page - 1) * pageSize, page * pageSize);
    grid.innerHTML = pageItems.length
      ? pageItems.map(renderCard).join("")
      : '<p class="empty-state">Belum ada menu yang cocok. Coba kategori atau kata kunci lain.</p>';
    document.getElementById("all-count").textContent = String(products.filter(function (item) { return item.is_available; }).length);
    document.getElementById("menu-result-count").textContent = visible.length + " menu ditemukan" + (previewMode ? " · pratinjau lokal" : "");
    const pagination = document.getElementById("menu-pagination");
    pagination.hidden = pageCount <= 1;
    document.getElementById("menu-page-label").textContent = "Halaman " + page + " dari " + pageCount;
    pagination.querySelector('[data-page="previous"]').disabled = page <= 1;
    pagination.querySelector('[data-page="next"]').disabled = page >= pageCount;
  }

  function updateCartCount() {
    const cart = app.readCart();
    const quantity = cart.reduce(function (sum, line) { return sum + line.quantity; }, 0);
    const total = cart.reduce(function (sum, line) {
      const product = products.find(function (item) { return item.id === line.productId; });
      const options = line.options || {};
      const addonIds = [options.side_product_id].concat(options.addon_product_ids || []).filter(Boolean);
      const addonTotal = addonIds.reduce(function (subtotal, id) {
        const addition = products.find(function (item) { return item.id === id; });
        return subtotal + (addition ? Number(addition.price) : 0);
      }, 0);
      return sum + (product ? (Number(product.price) + addonTotal) * line.quantity : 0);
    }, 0);
    document.querySelectorAll("[data-cart-count]").forEach(function (element) {
      element.textContent = String(quantity);
    });
    const mobileCart = document.getElementById("mobile-cart-bar");
    mobileCart.hidden = quantity === 0;
    document.getElementById("mobile-cart-count").textContent = quantity + " menu";
    document.getElementById("mobile-cart-total").textContent = app.formatPrice(total);
  }

  async function loadProducts() {
    if (app.isConfigured && app.client) {
      const results = await Promise.all([
        app.client.from("products").select("id,name,description,price,category,product_kind,image_url,is_available,is_featured").eq("is_available", true),
        app.client.rpc("get_product_ratings")
      ]);
      if (results[0].error) {
        grid.innerHTML = '<p class="empty-state">Menu belum bisa dimuat. Coba muat ulang halaman.</p>';
        document.getElementById("menu-result-count").textContent = "Koneksi menu bermasalah";
        return;
      }
      products = results[0].data || [];
      if (!results[1].error && results[1].data) {
        products = products.map(function (product) {
          const rating = results[1].data.find(function (item) { return item.product_id === product.id; });
          return Object.assign({}, product, {
            rating_average: rating ? Number(rating.average_rating) : 0,
            review_count: rating ? Number(rating.review_count) : 0
          });
        });
      } else {
        document.querySelector(".menu-results-head > span").textContent = "Rating belum bisa dimuat";
      }
    } else previewMode = true;
    render();
  }

  document.querySelector(".category-pills").addEventListener("click", function (event) {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    category = button.dataset.category;
    page = 1;
    document.querySelectorAll("[data-category]").forEach(function (item) {
      const selected = item === button;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    render();
  });
  document.querySelectorAll("[data-category]").forEach(function (button) {
    const selected = button.dataset.category === category;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  search.addEventListener("input", function () { page = 1; render(); });
  sort.addEventListener("change", function () { page = 1; render(); });
  document.getElementById("menu-page-size").addEventListener("change", function () {
    page = 1;
    render();
  });
  document.getElementById("menu-pagination").addEventListener("click", function (event) {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    page += button.dataset.page === "next" ? 1 : -1;
    render();
    grid.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  updateCartCount();
  loadProducts();
}());
