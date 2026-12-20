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

  /* 4. Phone menu. */
  var toggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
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
  if (nav) nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') nav.classList.remove('open'); });
})();
