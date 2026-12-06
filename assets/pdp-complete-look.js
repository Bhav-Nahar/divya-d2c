import { fetchConfig } from '@theme/utilities';
import { CartLinesUpdateEvent, CartErrorEvent } from '@shopify/events';

/**
 * "Complete the look" rows: quick add without leaving the product page.
 * Dispatches the same cart events as the main product form, so the cart
 * count and cart drawer update the usual way.
 */
class PdpCompleteLook extends HTMLElement {
  connectedCallback() {
    this.addEventListener('submit', this.#onSubmit);
    this.addEventListener('change', this.#onChange);
  }

  disconnectedCallback() {
    this.removeEventListener('submit', this.#onSubmit);
    this.removeEventListener('change', this.#onChange);
  }

  /** Variant select changes the row's price. */
  #onChange = (event) => {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement)) return;
    const price = select.selectedOptions[0]?.dataset.price;
    const target = select.closest('.pdp-look__item')?.querySelector('[data-look-price]');
    if (price && target) target.innerHTML = price;
  };

  #onSubmit = async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches('[data-look-form]')) return;
    event.preventDefault();

    const button = form.querySelector('.pdp-look__add');
    if (button?.getAttribute('aria-busy') === 'true') return;
    button?.setAttribute('aria-busy', 'true');
    this.#setError(form, '');

    const formData = new FormData(form);
    formData.set('quantity', '1');
    const sectionIds = [...document.querySelectorAll('cart-items-component')]
      .map((el) => el instanceof HTMLElement && el.dataset.sectionId)
      .filter(Boolean);
    if (sectionIds.length) formData.append('sections', sectionIds.join(','));

    const deferred = CartLinesUpdateEvent.createPromise();
    this.dispatchEvent(
      new CartLinesUpdateEvent({
        action: 'add',
        context: 'product',
        lines: [{ merchandiseId: String(formData.get('id')), quantity: 1 }],
        promise: deferred.promise,
      })
    );

    try {
      const cfg = fetchConfig('javascript', { body: formData });
      const response = await fetch(Theme.routes.cart_add_url, {
        ...cfg,
        headers: { ...cfg.headers, Accept: 'text/html' },
      }).then((r) => r.json());

      const ajaxCart = await fetch(`${Theme.routes.cart_url}.js`).then((r) => r.json());

      if (response.status) {
        this.dispatchEvent(new CartErrorEvent({ error: response.message || 'Add to cart failed', code: 'INVALID' }));
        deferred.resolve({
          cart: CartLinesUpdateEvent.createCartFromAjaxResponse(ajaxCart),
          detail: { didError: true, items: ajaxCart.items, source: 'pdp-complete-look' },
        });
        this.#setError(form, response.description || response.message || 'Could not add this piece.');
        return;
      }

      deferred.resolve({
        cart: CartLinesUpdateEvent.createCartFromAjaxResponse(ajaxCart),
        detail: {
          items: ajaxCart.items,
          source: 'pdp-complete-look',
          itemCount: 1,
          sections: response.sections,
          didError: false,
        },
      });

      button?.classList.add('is-added');
      setTimeout(() => button?.classList.remove('is-added'), 2000);
    } catch (error) {
      deferred.reject(error);
      this.#setError(form, 'Network error — please try again.');
    } finally {
      button?.removeAttribute('aria-busy');
    }
  };

  #setError(form, message) {
    const item = form.closest('.pdp-look__item');
    let el = item?.querySelector('.pdp-look__error');
    if (!message) { el?.remove(); return; }
    if (!el && item) {
      el = document.createElement('p');
      el.className = 'pdp-look__error';
      el.setAttribute('role', 'alert');
      item.append(el);
    }
    if (el) el.textContent = message;
  }
}

if (!customElements.get('pdp-complete-look')) customElements.define('pdp-complete-look', PdpCompleteLook);
