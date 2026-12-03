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

    var isCompact = window.innerWidth < 1120;
    var posStyle = isCompact ? 'top:64px;right:12px;' : 'bottom:16px;right:16px;';

    var pill = document.createElement('button');
    pill.id = 'f0-subscribe-pill';
    pill.type = 'button';
    pill.textContent = 'Subscribe us';
    pill.style.cssText =
      'display:block;position:fixed;' + posStyle + 'z-index:450;background:rgba(9,10,15,.95);border:1px solid rgba(16,185,129,.45);border-radius:9999px;padding:7px 14px;font-size:12px;font-weight:600;color:#10b981;cursor:pointer;box-shadow:0 12px 28px rgba(0,0,0,.45);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';

    var wrap = document.createElement('div');
    wrap.id = 'f0-subscribe-widget';
    wrap.style.cssText =
      'display:none;position:fixed;' + posStyle + 'z-index:450;background:rgba(9,10,15,.95);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px;width:min(300px, calc(100vw - 24px));box-shadow:0 16px 40px rgba(0,0,0,.55);backdrop-filter:blur(16px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#f3f4f6;';
    wrap.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
      '<span style="font-size:12px;font-weight:600;color:#10b981;font-family:monospace">subscribe us</span>' +
      '<div style="display:flex;gap:10px;font-size:11px">' +
      '<button id="f0-sub-hide" type="button" style="background:none;border:none;color:#9ca3af;cursor:pointer">Hide</button>' +
      '<button id="f0-sub-cancel" type="button" style="background:none;border:none;color:#9ca3af;cursor:pointer">Cancel</button>' +
      '</div>' +
      '</div>' +
      '<div style="font-size:11px;color:#9ca3af;margin-bottom:10px">Quick reminder — stay updated with zero spam.</div>' +
      '<form id="f0-sub-form" style="display:flex;gap:6px">' +
      '<input id="f0-sub-email" type="email" required placeholder="Enter your email..." style="flex:1;min-width:0;background:#11131a;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:7px 10px;font-size:12px;color:#fff" />' +
      '<button type="submit" style="background:#10b981;color:#05060a;border:none;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer">Subscribe</button>' +
      '</form>' +
      '<div id="f0-sub-msg" style="margin-top:6px;font-size:11px;color:#10b981"></div>';

    document.body.appendChild(pill);
    document.body.appendChild(wrap);

    var gentleTimer = setTimeout(function () {
      var banner = document.getElementById('cookieConsentBanner');
      var bannerVisible = banner && banner.style.display !== 'none';
      if (document.body.contains(wrap) && wrap.style.display === 'none' && !bannerVisible) {
        pill.style.display = 'none';
        wrap.style.display = 'block';
      }
    }, 12000);

    document.getElementById('f0-sub-hide').onclick = function () {
      clearTimeout(gentleTimer);
      wrap.style.display = 'none';
      pill.style.display = 'block';
    };
    pill.onclick = function () {
      clearTimeout(gentleTimer);
      pill.style.display = 'none';
      wrap.style.display = 'block';
    };
    document.getElementById('f0-sub-cancel').onclick = function () {
      clearTimeout(gentleTimer);
      localStorage.setItem('f0undr_sub_snoozed_until', String(Date.now() + 24 * 60 * 60 * 1000));
      wrap.remove();
      pill.remove();
    };
    document.getElementById('f0-sub-form').onsubmit = async function (e) {
      e.preventDefault();
      var input = document.getElementById('f0-sub-email');
      var msg = document.getElementById('f0-sub-msg');
      var email = (input.value || '').trim();
      if (!email) return;
      localStorage.setItem('f0undr_user_email', email);
      checkAccess();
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
        if (d && d.ok) {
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
        msg.textContent = 'Network error.';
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
