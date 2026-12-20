(function () {
  var SITE_ID = 'founder-ai';
  var ADMIN_API_BASE =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:5175'
      : 'https://www.f0undrteam.site';

  function render3DLockout(ip, reason, email) {
    if (document.getElementById('f0-lockout-overlay')) return;
    var overlay = document.createElement('div');
    overlay.id = 'f0-lockout-overlay';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:#05060a;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;overflow:hidden;padding:24px;';

    overlay.innerHTML =
      '<style>' +
      '@keyframes f0AiGrid{0%{transform:perspective(600px) rotateX(62deg) translateY(0)}100%{transform:perspective(600px) rotateX(62deg) translateY(48px)}}' +
      '@keyframes f0AiCube{0%{transform:rotateX(-16deg) rotateY(0deg)}100%{transform:rotateX(-16deg) rotateY(360deg)}}' +
      '</style>' +
      '<div style="position:absolute;inset:-40%;background-image:linear-gradient(to right,rgba(239,68,68,.16) 1px,transparent 1px),linear-gradient(to bottom,rgba(239,68,68,.16) 1px,transparent 1px);background-size:48px 48px;animation:f0AiGrid 8s linear infinite;opacity:.6;pointer-events:none"></div>' +
      '<div style="position:relative;z-index:1;width:100%;max-width:520px;perspective:1100px;text-align:center">' +
      '<div id="f0-lockout-card" style="background:rgba(12,14,22,.92);border:1px solid rgba(239,68,68,.4);border-radius:16px;padding:36px;box-shadow:0 30px 90px rgba(239,68,68,.22);backdrop-filter:blur(16px);transform-style:preserve-3d;transition:transform 150ms ease-out">' +
      '<div style="width:64px;height:64px;margin:0 auto 24px;transform-style:preserve-3d;animation:f0AiCube 10s linear infinite">' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:translateZ(32px)"></div>' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:rotateY(180deg) translateZ(32px)"></div>' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:rotateY(-90deg) translateZ(32px)"></div>' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:rotateY(90deg) translateZ(32px)"></div>' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:rotateX(90deg) translateZ(32px)"></div>' +
      '<div style="position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12);transform:rotateX(-90deg) translateZ(32px)"></div>' +
      '</div>' +
      '<h1 style="font-size:2.5rem;font-weight:700;margin:0 0 10px">You are blocked</h1>' +
      '<p style="color:#9ca3af;font-size:.9rem;margin:0 0 28px">' +
      (reason || 'Access denied by f0undr Security Firewall') +
      '</p>' +
      '<div style="background:#07080d;border:1px solid rgba(239,68,68,.3);border-radius:12px;padding:16px;text-align:left;font-size:.8rem">' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><span style="color:#9ca3af">Blocked IP address</span><span style="font-family:monospace;font-size:.95rem;font-weight:600;color:#f87171">' +
      ip +
      '</span></div>' +
      (email
        ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)"><span style="color:#9ca3af">Blocked email</span><span style="font-family:monospace;font-size:.95rem;font-weight:600;color:#f87171">' +
          email +
          '</span></div>'
        : '') +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)"><span style="color:#9ca3af">Protected host</span><span style="font-family:monospace;color:#e5e7eb">ai.founderteam.site</span></div>' +
      '</div></div></div>';

    overlay.addEventListener('mousemove', function (e) {
      var card = document.getElementById('f0-lockout-card');
      if (!card) return;
      var nx = e.clientX / window.innerWidth - 0.5;
      var ny = e.clientY / window.innerHeight - 0.5;
      card.style.transform = 'rotateX(' + -ny * 14 + 'deg) rotateY(' + nx * 18 + 'deg)';
    });

    document.body.appendChild(overlay);
  }

  async function checkAccess() {
    try {
      var email = localStorage.getItem('f0undr_user_email') || '';
      var phone = localStorage.getItem('f0undr_user_phone') || '';
      var res = await fetch(
        ADMIN_API_BASE +
          '/api/blocklist/check?site=' +
          SITE_ID +
          '&email=' +
          encodeURIComponent(email) +
          '&phone=' +
          encodeURIComponent(phone)
      );
      var data = await res.json();
      if (data && data.blocked && data.rule) {
        render3DLockout(
          data.ip || data.rule.value,
          data.rule.reason,
          data.rule.type === 'email' || data.rule.type === 'phone' ? data.rule.value : ''
        );
        return;
      }

      var ipRes = await fetch('https://api.ipify.org?format=json');
      var ipData = await ipRes.json();
      if (ipData && ipData.ip) {
        var pubRes = await fetch(
          ADMIN_API_BASE +
            '/api/blocklist/check?site=' +
            SITE_ID +
            '&ip=' +
            encodeURIComponent(ipData.ip) +
            '&email=' +
            encodeURIComponent(email) +
            '&phone=' +
            encodeURIComponent(phone)
        );
        var pubData = await pubRes.json();
        if (pubData && pubData.blocked && pubData.rule) {
          render3DLockout(
            ipData.ip,
            pubData.rule.reason,
            pubData.rule.type === 'email' || pubData.rule.type === 'phone' ? pubData.rule.value : ''
          );
        }
      }
    } catch (_) {}
  }

  function mountSubscribeWidget() {
    if (document.getElementById('f0-subscribe-widget') || document.getElementById('f0-subscribe-pill')) return;
    if (localStorage.getItem('f0undr_subscribed') === '1') return;
    var snoozedUntil = Number(localStorage.getItem('f0undr_sub_snoozed_until') || '0');
    if (snoozedUntil > Date.now()) return;

    const footer = document.querySelector('.sidebar-footer')
    if (!footer) return
    const pill = document.createElement('button')
    pill.id = 'f0-subscribe-pill'
    pill.className = 'sidebar-action-btn'
    pill.type = 'button'
    pill.setAttribute('aria-haspopup', 'dialog')
    pill.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>Newsletter'
    footer.insertBefore(pill, footer.querySelector('.sidebar-action-link'))
    const wrap = document.createElement('dialog')
    wrap.id = 'f0-subscribe-widget'
    wrap.className = 'f0-dialog'
    wrap.setAttribute('aria-labelledby', 'f0-news-title')
    wrap.innerHTML = [
      '<button type="button" class="f0-close" aria-label="Close newsletter">×</button>',
      '<h2 id="f0-news-title">f0undr updates</h2>',
      '<p>Get new features and release notes in your inbox.</p>',
      '<form id="f0-sub-form">',
      '<label for="f0-sub-email">Email address</label>',
      '<input id="f0-sub-email" type="email" autocomplete="email" required autofocus placeholder="you@example.com">',
      '<button class="f0-primary" type="submit">Subscribe</button></form>',
      '<div id="f0-sub-msg" role="status"></div>'
    ].join('')
    document.body.appendChild(wrap)
    pill.onclick = () => wrap.showModal()
    wrap.querySelector('.f0-close').onclick = () => wrap.close()
    wrap.onclose = () => {
      if (localStorage.getItem('f0undr_subscribed') === '1') pill.remove()
      else pill.focus()
    }
    document.getElementById('f0-sub-form').onsubmit = async function (e) {
      e.preventDefault();
      var input = document.getElementById('f0-sub-email');
      var msg = document.getElementById('f0-sub-msg');
      var email = (input.value || '').trim();
      if (!email) return;
      const submit = e.currentTarget.querySelector('button')
      if (submit.disabled) return
      submit.disabled = true
      submit.textContent = 'Subscribing…'
      msg.textContent = ''
      try {
        var r = await fetch(ADMIN_API_BASE + '/api/subscribers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email, siteId: SITE_ID, sourceSite: 'ai.f0undrteam.site' }),
        });
        var d = await r.json();
        if (d && d.blocked) {
          checkAccess();
          return;
        }
        if (r.ok && d && d.ok) {
          localStorage.setItem('f0undr_user_email', email);
          document.getElementById('f0-sub-form').hidden = true;
          localStorage.setItem('f0undr_subscribed', '1');
          msg.style.color = '#10b981';
          msg.textContent = 'Subscribed! Thank you.';
          input.value = '';
        } else {
          msg.style.color = '#f87171';
          msg.textContent = (d && d.error) || 'Could not subscribe.';
        }
      } catch (_) {
        msg.style.color = '#f87171';
        msg.textContent = 'Could not connect. Please try again.';
      } finally {
        submit.disabled = false;
        submit.textContent = 'Subscribe';
      }
    };
  }

  checkAccess();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSubscribeWidget);
  } else {
    mountSubscribeWidget();
  }
  window.addEventListener('f0undr:check-firewall', checkAccess);
  setInterval(checkAccess, 10000);
})();
