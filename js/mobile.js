/* =========================================================
   LEVN edit — лёгкая версия для телефонов и планшетов (html.no-3d)
   Без библиотек и без обработчиков прокрутки: всё через IntersectionObserver
   и CSS-переходы. Прокрутка — родная, плавный переход к якорям — CSS scroll-behavior.
   ========================================================= */
(function () {
  'use strict';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  // заставка-отсчёт на телефоне не нужна
  var loader = $('.loader');
  if (loader) loader.remove();

  if (!('IntersectionObserver' in window)) {
    $$('.m-reveal').forEach(function (el) { el.classList.add('is-in'); });
    return;
  }

  // шапка: фон появляется, когда первый экран ушёл вверх
  var nav = $('.nav');
  var hero = $('#hero');
  if (nav && hero) {
    new IntersectionObserver(function (entries) {
      nav.classList.toggle('is-scrolled', !entries[0].isIntersecting);
      // фон чуть темнеет после первого экрана
      document.body.classList.toggle('is-scrolled', !entries[0].isIntersecting);
    }, { rootMargin: '-40% 0px 0px 0px' }).observe(hero);
  }

  // тёмная тема, пока блок «Работы» пересекает середину экрана
  var works = $('#works');
  if (works) {
    new IntersectionObserver(function (entries) {
      document.body.classList.toggle('is-dark', entries[0].isIntersecting);
    }, { rootMargin: '-50% 0px -50% 0px' }).observe(works);
  }

  // появление блоков — один раз, CSS-переходом (opacity/transform на видеокарте)
  var targets = $$('.title, .contact__title, .reel__frame, .about__text, .about__facts > div, .works__list li, .contact__mail, .contact__links li');
  targets.forEach(function (el) { el.classList.add('m-reveal'); });
  var revealer = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      revealer.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  targets.forEach(function (el) { revealer.observe(el); });

  // услуги: слайд закреплён и затемнён, колесо карточек поворачивается, когда шаг прокрутки пересекает
  // середину экрана; последний шаг — плавный уход слайда
  var sec = $('#services');
  var stage = $('.services__stage');
  var dim = $('.services__dim');
  var cards = $$('.svc');
  var lights = $$('.services__lights i');
  var M = cards.length;
  var N = $$('.svc:not(.is-deco)').length;
  var STEP = 360 / M;
  function placeBlade(card, d, isService) {
    var ad = Math.abs(d), sg = d > 0 ? 1 : d < 0 ? -1 : 0;
    card.style.setProperty('--a', d * STEP);
    card.style.setProperty('--ry', sg * Math.max(28, Math.min(ad, 1) * 62 - Math.max(ad - 1, 0) * 8));
    card.style.setProperty('--glow', isService ? Math.max(0, 1 - ad) : 0);
    card.style.zIndex = 100 - Math.round(ad * 4);
  }
  var inView = false, step = 0;
  function render() {
    var c = Math.min(step, N - 1);
    cards.forEach(function (card, i) {
      var d = (((i - c) % M) + M) % M;
      if (d > M / 2) d -= M;
      placeBlade(card, d, i < N);
    });
    lights.forEach(function (l, i) { l.style.opacity = i === c ? 1 : 0; });
    var exit = step >= N;
    if (stage) stage.classList.toggle('is-exit', exit);
    if (dim) dim.style.opacity = inView && !exit ? 1 : 0;
  }
  render();
  if (sec) new IntersectionObserver(function (entries) {
    inView = entries[0].isIntersecting;
    render();
  }, { rootMargin: '-30% 0px -30% 0px' }).observe(sec);
  $$('.services__steps i').forEach(function (el, k) {
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { step = k; render(); }
    }, { rootMargin: '-50% 0px -50% 0px' }).observe(el);
  });

  // заглушки ссылок работ не прыгают наверх
  $$('.works__list a[href="#"], .contact__links a[href="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); });
  });

  // шоурил
  var frame = $('.reel__frame');
  var btn = $('.reel__play');
  if (frame && btn) {
    btn.addEventListener('click', function () {
      var src = frame.getAttribute('data-src');
      if (!src) return;
      var v = document.createElement('video');
      v.src = src; v.controls = true; v.playsInline = true; v.autoplay = true;
      $('.reel__screen', frame).appendChild(v);
      btn.remove();
    });
  }
})();
