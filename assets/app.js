/* 合同会社Astrelia LP front-end (hardened)
 * - DOM 更新は textContent / classList / 属性のみ。HTML を文字列として挿入する API は使わない
 * - お問い合わせ用メールアドレスは文字コード配列から実行時に組み立てる
 *   （配信 HTML / 本ファイルに平文アドレスを置かない）
 */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;

  // 1. クリックジャッキング緩和（meta CSP では frame-ancestors を表現できないため）
  if (window.top !== window.self) {
    try {
      window.top.location = window.self.location.href;
    } catch (err) {
      root.style.display = 'none';
      return;
    }
  }

  // 2. モバイルメニュー開閉
  (function () {
    var btn = doc.querySelector('.mbtn');
    var menu = doc.getElementById('menu');
    if (!btn || !menu) return;

    function setMenu(open) {
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    }

    btn.addEventListener('click', function () {
      setMenu(!menu.classList.contains('open'));
    });
    Array.prototype.forEach.call(menu.querySelectorAll('a'), function (a) {
      a.addEventListener('click', function () { setMenu(false); });
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setMenu(false);
    });
    doc.addEventListener('click', function (e) {
      if (!menu.contains(e.target) && !btn.contains(e.target)) setMenu(false);
    });
  })();

  // 3. メールアドレスの実行時復元（配信物に平文を置かない）
  (function () {
    var link = doc.getElementById('mail-link');
    if (!link) return;
    var codes = [121,45,102,117,107,117,105,64,97,115,116,114,101,108,105,97,46,106,112];
    var addr = String.fromCharCode.apply(null, codes);
    link.setAttribute('href', 'mailto:' + addr);
    link.textContent = addr;
  })();

  // 4. スクロール表示アニメーションとヘッダー状態
  (function () {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window)) return;

    root.classList.add('js');
    var sel = '.worry>div,.answer,.rs>article,.svc>article,.flow>li,.msg>*,.perks>article,.jobs>article,.cols>a,.area>*,.faq details,.contact>*,.day>li,.sel>li,.tags';
    var els = Array.prototype.slice.call(doc.querySelectorAll(sel));

    els.forEach(function (el) {
      el.classList.add('rv');
      var parent = el.parentElement;
      if (parent) {
        var idx = Array.prototype.indexOf.call(parent.children, el);
        el.style.transitionDelay = Math.min(idx, 5) * 70 + 'ms';
      }
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (x) {
        if (x.isIntersecting) {
          x.target.classList.add('in');
          io.unobserve(x.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    els.forEach(function (el) { io.observe(el); });
  })();

  (function () {
    var hd = doc.querySelector('header.site');
    if (!hd) return;
    function apply() { hd.classList.toggle('scrolled', window.scrollY > 10); }
    window.addEventListener('scroll', apply, { passive: true });
    apply();
  })();

  // 5. 採用ページのハッシュルーティング（#recruit-page）
  (function () {
    function apply() {
      var on = location.hash === '#recruit-page';
      var was = root.classList.contains('recruit-view');
      root.classList.toggle('recruit-view', on);
      if (on) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      } else if (was) {
        var target = location.hash.length > 1 && doc.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView({ behavior: 'instant' });
        else window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
    window.addEventListener('hashchange', apply);
    apply();
  })();

  // 6. お問い合わせフォーム（検証・ハニーポット・送信値の正規化・明示的な失敗処理）
  (function () {
    var form = doc.getElementById('cf');
    var msg = doc.getElementById('fm');
    if (!form || !msg) return;

    var ENDPOINT = 'https://api.web3forms.com/submit';
    var ACCESS_KEY = '52c7cffd-71c4-44a8-b1dc-49147c92808d';
    var TIMEOUT_MS = 20000;
    var OK_TEXT = '送信が完了しました。担当者より折り返しご連絡いたします。';
    var NG_TEXT = '送信できませんでした。お手数ですが、お電話（080-2258-2450）からご連絡ください。';

    function field(name) {
      var el = form.elements ? form.elements[name] : null;
      return el && typeof el.value === 'string' ? el.value : '';
    }
    // 制御文字（C0 / DEL）を除去して 1 行化。ヘッダ注入やログ汚染を防ぐ。
    function oneLine(value, max) {
      return String(value == null ? '' : value)
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, max || 200);
    }
    // 自由記述は改行のみ許可し、他の制御文字は除去する。
    function multiLine(value, max) {
      return String(value == null ? '' : value)
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]+/g, ' ')
        .trim()
        .slice(0, max || 4000);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();

      // ハニーポット: 値が入っていれば送信しない。送信者には成功時と同じ表示を返す。
      var honey = form.querySelector('input[name="botcheck"]');
      if (honey && honey.checked) {
        msg.textContent = OK_TEXT;
        return;
      }

      if (!form.checkValidity()) {
        msg.textContent = '必須項目を入力してください。';
        return;
      }

      var submitBtn = form.querySelector('button[type="submit"]');
      if (!window.confirm('この内容で送信します。よろしいですか？')) return;

      if (submitBtn) submitBtn.disabled = true;
      msg.textContent = '送信しています…';

      // 送信するキーを明示的に列挙する（余分な入力や未検証の値を送らない）
      var kind = oneLine(field('お問い合わせ種別'), 120);
      var payload = {
        access_key: ACCESS_KEY,
        from_name: '合同会社Astrelia HP',
        subject: '【HPお問い合わせ】' + kind,
        'お名前': oneLine(field('お名前'), 100),
        email: oneLine(field('email'), 254),
        '会社名・施設名': oneLine(field('会社名・施設名'), 200),
        'お問い合わせ種別': kind,
        '詳しい内容': multiLine(field('詳しい内容'), 4000)
      };

      var controller = new AbortController();
      var timer = window.setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

      fetch(ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function (res) {
          if (!res.ok) throw new Error('http ' + res.status);
          return res.json();
        })
        .then(function (json) {
          if (!json || (json.success !== true && json.success !== 'true')) throw new Error('rejected');
          form.reset();
          msg.textContent = OK_TEXT;
        })
        .catch(function () {
          msg.textContent = NG_TEXT;
        })
        .then(function () {
          window.clearTimeout(timer);
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  })();
})();
