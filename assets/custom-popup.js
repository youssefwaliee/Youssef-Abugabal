/* =============================================================================
 * Custom Product Popup
 * -----------------------------------------------------------------------------
 * Drives the shoppable grid: opens the shared dialog for whichever hotspot was
 * clicked, builds the variant selector from that product's data, and submits to
 * the cart.
 *
 * Bundling rule: when the chosen variant matches both configured option values
 * (Black and Medium by default), the bundled product is added in the same
 * request. Sending one /cart/add.js call with an items array rather than two
 * sequential calls avoids a race where the second overtakes the first.
 *
 * No libraries. No theme components.
 * ========================================================================== */

(function () {
  'use strict';

  var popup = document.querySelector('[data-custom-popup]');
  if (!popup) return;

  /* --- Element references ------------------------------------------------ */

  var els = {
    dialog: popup.querySelector('.custom-popup__dialog'),
    image: popup.querySelector('[data-popup-image]'),
    title: popup.querySelector('[data-popup-title]'),
    price: popup.querySelector('[data-popup-price]'),
    description: popup.querySelector('[data-popup-description]'),
    options: popup.querySelector('[data-popup-options]'),
    addButton: popup.querySelector('[data-popup-add]'),
    addLabel: popup.querySelector('[data-popup-add-label]'),
    message: popup.querySelector('[data-popup-message]'),
    link: popup.querySelector('[data-popup-link]')
  };

  /* --- Configuration read from Liquid ------------------------------------ */

  var config = {
    bonusVariantId: parseInt(popup.dataset.bonusVariantId, 10) || null,
    bonusProductId: parseInt(popup.dataset.bonusProductId, 10) || null,
    bonusTitle: popup.dataset.bonusTitle || '',
    triggers: [
      (popup.dataset.bonusOptionOne || '').trim().toLowerCase(),
      (popup.dataset.bonusOptionTwo || '').trim().toLowerCase()
    ].filter(Boolean),
    moneyFormat: popup.dataset.moneyFormat || '${{amount}}'
  };

  /* --- Per-open state ---------------------------------------------------- */

  var state = {
    product: null,
    selected: [],      // chosen value for each option index
    variant: null,     // resolved variant object, or null
    lastFocused: null  // element to restore focus to on close
  };

  /* --------------------------------------------------------------------------
   * Helpers
   * ----------------------------------------------------------------------- */

  /**
   * Formats a price given in cents using the shop's money format.
   * Handles the two placeholder styles Shopify uses.
   */
  function formatMoney(cents) {
    var amount = (cents / 100).toFixed(2);
    var withCommas = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var noDecimals = Math.round(cents / 100).toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ',');

    return config.moneyFormat
      .replace(/\{\{\s*amount\s*\}\}/g, withCommas)
      .replace(/\{\{\s*amount_no_decimals\s*\}\}/g, noDecimals)
      .replace(/\{\{\s*amount_with_comma_separator\s*\}\}/g, withCommas)
      .replace(/\{\{\s*amount_no_decimals_with_comma_separator\s*\}\}/g, noDecimals);
  }

  /**
   * Collects the distinct values for one option index, preserving the order
   * in which they appear across the product's variants.
   */
  function valuesForOption(product, index) {
    var seen = [];
    product.variants.forEach(function (variant) {
      var value = variant.options[index];
      if (value && seen.indexOf(value) === -1) seen.push(value);
    });
    return seen;
  }

  /** Returns the variant whose options match `selection` exactly. */
  function findVariant(product, selection) {
    return product.variants.filter(function (variant) {
      return selection.every(function (value, index) {
        return variant.options[index] === value;
      });
    })[0] || null;
  }

  /**
   * True when the current selection contains every configured trigger value.
   * Matching is case-insensitive and order-independent, so it works whether
   * the shopper picks the colour or the size first.
   */
  function selectionTriggersBundle(selection) {
    if (!config.bonusVariantId || config.triggers.length === 0) return false;

    var chosen = selection.map(function (value) {
      return String(value).trim().toLowerCase();
    });

    return config.triggers.every(function (trigger) {
      return chosen.indexOf(trigger) !== -1;
    });
  }

  function setMessage(text, isError) {
    els.message.textContent = text;
    els.message.classList.toggle('is-error', Boolean(isError));
  }

  /* --------------------------------------------------------------------------
   * Rendering
   * ----------------------------------------------------------------------- */

  /** Rebuilds the option buttons for the active product. */
  function renderOptions() {
    els.options.innerHTML = '';

    state.product.options.forEach(function (optionName, index) {
      var group = document.createElement('div');
      group.className = 'custom-popup__option';

      var label = document.createElement('span');
      label.className = 'custom-popup__option-name';
      label.textContent = optionName;
      group.appendChild(label);

      var list = document.createElement('div');
      list.className = 'custom-popup__option-values';

      valuesForOption(state.product, index).forEach(function (value) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'custom-popup__option-value';
        button.textContent = value;
        button.setAttribute('aria-pressed', state.selected[index] === value);

        // Grey out values that cannot combine with the current selection.
        var probe = state.selected.slice();
        probe[index] = value;
        var candidate = findVariant(state.product, probe);
        if (!candidate || !candidate.available) {
          button.classList.add('is-unavailable');
        }

        button.addEventListener('click', function () {
          state.selected[index] = value;
          syncVariant();
        });

        list.appendChild(button);
      });

      group.appendChild(list);
      els.options.appendChild(group);
    });
  }

  /** Resolves the selection to a variant and refreshes the dependent UI. */
  function syncVariant() {
    state.variant = findVariant(state.product, state.selected);
    renderOptions();

    if (!state.variant) {
      els.price.textContent = '';
      els.addButton.disabled = true;
      els.addLabel.textContent = 'Unavailable';
      return;
    }

    els.price.textContent = formatMoney(state.variant.price);

    if (state.variant.image) {
      els.image.src = state.variant.image;
    }

    els.addButton.disabled = !state.variant.available;
    els.addLabel.textContent = state.variant.available ? 'Add to cart' : 'Sold out';
  }

  /* --------------------------------------------------------------------------
   * Open / close
   * ----------------------------------------------------------------------- */

  function open(product, trigger) {
    state.product = product;
    state.lastFocused = trigger;

    // Default to the first purchasable variant, falling back to the first.
    var initial = product.variants.filter(function (v) { return v.available; })[0]
      || product.variants[0];
    state.selected = initial ? initial.options.slice() : [];

    els.title.textContent = product.title;
    els.description.textContent = product.description;
    els.image.src = (initial && initial.image) || product.featured_image || '';
    els.image.alt = product.title;
    els.link.href = product.url;
    setMessage('');

    syncVariant();

    popup.hidden = false;
    document.body.style.overflow = 'hidden';

    // Next frame, so the CSS transition has a start state to animate from.
    requestAnimationFrame(function () {
      popup.classList.add('is-open');
      els.dialog.querySelector('.custom-popup__close').focus();
    });
  }

  function close() {
    popup.classList.remove('is-open');
    document.body.style.overflow = '';

    // Wait for the closing transition before removing it from the layout.
    window.setTimeout(function () {
      popup.hidden = true;
    }, 250);

    if (state.lastFocused) state.lastFocused.focus();
  }

  /* --------------------------------------------------------------------------
   * Cart
   * ----------------------------------------------------------------------- */

  function addToCart() {
    if (!state.variant) return;

    var items = [{ id: state.variant.id, quantity: 1 }];
    var bundled = false;

    // Skip the bundle when the shopper is already buying the bundled product,
    // otherwise it would be added to the cart twice.
    if (
      selectionTriggersBundle(state.selected) &&
      state.product.id !== config.bonusProductId
    ) {
      items.push({ id: config.bonusVariantId, quantity: 1 });
      bundled = true;
    }

    els.addButton.disabled = true;
    els.addLabel.textContent = 'Adding\u2026';
    setMessage('');

    fetch(window.Shopify.routes.root + 'cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: items })
    })
      .then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok) throw new Error(data.description || 'Could not add to cart.');
          return data;
        });
      })
      .then(function () {
        setMessage(
          bundled
            ? 'Added to cart, along with ' + config.bonusTitle + '.'
            : 'Added to cart.'
        );
        refreshCartCount();
      })
      .catch(function (error) {
        setMessage(error.message, true);
      })
      .finally(function () {
        els.addButton.disabled = false;
        els.addLabel.textContent = 'Add to cart';
      });
  }

  /**
   * Updates any cart count bubbles already on the page so the header reflects
   * the new total without a reload.
   */
  function refreshCartCount() {
    fetch(window.Shopify.routes.root + 'cart.js')
      .then(function (response) { return response.json(); })
      .then(function (cart) {
        document
          .querySelectorAll('.cart-count-bubble span[aria-hidden="true"]')
          .forEach(function (node) { node.textContent = cart.item_count; });

        document.dispatchEvent(
          new CustomEvent('custom:cart-updated', { detail: { cart: cart } })
        );
      })
      .catch(function () {
        /* A stale badge is not worth surfacing to the shopper. */
      });
  }

  /* --------------------------------------------------------------------------
   * Wiring
   * ----------------------------------------------------------------------- */

  document.querySelectorAll('[data-hotspot]').forEach(function (hotspot) {
    hotspot.addEventListener('click', function () {
      var payload = document.getElementById(hotspot.dataset.productTarget);
      if (!payload) return;

      try {
        open(JSON.parse(payload.textContent), hotspot);
      } catch (error) {
        console.error('Custom popup: could not parse product data.', error);
      }
    });
  });

  popup.querySelectorAll('[data-popup-close]').forEach(function (node) {
    node.addEventListener('click', close);
  });

  els.addButton.addEventListener('click', addToCart);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !popup.hidden) close();
  });

  // Keep keyboard focus inside the dialog while it is open.
  popup.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;

    var focusable = popup.querySelectorAll(
      'button:not(:disabled), a[href], input, [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable.length) return;

    var first = focusable[0];
    var last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
})();
