// The Publish button on a draft article's private preview page (POST /api/articles).
// Uses the editor password; remembered for this browser tab only, like the editor.
(function () {
  'use strict';
  var form = document.getElementById('art-publish');
  if (!form) return;
  var pw = form.querySelector('input[type="password"]');
  var pwRow = form.querySelector('.art-publish-pw');
  var btn = form.querySelector('button[type="submit"]');
  var msg = document.getElementById('art-publish-status');
  var KEY = 'kopon:editor';
  var saved = '';
  try { saved = window.sessionStorage.getItem(KEY) || ''; } catch (e) { saved = ''; }
  if (saved) { pw.value = saved; pw.required = false; pwRow.hidden = true; }
  form.hidden = false;

  function say(text, kind) { msg.textContent = text; msg.className = 'art-publish-status' + (kind ? ' is-' + kind : ''); }

  function done(live, already) {
    form.textContent = '';
    var p = document.createElement('p');
    p.className = 'art-publish-status is-ok';
    p.setAttribute('role', 'status');
    var a = document.createElement('a');
    a.href = live; a.textContent = live.replace(/^https?:\/\//, '');
    p.appendChild(document.createTextNode(already ? 'This article is already published: ' : 'Published! It will be live in about 2 minutes at '));
    p.appendChild(a);
    form.appendChild(p);
    if (already) return;
    // let Owen know once the new page is actually there
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      fetch(live, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
        if (r.ok) { clearInterval(timer); p.firstChild.textContent = 'Published, and it’s live now: '; }
      }).catch(function () { /* try again */ });
      if (tries >= 30) clearInterval(timer);
    }, 20000);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var password = pw.value;
    if (!password) { pwRow.hidden = false; pw.focus(); say('Type the editor password first.', 'error'); return; }
    if (!window.confirm('Publish this article now? It will appear on the site for everyone in about 2 minutes.')) return;
    btn.disabled = true;
    say('Publishing…');
    fetch('/api/articles', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'publish', password: password, file: form.getAttribute('data-file'), preview: form.getAttribute('data-preview') }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          if (r.status === 401) {
            try { window.sessionStorage.removeItem(KEY); } catch (e2) { /* ignore */ }
            pw.value = ''; pw.required = true; pwRow.hidden = false;
          }
          throw new Error(j.error || ('Something went wrong (error ' + r.status + ')'));
        }
        try { window.sessionStorage.setItem(KEY, password); } catch (e3) { /* ignore */ }
        done(j.live, j.already);
      });
    }).catch(function (err) {
      say(err && err.message ? err.message : 'Could not reach the site. Check your connection and try again.', 'error');
      btn.disabled = false;
    });
  });
})();
