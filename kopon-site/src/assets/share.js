// Share buttons on articles.
// Phones (and browsers that can): "Share" opens the device's own share sheet.
// Everywhere else: "Copy link" copies the address. The WhatsApp / X / Facebook / … links
// work with or without this script.
(function () {
  'use strict';
  var canShare = typeof navigator.share === 'function';

  function say(box, text, ok) {
    var s = box && box.querySelector('.share-status');
    if (!s) return;
    s.textContent = text;
    s.className = 'share-status' + (ok ? ' is-ok' : ' is-error');
    clearTimeout(s._t);
    s._t = setTimeout(function () { s.textContent = ''; }, 4000);
  }

  // the page's title, a blank line, then its address on a line of its own
  function shareText(title, url) { return (title ? title + '\n\n' : '') + url; }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
  }

  function share(box) {
    var url = box.getAttribute('data-url'), title = box.getAttribute('data-title');
    return navigator.share({ title: title, text: shareText(title, url) }).catch(function (err) {
      // closing the share sheet is not an error
      if (err && err.name === 'AbortError') return;
      copy(box);
    });
  }

  function copy(box) {
    var url = box.getAttribute('data-url');
    copyText(url).then(function () {
      say(box, 'Link copied. Paste it anywhere to share.', true);
    }, function () {
      say(box, 'Couldn’t copy automatically. The link is: ' + url, false);
    });
  }

  var boxes = document.querySelectorAll('[data-share]');
  Array.prototype.forEach.call(boxes, function (box) {
    var btn = box.querySelector('.share-btn'), cp = box.querySelector('.share-copy');
    if (btn && canShare) {
      btn.hidden = false;
      btn.addEventListener('click', function () { share(box); });
    }
    if (cp) {
      cp.hidden = false;
      cp.addEventListener('click', function () { copy(box); });
    }
  });

  // The Share button in the header, on every page: the share sheet where there is one,
  // otherwise down to the page's share links (and the link is copied too)
  Array.prototype.forEach.call(document.querySelectorAll('[data-share-now]'), function (b) {
    b.addEventListener('click', function () {
      var box = first || b;
      if (canShare) {
        navigator.share({ title: b.getAttribute('data-title'), text: shareText(b.getAttribute('data-title'), b.getAttribute('data-url')) }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); copy(first); }
        });
        return;
      }
      if (first) {
        first.scrollIntoView({ behavior: 'smooth', block: 'center' });
        copy(first);
        var fb = first.querySelector('.share-copy:not([hidden]), .share-link');
        if (fb) setTimeout(function () { try { fb.focus({ preventScroll: true }); } catch (e) { fb.focus(); } }, 400);
      }
    });
  });

  // The small "Share" under the headline: straight to the share sheet where there is one,
  // otherwise it scrolls down to the share buttons (its plain link does that without this script)
  var first = boxes[0];
  Array.prototype.forEach.call(document.querySelectorAll('.share-jump'), function (a) {
    a.addEventListener('click', function (e) {
      if (!first || !canShare) return;
      e.preventDefault();
      share(first);
    });
  });
})();
