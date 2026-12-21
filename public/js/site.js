/* Small enhancements only. The site reads fine with this file blocked. */
(function () {
  'use strict';
  var root = document.documentElement;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. Reveal on scroll: blocks rise a few pixels and rules draw across. */
  var targets = document.querySelectorAll('[data-rise]');
  if (!calm && 'IntersectionObserver' in window && targets.length) {
    root.classList.add('motion');
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var siblings = el.parentNode ? Array.prototype.filter.call(el.parentNode.children, function (c) { return c.hasAttribute('data-rise'); }) : [el];
        var order = Math.min(siblings.indexOf(el), 6);
        el.style.transitionDelay = (order > 0 ? order * 55 : 0) + 'ms';
        el.classList.add('in');
        seen.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    targets.forEach(function (el) { seen.observe(el); });
    /* Safety net: never leave content hidden. */
    setTimeout(function () { targets.forEach(function (el) { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in'); }); }, 1200);
  }

  /* 2. Reading progress on case studies. */
  var bar = document.querySelector('.progress');
  if (bar) {
    var tick = false;
    var draw = function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(window.scrollY / max, 1) : 0) + ')';
      tick = false;
    };
    window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(draw); } }, { passive: true });
    draw();
  }

  /* 3. Screenshot viewer: click a screenshot to see it large, arrows to move. */
  var links = Array.prototype.slice.call(document.querySelectorAll('a[data-shot]'));
  var dialog = document.getElementById('viewer');
  if (links.length && dialog && typeof dialog.showModal === 'function') {
    var img = dialog.querySelector('img');
    var cap = dialog.querySelector('figcaption');
    var count = dialog.querySelector('.viewer-count');
    var at = 0;
    var show = function (i) {
      at = (i + links.length) % links.length;
      var a = links[at];
      img.src = a.getAttribute('href');
      img.alt = a.getAttribute('data-caption') || '';
      cap.textContent = a.getAttribute('data-caption') || '';
      count.textContent = (at + 1) + ' / ' + links.length;
    };
    links.forEach(function (a, i) {
      a.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        show(i);
        dialog.showModal();
      });
    });
    dialog.querySelector('.viewer-prev').addEventListener('click', function () { show(at - 1); });
    dialog.querySelector('.viewer-next').addEventListener('click', function () { show(at + 1); });
    dialog.querySelector('.viewer-close').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(at - 1);
      if (e.key === 'ArrowRight') show(at + 1);
    });
    var startX = null;
    dialog.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    dialog.addEventListener('touchend', function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1));
      startX = null;
    });
  }

  /* 4. Phone menu: burger opens a full-screen list. */
  var toggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('nav');
  var setMenu = function (open) {
    nav.classList.toggle('open', open);
    document.body.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close the menu' : 'Open the menu');
  };
  if (toggle && nav) {
    toggle.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); toggle.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth > 820 && nav.classList.contains('open')) setMenu(false); });
  }

  /* 5. Figures count up once when they come into view. */
  var counts = document.querySelectorAll('[data-count]');
  if (!calm && 'IntersectionObserver' in window && counts.length) {
    var counter = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var end = parseInt(el.getAttribute('data-count'), 10) || 0;
        var t0 = null;
        var step = function (t) {
          if (t0 === null) t0 = t;
          var k = Math.min((t - t0) / 1100, 1);
          el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        counter.unobserve(el);
      });
    }, { threshold: 0.4 });
    counts.forEach(function (el) { counter.observe(el); });
  }

  /* 6. Close the phone menu after a choice. */
  if (nav && toggle) nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });

  /* 7. Opening headline: words rise one after another. */
  var h1 = document.querySelector('.hero h1');
  if (h1 && !calm) {
    root.classList.add('motion');
    var n = 0;
    var wrapWords = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) {
          var frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var outer = document.createElement('span'); outer.className = 'w';
            var inner = document.createElement('span'); inner.textContent = part;
            inner.style.animationDelay = (n * 70) + 'ms'; n += 1;
            outer.appendChild(inner); frag.appendChild(outer);
          });
          node.replaceChild(frag, c);
        } else if (c.nodeType === 1) { wrapWords(c); }
      });
    };
    wrapWords(h1);
  }

  /* 8. A soft light follows the pointer across the opening. */
  var hero = document.querySelector('.hero');
  if (hero && !calm && window.matchMedia('(pointer: fine)').matches) {
    var raf = 0;
    hero.addEventListener('pointermove', function (e) {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        var r = hero.getBoundingClientRect();
        hero.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        hero.style.setProperty('--my', (e.clientY - r.top) + 'px');
        raf = 0;
      });
    });
  }

  /* 8b. The paper model drifts a little as the page moves, like a slow camera. */
  var model = document.querySelector('.plate .model-move');
  if (model && !calm) {
    var plate = model.closest('.plate');
    var tick = 0;
    var drift = function () {
      tick = 0;
      var r = plate.getBoundingClientRect();
      var t = Math.max(-1, Math.min(1, (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight));
      plate.style.setProperty('--drift', (t * 26).toFixed(1) + 'px');
      plate.style.setProperty('--zoom', (1.05 - Math.abs(t) * 0.05).toFixed(3));
    };
    window.addEventListener('scroll', function () { if (!tick) tick = requestAnimationFrame(drift); }, { passive: true });
    drift();
  }

  /* 9. The assistant. Answers come from the server; links are built as nodes, never as HTML. */
  var chat = document.getElementById('chat');
  var opener = document.querySelector('.chat-open');
  if (chat && opener && window.fetch) {
    var log = chat.querySelector('.chat-log');
    var form = chat.querySelector('.chat-form');
    var field = form.querySelector('input');
    var send = form.querySelector('button');
    var chips = chat.querySelector('.chat-chips');
    var history = [];
    var session = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    var busy = false;
    var show = function (open) {
      chat.hidden = !open;
      opener.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) field.focus(); else opener.focus();
    };
    var add = function (cls, text) {
      var p = document.createElement('p'); p.className = cls;
      if (cls === 'bot') {
        text.split(/(\/(?:work|services|contact|about)(?:[\/#][a-z0-9-]+)?)/g).forEach(function (part, i) {
          if (i % 2) { var a = document.createElement('a'); a.href = part; a.textContent = part; p.appendChild(a); }
          else if (part) p.appendChild(document.createTextNode(part));
        });
      } else { p.textContent = text; }
      log.appendChild(p); log.scrollTop = log.scrollHeight;
      return p;
    };
    var ask = function (text) {
      text = text.trim();
      if (!text || busy) return;
      busy = true; send.disabled = true; chips.hidden = true;
      add('me', text);
      history.push({ role: 'user', content: text });
      var wait = add('bot wait', 'Looking that up');
      fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-8), session: session, page: location.pathname }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { return (j && j.reply) || ''; })
        .catch(function () { return ''; })
        .then(function (reply) {
          log.removeChild(wait);
          if (!reply) reply = 'I could not answer just now. Please write to Abdurrahman on WhatsApp or by email, the buttons are below.';
          add('bot', reply);
          history.push({ role: 'assistant', content: reply });
          busy = false; send.disabled = false; field.focus();
        });
    };
    opener.addEventListener('click', function () { show(true); if (window.plausible) window.plausible('Chat opened'); });
    chat.querySelector('.chat-close').addEventListener('click', function () { show(false); });
    chat.addEventListener('keydown', function (e) { if (e.key === 'Escape') show(false); });
    form.addEventListener('submit', function (e) { e.preventDefault(); var t = field.value; field.value = ''; ask(t); if (window.plausible) window.plausible('Chat question'); });
    chips.addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); });
  }
})();

