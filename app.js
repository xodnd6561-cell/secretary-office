/* 비서실 · 순대국밥 — 화면 동작 */
(function () {
  "use strict";

  var TZ = "Asia/Seoul";
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- KST helpers ---------- */
  function kstParts(d) {
    var fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    var o = {};
    fmt.formatToParts(d || new Date()).forEach(function (p) {
      if (p.type !== "literal") o[p.type] = p.value;
    });
    return {
      year: +o.year,
      month: +o.month,
      day: +o.day,
      hour: +o.hour % 24,
      minute: +o.minute,
      second: +o.second
    };
  }

  function pad(n) {
    return n < 10 ? "0" + n : "" + n;
  }

  var WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

  /* ---------- clock ---------- */
  var clockEl = document.getElementById("clock");
  var todayEl = document.getElementById("todayLabel");
  var sceneEl = document.getElementById("scene");
  var phaseLabel = document.getElementById("phaseLabel");
  var hourHand = document.getElementById("hourHand");
  var minuteHand = document.getElementById("minuteHand");
  var secondHand = document.getElementById("secondHand");

  function phaseOf(hourFloat) {
    if (hourFloat >= 5 && hourFloat < 7) return "dawn";
    if (hourFloat >= 7 && hourFloat < 16.5) return "day";
    if (hourFloat >= 16.5 && hourFloat < 19) return "sunset";
    return "night";
  }

  var PHASE_LABEL = {
    dawn: "새벽 근무",
    day: "한낮 근무",
    sunset: "노을 무렵",
    night: "야간 근무"
  };

  var lastPhase = null;
  var lastToday = null;

  function tick() {
    var t = kstParts();
    if (clockEl) clockEl.textContent = pad(t.hour) + ":" + pad(t.minute) + ":" + pad(t.second);

    if (todayEl) {
      var wd = WEEKDAYS[new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay()];
      var label = t.month + "월 " + t.day + "일 (" + wd + ")";
      if (label !== lastToday) {
        todayEl.textContent = label;
        lastToday = label;
      }
    }

    var hourFloat = t.hour + t.minute / 60;
    var phase = phaseOf(hourFloat);
    if (phase !== lastPhase) {
      lastPhase = phase;
      sceneEl.classList.remove("phase-day", "phase-dawn", "phase-sunset", "phase-night");
      sceneEl.classList.add("phase-" + phase);
      var near = t.hour + ":" + pad(t.minute);
      if (phaseLabel) phaseLabel.textContent = PHASE_LABEL[phase] + " · " + near;
    }

    if (hourHand) {
      var hd = (t.hour % 12) * 30 + t.minute * 0.5;
      var md = t.minute * 6 + t.second * 0.1;
      var sd = t.second * 6;
      hourHand.setAttribute("transform", "rotate(" + hd + " 936 446)");
      minuteHand.setAttribute("transform", "rotate(" + md + " 936 446)");
      secondHand.setAttribute("transform", "rotate(" + sd + " 936 446)");
    }
  }

  tick();
  setInterval(tick, 1000);

  /* ---------- data ---------- */
  function pickData() {
    if (window.SECRETARY_DATA && window.SECRETARY_DATA.tasks) {
      return Promise.resolve(window.SECRETARY_DATA);
    }
    return fetch("data.json", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("data.json " + r.status);
        return r.json();
      })
      .catch(function () {
        return null;
      });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /* ---------- next run ---------- */
  function dayMs(d) {
    return Date.UTC(d.year, d.month - 1, d.day);
  }

  function nextDaily(times) {
    var now = kstParts();
    var nowMin = now.hour * 60 + now.minute;
    var sorted = times
      .map(function (s) {
        var p = s.split(":");
        return { s: s, m: +p[0] * 60 + +p[1] };
      })
      .sort(function (a, b) {
        return a.m - b.m;
      });
    for (var i = 0; i < sorted.length; i++) {
      if (sorted[i].m > nowMin) {
        var d = new Date(Date.UTC(now.year, now.month - 1, now.day, 0, sorted[i].m));
        return { ms: d.getTime() - 0, label: absLabel(now, sorted[i].m) };
      }
    }
    var first = sorted[0];
    var tomorrow = new Date(dayMs(now) + 86400000);
    return {
      ms: tomorrow.getTime() + first.m * 60000,
      label: absLabel(
        {
          year: tomorrow.getUTCFullYear(),
          month: tomorrow.getUTCMonth() + 1,
          day: tomorrow.getUTCDate()
        },
        first.m
      )
    };
  }

  function absLabel(p, minutesOfDay) {
    var m = minutesOfDay;
    return p.month + "/" + p.day + " " + pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  }

  function relLabel(targetMs) {
    var diff = targetMs - Date.now();
    if (diff <= 0) return "곧 실행";
    var min = Math.round(diff / 60000);
    if (min < 60) return min + "분 후";
    var hr = Math.round(min / 60);
    if (hr < 24) return hr + "시간 후";
    return Math.round(hr / 24) + "일 후";
  }

  function nextRunOf(item) {
    var now = kstParts();
    if (item.next) {
      var t = new Date(item.next);
      if (!isNaN(t.getTime()) && t.getTime() > Date.now()) {
        return { ms: t.getTime(), label: absLabelFromDate(t) };
      }
    }
    if (item.schedule && item.schedule.type === "daily") return nextDaily(item.schedule.times);
    if (item.schedule && item.schedule.type === "interval") {
      var ms = Date.now() + item.schedule.hours * 3600000;
      return { ms: ms, label: absLabelFromDate(new Date(ms)) };
    }
    return null;
  }

  function absLabelFromDate(d) {
    var p = kstParts(d);
    return p.month + "/" + p.day + " " + pad(p.hour) + ":" + pad(p.minute);
  }

  /* ---------- render ---------- */
  function renderTasks(data) {
    var list = document.getElementById("taskList");
    if (!list) return;
    list.innerHTML = "";
    data.tasks.forEach(function (t) {
      var li = el("li", "task" + (t.state === "running" ? " is-running" : ""));
      li.appendChild(el("span", "task-time", t.time));
      li.appendChild(el("span", "task-icon", t.icon || "•"));

      var body = el("div", "task-body");
      var title = el("p", "task-title", t.title);
      body.appendChild(title);
      body.appendChild(el("p", "task-detail", t.detail));
      if (t.tag) body.appendChild(el("span", "task-tag", "#" + t.tag));
      li.appendChild(body);

      li.appendChild(
        el("span", "task-state", t.state === "running" ? "진행 중" : "완료")
      );
      list.appendChild(li);
    });
  }

  function renderAutomations(data) {
    var list = document.getElementById("autoList");
    if (!list) return;
    list.innerHTML = "";
    data.automations.forEach(function (a) {
      var li = el("li", "auto");
      li.appendChild(el("span", "auto-icon", a.icon || "•"));

      var body = el("div");
      body.appendChild(el("p", "auto-name", a.name));
      if (a.desc) body.appendChild(el("p", "auto-detail", a.desc));

      var meta = el("div", "auto-meta");
      meta.appendChild(el("span", "auto-sched", a.schedText || a.scheduleText || "정기"));
      var next = nextRunOf(a);
      var nextEl = el("span", "auto-next", next ? "다음 " + next.label + " · " + relLabel(next.ms) : "예약 없음");
      nextEl.dataset.ms = next ? next.ms : "";
      meta.appendChild(nextEl);
      body.appendChild(meta);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  function refreshNext() {
    var nodes = document.querySelectorAll(".auto-next");
    for (var i = 0; i < nodes.length; i++) {
      var ms = +nodes[i].dataset.ms;
      if (!ms) continue;
      var label = nodes[i].textContent.split(" · ")[0].replace("다음 ", "");
      nodes[i].textContent = "다음 " + label + " · " + relLabel(ms);
    }
  }

  function renderStats(data) {
    var done = data.tasks.filter(function (t) {
      return t.state !== "running";
    }).length;
    var running = data.tasks.filter(function (t) {
      return t.state === "running";
    }).length;
    var set = function (id, v) {
      var n = document.getElementById(id);
      if (n) n.textContent = v;
    };
    set("statDone", done);
    set("statRunning", running);
    set("statAuto", data.automations.length);

    var up = data.updated ? new Date(data.updated) : null;
    var upLabel = "—";
    if (up && !isNaN(up.getTime())) {
      var p = kstParts(up);
      upLabel = pad(p.hour) + ":" + pad(p.minute);
      var full = p.month + "월 " + p.day + "일 " + upLabel;
      var foot = document.getElementById("footUpdated");
      if (foot) foot.textContent = full;
    }
    set("statUpdated", upLabel);

    var sub = document.getElementById("todaySub");
    if (sub) sub.textContent = data.dateLabel || "";
  }

  /* ---------- poses (SVG attribute transforms) ---------- */
  var POSE = { armR: 0, armL: 0, mugDown: 1, memoIn: 0 };
  var poseRaf = null;

  function applyPose() {
    var armR = document.getElementById("armR");
    var armL = document.getElementById("armL");
    var mug = document.getElementById("mug");
    var memo = document.getElementById("memoPaper");

    if (armR) armR.setAttribute("transform", "rotate(" + (POSE.armR * 70).toFixed(2) + " 278 196)");
    if (armL) armL.setAttribute("transform", "rotate(" + (POSE.armL * -16).toFixed(2) + " 24 196)");
    if (mug) {
      var d = 1 - POSE.mugDown;
      mug.setAttribute(
        "transform",
        "translate(" + (-176 * d).toFixed(1) + " " + (-168 * d).toFixed(1) + ") rotate(" + (-14 * d).toFixed(1) + " 760 460)"
      );
    }
    if (memo) {
      var p = POSE.memoIn;
      memo.setAttribute("opacity", p.toFixed(3));
      memo.setAttribute(
        "transform",
        "translate(150 240) scale(" + (0.9 + 0.1 * p).toFixed(3) + ") translate(0 " + (30 * (1 - p)).toFixed(1) + ") translate(-150 -240)"
      );
    }
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
  }

  function poseTo(target, dur) {
    var from = { armR: POSE.armR, armL: POSE.armL, mugDown: POSE.mugDown, memoIn: POSE.memoIn };
    var keys = Object.keys(target);

    if (reduceMotion) {
      keys.forEach(function (k) { POSE[k] = target[k]; });
      applyPose();
      return;
    }

    if (poseRaf) cancelAnimationFrame(poseRaf);
    var t0 = null;
    function frame(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      var e = easeInOut(k);
      keys.forEach(function (key) {
        POSE[key] = from[key] + (target[key] - from[key]) * e;
      });
      applyPose();
      if (k < 1) poseRaf = requestAnimationFrame(frame);
    }
    poseRaf = requestAnimationFrame(frame);
  }

  applyPose();

  /* ---------- speech bubble ---------- */
  var bubbleText = document.getElementById("bubbleText");
  var bubbleTime = document.getElementById("bubbleTime");
  var bubbles = [
    "업무 현황판 정리하고 있어.",
    "다음 일정이랑 할 일 순서 맞추는 중.",
    "오늘 기록 마무리하고 있어."
  ];
  var bubbleIdx = 0;

  function say(text) {
    if (!bubbleText) return;
    bubbleText.style.opacity = "0";
    setTimeout(function () {
      bubbleText.textContent = text;
      bubbleText.style.opacity = "1";
      if (bubbleTime) {
        var p = kstParts();
        bubbleTime.textContent = pad(p.hour) + ":" + pad(p.minute);
      }
    }, 180);
  }
  if (bubbleText) bubbleText.style.transition = "opacity .18s ease";

  function runIdleCycle() {
    if (reduceMotion) return;
    var states = [
      { pose: { armR: 0, armL: 0, mugDown: 1, memoIn: 0 }, ms: 11000, say: null },
      { pose: { armL: 1, memoIn: 1 }, ms: 5400, say: "메모 확인 중 — 다음에 할 일 정리." },
      { pose: { armR: 1, mugDown: 0 }, ms: 4800, say: "커피 한 모금. 잠깐 쉬는 중 ☕" }
    ];
    var i = 0;
    var loop = function () {
      var s = states[i % states.length];
      poseTo(s.pose, 650);
      if (s.say) {
        say(s.say);
      } else {
        var pool = (window.__bubbles && window.__bubbles.length ? window.__bubbles : bubbles);
        say(pool[bubbleIdx % pool.length]);
        bubbleIdx++;
      }
      i++;
      setTimeout(loop, s.ms);
    };
    setTimeout(loop, 2200);
  }

  /* ---------- boot ---------- */
  pickData().then(function (data) {
    if (!data) return;
    if (data.bubbles) window.__bubbles = data.bubbles;
    renderTasks(data);
    renderAutomations(data);
    renderStats(data);
    setInterval(refreshNext, 30000);
    runIdleCycle();
  });
})();
