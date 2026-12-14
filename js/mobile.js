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

  // услуги: слайд закреплён, карточки перелистываются, когда шаг прокрутки пересекает середину экрана;
  // последний шаг — плавный уход слайда
  var cards = $$('.svc');
  var stage = $('.services__stage');
  function placeCard(card, d) {
    var ad = Math.abs(d), sg = d > 0 ? 1 : d < 0 ? -1 : 0;
    card.style.setProperty('--x', sg * (Math.min(ad, 1) * 0.78 + Math.max(ad - 1, 0) * 0.34));
    card.style.setProperty('--ry', -Math.max(-1, Math.min(1, d)) * 48);
    card.style.setProperty('--z', -Math.min(ad, 2.5) * 190);
    card.style.setProperty('--o', Math.max(0, 1 - Math.max(ad - 0.6, 0) * 0.45));
    card.style.setProperty('--glow', Math.max(0, 1 - ad));
    card.style.zIndex = 10 - ad;
  }
  function showStep(k) {
    var c = Math.min(k, cards.length - 1);
    cards.forEach(function (card, i) { placeCard(card, i - c); });
    if (stage) stage.classList.toggle('is-exit', k >= cards.length);
  }
  showStep(0);
  $$('.services__steps i').forEach(function (step, k) {
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) showStep(k);
    }, { rootMargin: '-50% 0px -50% 0px' }).observe(step);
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