/* Visitor statistics: count enquiries and WhatsApp clicks as goals. */
(function () {
  var hit = function (name) { if (window.plausible) window.plausible(name); };
  var enquiry = document.querySelector('form.enquiry, form[action="/contact"]');
  if (enquiry) enquiry.addEventListener('submit', function () { hit('Enquiry sent'); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href');
    if (href.indexOf('wa.me') !== -1) hit('WhatsApp click');
    else if (href.indexOf('tel:') === 0) hit('Phone click');
    else if (href.indexOf('mailto:') === 0) hit('Email click');
  });
})();
/* Report pages that were not found, so broken links show up in the statistics. */
(function () {
  var gone = document.querySelector('[data-missing="404"]');
  if (gone && window.plausible) window.plausible('404', { props: { path: document.location.pathname } });
})();

/* Movement and new ways in: rotating line, showcase, estimate builder, process line. */
(function () {
  'use strict';
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* The line under the headline names one kind of business after another. */
  var swap = document.querySelector('.swap[data-words]');
  if (swap && !calm) {
    var words = swap.getAttribute('data-words').split('|');
    var wi = 0;
    setInterval(function () {
      if (document.hidden) return;
      swap.classList.remove('in'); swap.classList.add('out');
      setTimeout(function () {
        wi = (wi + 1) % words.length;
        swap.textContent = words[wi];
        swap.classList.remove('out'); swap.classList.add('in');
      }, 280);
    }, 2400);
  }

  /* Showcase: one project per line of business, tabs to switch, moves on by itself until touched. */
  var show = document.querySelector('[data-show]');
  if (show) {
    var tabs = Array.prototype.slice.call(show.querySelectorAll('[role="tab"]'));
    var panels = Array.prototype.slice.call(show.querySelectorAll('.show-panel'));
    var at = 0;
    var go = function (i, focus) {
      at = (i + tabs.length) % tabs.length;
      tabs.forEach(function (t, k) { t.setAttribute('aria-selected', k === at ? 'true' : 'false'); t.tabIndex = k === at ? 0 : -1; });
      panels.forEach(function (p, k) { p.classList.toggle('on', k === at); });
      var img = panels[at].querySelector('img'); if (img) img.loading = 'eager';
      if (focus) tabs[at].focus();
      if (tabs[at].scrollIntoView && show.classList.contains('touched')) tabs[at].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    show.classList.add('js');
    go(0);
    var stop = function () { show.classList.remove('auto'); show.classList.add('touched'); };
    tabs.forEach(function (t, k) {
      t.addEventListener('click', function () { stop(); go(k); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { stop(); go(at + 1, true); }
        if (e.key === 'ArrowLeft') { stop(); go(at - 1, true); }
      });
      var bar = t.querySelector('i');
      if (bar) bar.addEventListener('animationend', function () { if (show.classList.contains('auto') && k === at) go(at + 1); });
    });
    if (!calm && 'IntersectionObserver' in window) {
      show.classList.add('auto', 'hold');
      new IntersectionObserver(function (en) { show.classList.toggle('hold', !en[0].isIntersecting || show.matches(':hover')); }, { threshold: 0.35 }).observe(show);
      show.addEventListener('pointerenter', function () { show.classList.add('hold'); });
      show.addEventListener('pointerleave', function () { show.classList.remove('hold'); });
      show.addEventListener('focusin', function () { show.classList.add('hold'); });
    }
    /* The screenshot leans a little towards the pointer. */
    if (!calm && window.matchMedia('(pointer: fine)').matches) {
      panels.forEach(function (p) {
        var shot = p.querySelector('.show-shot'); if (!shot) return;
        shot.addEventListener('pointermove', function (e) {
          var r = shot.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          shot.style.transform = 'perspective(1100px) rotateY(' + (x * 5).toFixed(2) + 'deg) rotateX(' + (-y * 4).toFixed(2) + 'deg)';
        });
        shot.addEventListener('pointerleave', function () { shot.style.transform = ''; });
      });
    }
  }

  /* Estimate builder: ticks add up to a starting figure and write the enquiry. */
  var est = document.querySelector('[data-est]');
  if (est) {
    var total = est.querySelector('[data-est-total]');
    var count = est.querySelector('[data-est-count]');
    var hidden = est.querySelector('input[name="looking"]');
    var sum = est.querySelector('.est-sum');
    var shown = 0, raf = 0;
    var fmt = function (n) { return 'Rs ' + Math.round(n).toLocaleString('en-US'); };
    var update = function () {
      var picked = Array.prototype.slice.call(est.querySelectorAll('input[type="checkbox"]:checked'));
      var end = picked.reduce(function (n, i) { return n + (parseInt(i.getAttribute('data-from'), 10) || 0); }, 0);
      hidden.value = picked.map(function (i) { return i.value; }).join(', ');
      count.textContent = picked.length ? picked.length + (picked.length === 1 ? ' item' : ' items') + ' ticked. Built together they usually cost less.' : 'Nothing ticked yet.';
      sum.classList.remove('bump'); void sum.offsetWidth; sum.classList.add('bump');
      cancelAnimationFrame(raf);
      if (calm) { shown = end; total.textContent = fmt(end); return; }
      var from = shown, t0 = null;
      var step = function (t) {
        if (t0 === null) t0 = t;
        var k = Math.min((t - t0) / 450, 1);
        shown = from + (end - from) * (1 - Math.pow(1 - k, 3));
        total.textContent = fmt(shown);
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    est.addEventListener('change', update);
    est.addEventListener('submit', function (e) {
      if (!hidden.value) { e.preventDefault(); count.textContent = 'Tick at least one item first.'; return; }
      if (window.plausible) window.plausible('Estimate sent');
    });
    update();
  }

  /* The line beside numbered steps fills as the reader moves down. */
  var lines = Array.prototype.slice.call(document.querySelectorAll('.steps.long'));
  if (lines.length && !calm) {
    document.documentElement.classList.add('motion');
    var busy = false;
    var fill = function () {
      busy = false;
      lines.forEach(function (ol) {
        var r = ol.getBoundingClientRect();
        var k = (window.innerHeight * 0.62 - r.top) / Math.max(r.height, 1);
        ol.style.setProperty('--fill', Math.max(0, Math.min(1, k)).toFixed(3));
      });
    };
    window.addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(fill); } }, { passive: true });
    window.addEventListener('resize', fill);
    fill();
  }
})();

