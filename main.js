// スクロールに合わせて、背景の連番画像（Backrooms の Level 0 → 1 → 2 → 37 を歩く映像）をコマ送りする。
// 映像は会場とは無関係のイメージ（scripts/blender/web_backrooms.py）。コマ数と Level の区切りは data/walk.js。
(function () {
  "use strict";
  var D = window.WALK;
  var N = D.count;
  var canvas = document.getElementById("bg");
  var ctx = canvas.getContext("2d");
  var scroller = document.getElementById("scroller");
  var shade = document.getElementById("shade");
  var hudTime = document.getElementById("hudTime");
  var hudBar = document.getElementById("hudBar");
  var hudEl = document.querySelector(".hud");
  var hudLevel = document.getElementById("hudLevel"), hudNote = document.getElementById("hudNote");
  var shownLevel = -1;
  function levelAt(i) {
    for (var k = 0; k < D.levels.length; k++) if (i <= D.levels[k].end) return k;
    return D.levels.length - 1;
  }
  var loaderText = document.getElementById("loaderText");
  var imgs = new Array(N), loaded = new Array(N), nLoaded = 0;
  var PX = 40, walkH = 0;              // 1 コマ分のスクロール量（画面の高さに合わせて決め直す）

  // 画面の形で背景を選ぶ: 縦長（スマホ）は縦長の映像 m_###、横長（PC・タブレット横）は横長の b_###。
  // 端末の種類ではなく実際の画面の形で決めるので、スマホを横にしたときなども合う。回転したら選び直す
  function pickSet() { return D.frames_m && window.innerHeight > window.innerWidth * 1.05 ? "m" : "b"; }
  var set = pickSet(), gen = 0;
  // 背景は PER コマずつ縦に並べた 1 枚の画像（シート）で配っている。シート k にはコマ k*PER 〜 k*PER+PER-1 が上から入っている
  var PER = D.per || 1, NS = Math.ceil(N / PER);
  function src(k) { return (set === "m" ? D.frames_m : D.frames).replace("{n}", ("0" + k).slice(-2)); }

  // ---- 画像の読み込み: 粗い間隔から順に（すぐ動かせるように）
  var order = [], seen = {};
  [4, 2, 1].forEach(function (s) {
    for (var k = 0; k < NS; k += s) if (!seen[k]) { seen[k] = 1; order.push(k); }
  });
  var inFlight = 0, qi = 0;
  function pump() {
    while (inFlight < 6 && qi < order.length) {
      (function (k, g) {
        var im = new Image();
        im.decoding = "async";
        im.onload = function () {
          if (g !== gen) return;      // 選び直す前の読み込み
          for (var i = k * PER; i < Math.min(N, k * PER + PER); i++) { loaded[i] = true; imgs[i] = im; nLoaded++; }
          inFlight--;
          loaderText.textContent = "LOADING " + Math.round(nLoaded / N * 100) + "%";
          if (nLoaded === N) document.getElementById("loader").classList.add("done");
          dirty = true;
          pump();
        };
        im.onerror = function () { if (g === gen) { inFlight--; pump(); } };
        im.src = src(k);
        inFlight++;
      })(order[qi++], gen);
    }
  }
  function nearest(i) {
    i = Math.max(0, Math.min(N - 1, i));
    if (loaded[i]) return i;
    for (var d = 1; d < N; d++) {
      if (i - d >= 0 && loaded[i - d]) return i - d;
      if (i + d < N && loaded[i + d]) return i + d;
    }
    return -1;
  }

  // ---- 配置: Level ごとの情報パネルは画面に固定し、スクロールでは動かさない。
  //      その Level を歩いている間だけ表示し、Level の切れ目の暗転と一緒に消え、次の Level に入ってから出る（tick で切り替え）。
  //      2026-12-11 ユーザー指示「上にフェードアウトではなく、Level がフェードアウトするタイミングで消えるように」
  var lvBlocks = [].slice.call(document.querySelectorAll("[data-level]"));
  var hero = document.querySelector(".hero");
  var firstTail = document.querySelector(".tail");
  var spacer = document.createElement("div");
  scroller.insertBefore(spacer, firstTail);
  var FADE = 3;          // 切れ目の前後何コマで消すか（暗転とノイズが出る範囲と同じ）
  function layout() {
    var vh = window.innerHeight;
    walkH = Math.round(vh * 1.5 * D.levels.length);   // 1 Level あたり画面 1.5 枚分
    PX = walkH / (N - 1);
    spacer.style.height = (walkH + vh * 0.35) + "px";
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(vh * dpr);
    dirty = true;
  }

  // ---- 描画
  var cur = 0, target = 0, dirty = true, lastDrawn = -1;
  function onScroll() {
    target = Math.max(0, Math.min(N - 1, window.scrollY / PX));
    // 歩き終わったら背景を暗くして、案内を読みやすくする
    // 歩き終わる少し前から暗くしはじめ、最後は真っ黒にする（2026-12-11 ユーザー指示）
    var vh = window.innerHeight;
    var over = (window.scrollY - (walkH - vh * 0.25)) / (vh * 0.7);
    shade.style.opacity = Math.max(0, Math.min(1, over));
    // 真っ黒になったら左下の REC / Level 表示も消す（案内と重ならないように）
    hudEl.style.opacity = over > 0.5 ? 0 : 1;
  }
  function draw(i) {
    // 縦長の画面（スマホ）でも、ぼかしは使わず画面いっぱいに表示する（左右は切れる）。2026-12-11 ユーザー指示
    var im = imgs[i];
    var rows = Math.min(PER, N - Math.floor(i / PER) * PER);      // このシートに入っているコマ数
    var cw = canvas.width, ch = canvas.height, iw = im.naturalWidth, ih = im.naturalHeight / rows;
    var cover = Math.max(cw / iw, ch / ih);
    ctx.drawImage(im, 0, (i % PER) * ih, iw, ih, (cw - iw * cover) / 2, (ch - ih * cover) / 2, iw * cover, ih * cover);
  }

  // Level の切れ目: 暗転とノイズ（「すり抜けて」別の Level に落ちる感じ）
  function glitch(i) {
    var k = 99;
    D.levels.forEach(function (l, n) {
      if (n > 0) k = Math.min(k, Math.abs(i - l.start + 0.5) - 0.5);
    });
    if (k > 3) return;
    var a = 1 - k / 4, cw = canvas.width, ch = canvas.height;
    for (var s = 0; s < 7; s++) {
      var y = Math.random() * ch, h = ch * (0.01 + Math.random() * 0.06);
      ctx.drawImage(canvas, 0, y, cw, h, (Math.random() - 0.5) * cw * 0.08 * a, y, cw, h);
    }
    ctx.fillStyle = "rgba(0,0,0," + (a * 0.85) + ")";
    ctx.fillRect(0, 0, cw, ch);
  }
  var t0 = Date.now();
  function tick() {
    cur += (target - cur) * 0.12;
    if (Math.abs(target - cur) < 0.01) cur = target;
    var i = nearest(Math.round(cur));
    if (i >= 0 && (i !== lastDrawn || dirty)) { draw(i); glitch(i); lastDrawn = i; dirty = false; }
    var lv = levelAt(Math.round(cur));
    if (lv !== shownLevel) {
      shownLevel = lv;
      hudLevel.textContent = D.levels[lv].name;
      hudNote.textContent = D.levels[lv].note;
      hudLevel.classList.remove("glitch"); void hudLevel.offsetWidth; hudLevel.classList.add("glitch");
    }
    // 情報パネル: 今の Level のものだけ、切れ目の暗転の前後は消す。最初は題名が去ってから、最後は案内が来る前に消す
    var f = Math.round(cur), y = window.scrollY, vh = window.innerHeight;
    lvBlocks.forEach(function (b) {
      var k = Number(b.dataset.level), l = D.levels[k];
      var on = f >= l.start + (k > 0 ? FADE + 1 : 0) && f <= l.end - (k < D.levels.length - 1 ? FADE : -99);
      if (k === 0) on = on && y > vh * 0.45;
      if (k === D.levels.length - 1) on = on && y < walkH - vh * 0.4;
      if (b.classList.contains("on") !== on) b.classList.toggle("on", on);
    });
    hudBar.style.width = (cur / (N - 1) * 100) + "%";
    var s = Math.floor((Date.now() - t0) / 1000);
    hudTime.textContent = ("0" + Math.floor(s / 3600)).slice(-2) + ":" + ("0" + Math.floor(s / 60) % 60).slice(-2) + ":" + ("0" + s % 60).slice(-2);
    requestAnimationFrame(tick);
  }

  // ---- パネルのふわっと表示
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target.classList.toggle("show", e.isIntersecting); });
  }, { rootMargin: "-6% 0px -6% 0px" });
  document.querySelectorAll(".block:not(.lv)").forEach(function (b) { io.observe(b); });

  // ---- メニュー（右上のボタンで開閉。項目を押したら閉じてから、その場所までなめらかに移動）
  var menu = document.getElementById("menu"), menuBtn = document.getElementById("menuBtn");
  function isOpen() { return menu.classList.contains("open"); }
  function setMenu(open) {
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    menu.setAttribute("aria-hidden", open ? "false" : "true");
    menuBtn.querySelector(".menu-label").textContent = open ? "CLOSE" : "MENU";
    document.body.classList.toggle("menu-open", open);
    menu.classList.toggle("open", open);
    if (open) setTimeout(function () { menu.querySelector(".menu-nav a").focus({ preventScroll: true }); }, 50);
  }
  menuBtn.addEventListener("click", function () { setMenu(!isOpen()); });
  menu.addEventListener("click", function (e) {
    var a = e.target.closest(".menu-nav a");
    if (a) {
      e.preventDefault();
      setMenu(false);
      var t = document.querySelector(a.getAttribute("href"));
      setTimeout(function () {
        if (t.dataset.level) {    // 固定のパネル → その Level を歩いているあたりまで移動
          var l = D.levels[Number(t.dataset.level)];
          window.scrollTo({ top: (l.start + (l.end - l.start) * 0.5) * PX, behavior: "smooth" });
        } else t.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 250);
    } else if (e.target.hasAttribute("data-close")) setMenu(false);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen()) { setMenu(false); menuBtn.focus(); } });

  // ---- チケット（販売サイトが決まるまでは移動せず「準備中」と出す）
  var toast = document.getElementById("toast"), toastTimer = 0;
  document.querySelectorAll("[data-soon]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      toast.textContent = "チケット販売サイトは準備中です";
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 2200);
    });
  });

  window.addEventListener("scroll", onScroll, { passive: true });
  // ---- 最後の画面: 半分以上見えたら BACKROOMS の文字を浮かべ、上のロゴ・メニューを消す。戻ると元に戻る
  var finale = document.getElementById("finale");
  if (finale && "IntersectionObserver" in window) {
    var finaleObs = new IntersectionObserver(function (es) {
      var on = es[0].intersectionRatio >= 0.4;
      finale.classList.toggle("on", on);
      document.body.classList.toggle("at-end", on);
    }, { threshold: [0, 0.4, 0.7, 1] });
    finaleObs.observe(finale);
  }

  window.addEventListener("resize", function () {
    if (pickSet() !== set) {      // 縦横が変わった → もう一方の映像を読み直す（今の画像は読み終わるまで表示に使う）
      set = pickSet(); gen++;     // 新しい画像がそろうまでは、画面に残っている絵がそのまま見える
      imgs = new Array(N); loaded = new Array(N); nLoaded = 0; inFlight = 0; qi = 0;
      document.getElementById("loader").classList.remove("done");
      pump();
    }
    layout(); onScroll();
  });
  pump();
  layout();
  onScroll();
  cur = target;
  requestAnimationFrame(tick);
})();
