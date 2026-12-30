import { env } from '@zpay/core'

/**
 * zpay.js — embed hosted checkouts on any website.
 *
 *   <script src="https://pay.example.com/zpay.js" defer></script>
 *   <button data-zpay-link="https://pay.example.com/l/abc">Pay with crypto</button>
 *   ZPay.open(url, { onSuccess, onClose })
 *   ZPay.button(element, { url | link, label })
 *   ZPay.checkout({ key: 'pk_live_…', price: 'price_…', quantity: 1, successUrl, onSuccess })
 */
const script = (origin: string) => `/*! zpay.js · ${origin} */
(function () {
  'use strict';
  if (window.ZPay && window.ZPay.version) return;
  var ORIGIN = ${JSON.stringify(origin)};
  var STYLE_ID = 'zpay-embed-style';
  var current = null;

  function css() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.zpay-overlay{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;background:rgba(10,13,20,.55);backdrop-filter:blur(2px);opacity:0;transition:opacity .2s ease}',
      '.zpay-overlay.zpay-in{opacity:1}',
      '.zpay-frame-wrap{position:relative;width:min(1080px,96vw);height:min(760px,94vh);border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.35);transform:translateY(12px) scale(.98);transition:transform .25s cubic-bezier(.2,.9,.3,1)}',
      '.zpay-in .zpay-frame-wrap{transform:none}',
      '.zpay-frame-wrap iframe{display:block;width:100%;height:100%;border:0}',
      '.zpay-close{position:absolute;top:10px;right:10px;z-index:2;width:32px;height:32px;border:0;border-radius:50%;background:rgba(0,0,0,.06);color:#1a1a1a;font:600 18px/32px system-ui,sans-serif;cursor:pointer}',
      '.zpay-close:hover{background:rgba(0,0,0,.12)}',
      '.zpay-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:500 14px system-ui,sans-serif;color:#6a7383}',
      '@media (max-width:640px){.zpay-frame-wrap{width:100vw;height:100%;border-radius:0}}',
      '.zpay-button{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 20px;border:0;border-radius:8px;background:#8544FA;color:#fff;font:600 15px system-ui,-apple-system,sans-serif;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.12);transition:filter .15s}',
      '.zpay-button:hover{filter:brightness(1.08)}',
      '.zpay-button[disabled]{opacity:.6;cursor:default}'
    ].join('');
    document.head.appendChild(style);
  }

  function absolute(url) {
    try { return new URL(url, ORIGIN).toString(); } catch (e) { return url; }
  }

  function close(reason) {
    if (!current) return;
    var instance = current;
    current = null;
    window.removeEventListener('message', instance.onMessage);
    document.removeEventListener('keydown', instance.onKey);
    document.documentElement.style.overflow = instance.overflow;
    instance.overlay.classList.remove('zpay-in');
    setTimeout(function () { instance.overlay.remove(); }, 200);
    if (reason !== 'completed' && instance.options.onClose) instance.options.onClose();
  }

  function open(url, options) {
    options = options || {};
    css();
    if (current) close('replaced');
    var overlay = document.createElement('div');
    overlay.className = 'zpay-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', options.title || 'Checkout');
    var wrap = document.createElement('div');
    wrap.className = 'zpay-frame-wrap';
    var loading = document.createElement('div');
    loading.className = 'zpay-loading';
    loading.textContent = 'Loading secure checkout…';
    var frame = document.createElement('iframe');
    frame.src = absolute(url);
    frame.title = 'ZPay checkout';
    frame.allow = 'clipboard-write; payment';
    frame.addEventListener('load', function () { loading.remove(); });
    var button = document.createElement('button');
    button.className = 'zpay-close';
    button.type = 'button';
    button.setAttribute('aria-label', 'Close');
    button.innerHTML = '&times;';
    button.addEventListener('click', function () { close('dismissed'); });
    wrap.appendChild(loading);
    wrap.appendChild(frame);
    wrap.appendChild(button);
    overlay.appendChild(wrap);
    overlay.addEventListener('click', function (event) { if (event.target === overlay && options.dismissible !== false) close('dismissed'); });

    var instance = {
      overlay: overlay,
      options: options,
      overflow: document.documentElement.style.overflow,
      onKey: function (event) { if (event.key === 'Escape' && options.dismissible !== false) close('dismissed'); },
      onMessage: function (event) {
        if (event.origin !== new URL(ORIGIN).origin || event.source !== frame.contentWindow) return;
        var data = event.data || {};
        if (data.type !== 'zpay:checkout') return;
        if (data.event === 'status' && options.onStatus) options.onStatus(data.status, data);
        if (data.event === 'completed') {
          if (options.onSuccess) options.onSuccess(data);
        }
        if (data.event === 'redirect' && data.url) {
          if (options.onRedirect) options.onRedirect(data.url);
          else if (!options.onSuccess) window.location.assign(data.url);
          close('completed');
        }
      }
    };
    window.addEventListener('message', instance.onMessage);
    document.addEventListener('keydown', instance.onKey);
    document.documentElement.style.overflow = 'hidden';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('zpay-in'); });
    current = instance;
    return { close: function () { close('dismissed'); } };
  }

  /** Creates a checkout session in the browser with a publishable key, then opens it. */
  function checkout(options) {
    if (!options || !options.key || !options.price) throw new Error('ZPay.checkout needs { key, price }');
    var body = {
      line_items: [{ price: options.price, quantity: options.quantity || 1 }],
      success_url: options.successUrl,
      cancel_url: options.cancelUrl,
      customer_email: options.email,
      client_reference_id: options.reference,
      locale: options.locale
    };
    return fetch(ORIGIN + '/api/v1/checkout/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + options.key },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (json) {
        if (!response.ok) throw new Error((json.error && json.error.message) || 'Could not start the checkout');
        open(json.url, options);
        return json;
      });
    });
  }

  function button(element, options) {
    options = options || {};
    css();
    var target = typeof element === 'string' ? document.querySelector(element) : element;
    if (!target) throw new Error('ZPay.button: element not found');
    var node = target.tagName === 'BUTTON' ? target : document.createElement('button');
    if (node !== target) target.appendChild(node);
    node.type = 'button';
    if (!node.textContent.trim()) node.textContent = options.label || 'Pay with crypto';
    if (!options.unstyled) node.classList.add('zpay-button');
    if (options.color) node.style.background = options.color;
    node.addEventListener('click', function (event) {
      event.preventDefault();
      if (options.key && options.price) {
        node.disabled = true;
        checkout(options).catch(function (error) { if (options.onError) options.onError(error); else alert(error.message); }).then(function () { node.disabled = false; });
      } else open(options.url || options.link, options);
    });
    return node;
  }

  function bind(root) {
    var nodes = (root || document).querySelectorAll('[data-zpay-link],[data-zpay-url],[data-zpay-price]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.__zpay) continue;
      node.__zpay = true;
      button(node, {
        url: node.getAttribute('data-zpay-link') || node.getAttribute('data-zpay-url'),
        key: node.getAttribute('data-zpay-key'),
        price: node.getAttribute('data-zpay-price'),
        quantity: Number(node.getAttribute('data-zpay-quantity')) || 1,
        successUrl: node.getAttribute('data-zpay-success-url') || undefined,
        unstyled: node.hasAttribute('data-zpay-unstyled'),
        color: node.getAttribute('data-zpay-color') || undefined
      });
    }
  }

  window.ZPay = { version: '1.0.0', origin: ORIGIN, open: open, close: function () { close('dismissed'); }, button: button, checkout: checkout, bind: bind };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { bind(); });
  else bind();
})();
`

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const origin = env.publicUrl || new URL(request.url).origin
  return new Response(script(origin.replace(/\/$/, '')), {
    headers: {
      'content-type': 'application/javascript; charset=utf-8',
      'cache-control': 'public, max-age=300, stale-while-revalidate=86400',
      'access-control-allow-origin': '*',
      'cross-origin-resource-policy': 'cross-origin',
    },
  })
}