/* Finish: header that steps aside, headings that open, moving tape, flow that fills. */
(function () {
  'use strict';
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;
  var mast = document.querySelector('.mast');

  /* A reading line on every page, not only on project pages. */
  if (!document.querySelector('.progress')) {
    var bar = document.createElement('div'); bar.className = 'progress'; bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  var line = document.querySelector('.progress');
  var tape = Array.prototype.slice.call(document.querySelectorAll('.tape-row'));
  var hero = document.querySelector('.hero');
  var last = window.scrollY, busy = false;

  var frame = function () {
    busy = false;
    var y = window.scrollY;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (line) line.style.transform = 'scaleX(' + (max > 0 ? Math.min(y / max, 1) : 0) + ')';
    if (mast) {
      var down = y > last + 4, up = y < last - 4;
      if (y < 120) { mast.classList.remove('away'); document.body.classList.remove('mast-away'); }
      else if (down && !document.body.classList.contains('menu-open')) { mast.classList.add('away'); document.body.classList.add('mast-away'); }
      else if (up) { mast.classList.remove('away'); document.body.classList.remove('mast-away'); }
      mast.classList.toggle('lifted', y > 8);
    }
    if (!calm) {
      tape.forEach(function (row) { row.style.setProperty('--tx', (y * 0.35).toFixed(1)); });
      if (hero && y < window.innerHeight * 1.2) {
        hero.style.setProperty('--lag', (y * 0.07).toFixed(1));
        hero.style.setProperty('--fade', Math.min(y / (window.innerHeight * 1.1), 0.55).toFixed(3));
      }
    }
    last = y;
  };
  window.addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(frame); } }, { passive: true });
  frame();
  /* Keyboard users always get the header back. */
  if (mast) mast.addEventListener('focusin', function () { mast.classList.remove('away'); document.body.classList.remove('mast-away'); });

  /* Headings open, flow steps light up, the signature writes itself. */
  if (!calm && 'IntersectionObserver' in window) {
    root.classList.add('motion');
    var heads = Array.prototype.slice.call(document.querySelectorAll('.head h2, .page-top:not(.hero) h1, .ask h2, .sign-name'));
    heads.forEach(function (el) { el.classList.add('hx'); });
    var open = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); open.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.1 });
    heads.forEach(function (el) { open.observe(el); });
    var sweep = function () { heads = heads.filter(function (el) { if (el.getBoundingClientRect().top < window.innerHeight * 0.96) { el.classList.add('in'); return false; } return true; }); };
    setTimeout(sweep, 1400);
    window.addEventListener('scroll', function () { if (heads.length) requestAnimationFrame(sweep); }, { passive: true });

    var steps = Array.prototype.slice.call(document.querySelectorAll('.flow > li'));
    if (steps.length) {
      var reach = new IntersectionObserver(function (en) {
        en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('reached'); reach.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -35% 0px', threshold: 0 });
      steps.forEach(function (li) { reach.observe(li); });
    }
  }
})();
