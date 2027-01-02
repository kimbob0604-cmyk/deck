// 관제실 화면. 무대는 구운 조각(배경, 캐릭터 프레임 묶음, 물건 층)을 실제 상태에 맞춰 겹쳐 그린다.
// 자료는 /api/stream 으로 바뀔 때만 오고, 조작은 /api/act 로 보낸다(화면이 받은 열쇠를 붙임).
// 잠긴 판(away.py 가 올린 사이트)에서는 snap.js 가 풀어 준 자료를 쓰고 보기만 된다.
const $ = (s) => document.querySelector(s);
const el = (t, c, h) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (h != null) e.innerHTML = h;
  return e;
};
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
const FPS = { idle: 4, ghost: 3, fail: 6, work: 12, wait: 12 }, V = Date.now();
const SNAP = window.DECK_SNAP || null; // 잠긴 판에서 연 화면
const SF = (f) => SNAP ? SNAP.url(f) : "stage/" + f + "?v=" + V; // 무대 그림 주소
const KIND = { wait: "나를 기다림", fail: "실패", asked: "물어봄", note: "보고" },
  SRC = {
    session: "세션",
    order: "바깥 발주",
    job: "예약 작업",
    cloud: "클라우드",
    site: "사이트",
    orca: "Orca",
    deck: "내 발주",
  };
const WHERE = { mac: "맥", cloud: "클라우드", orca: "Orca", app: "Claude 앱" },
  SRANK = { fail: 0, run: 1, ok: 2, off: 3 };
const schedOn = () => D.sched.filter((x) => x.on);
const ST_KO = { wait: "나를 기다림", work: "일하는 중", asked: "물어봄", idle: "쉼", ended: "끝남", fail: "실패" };
let ST = null, D = null, K = 1, tab = "inbox", sig = {}, hit = null, layer = {};
const world = $("#world"),
  labels = $("#labels"),
  chars = {},
  halos = {},
  slots = { lap: new Map(), clock: new Map(), order: new Map() },
  assign = { lap: new Map(), clock: new Map(), order: new Map() };

const ORDER = { lap: [3, 7, 11, 15, 19, 2, 6, 10, 14, 18, 1, 5, 9, 13, 17, 0, 4, 8, 12, 16] }; // 노트북은 오른쪽 줄부터 채운다(그록봇 유리 덮개에 가리지 않게)
const ago = (t) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - sec(t)) / 60));
  return m < 1 ? "방금" : m < 60 ? m + "분 전" : Math.round(m / 60) + "시간 전";
};
const left = (t) => {
  const m = Math.max(0, Math.round((sec(t) - Date.now() / 1000) / 60));
  return m < 60 ? m + "분" : m < 2880 ? Math.round(m / 60) + "시간" : Math.round(m / 1440) + "일";
};
const sec = (v) => (v > 1e12 ? v / 1000 : v);
function age(v) {
  if (!v) return "";
  const s = Math.max(0, D.now - sec(v));
  return s < 90
    ? "방금"
    : s < 5400
    ? Math.round(s / 60) + "분째"
    : s < 129600
    ? Math.round(s / 3600) + "시간째"
    : Math.round(s / 86400) + "일째";
}
function when(v) {
  if (!v) return "";
  const d = new Date(sec(v) * 1000),
    p = (n) => String(n).padStart(2, "0"),
    t = p(d.getHours()) + ":" + p(d.getMinutes());
  return d.toDateString() === new Date().toDateString() ? t : (d.getMonth() + 1) + "/" + d.getDate() + " " + t;
}
function toast(msg, bad) {
  const t = el("div", "", esc(msg));
  t.style.cssText =
    `position:fixed;left:50%;bottom:calc(26px + var(--dock, 0px));transform:translateX(-50%);background:${
      bad ? "#C4301F" : "#15181D"
    };color:#fff;padding:9px 16px;border-radius:10px;font-size:13px;z-index:60;max-width:calc(100vw - 24px);box-shadow:0 8px 30px rgba(0,0,0,.25)`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
async function act(body) {
  if (SNAP) { // 잠긴 판: 연결한 기기면 명령을 잠가 맥으로 보낸다
    if (!SNAP.send) return toast("이 기기는 보기 전용. 아래 '명령 열기'에 연결 코드 넣기", true);
    toast("맥으로 보내는 중");
    const j = await SNAP.send(body);
    toast((j.act ? j.act + ": " : "") + (j.result || (j.ok ? "끝" : "실패")), j.ok === false);
    if (j.ok !== false) SNAP.soon();
    return j;
  }
  try {
    const r = await fetch("/api/act", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Deck-Token": D.token },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    toast((j.act ? j.act + ": " : "") + (j.result || (j.ok ? "끝" : "실패")), j.ok === false);
    return j;
  } catch (e) {
    toast("서버에 닿지 않음", true);
  }
}
function arm(btn, go) { // 되돌리기 어려운 조작은 두 번 눌러야 나간다
  if (btn.classList.contains("arm")) {
    btn.classList.remove("arm");
    btn.textContent = btn.dataset.label;
    return go();
  }
  btn.dataset.label = btn.textContent;
  btn.classList.add("arm");
  btn.textContent = "한 번 더 누르면 실행";
  setTimeout(() => {
    if (btn.isConnected && btn.classList.contains("arm")) {
      btn.classList.remove("arm");
      btn.textContent = btn.dataset.label;
    }
  }, 4000);
}

// ---- 무대
async function init() {
  ST = SNAP ? SNAP.stage : await (await fetch("stage/stage.json?v=" + V)).json();
  const img = el("img", "plate");
  img.src = SF("plate.webp");
  img.alt = "";
  world.appendChild(img);
  for (const k of ["back", "glow", "cast", "fore"]) {
    layer[k] = el("div", "layer");
    layer[k].style.cssText = "left:0;top:0;width:100%;height:100%;pointer-events:none";
    world.appendChild(layer[k]);
  }
  for (const [name, c] of Object.entries(ST.cast)) {
    const a = ST.anchors[name], h = el("div", "halo");
    h.style.cssText = `position:absolute;left:${a[0]}px;top:${a[1] - 150}px`;
    layer.glow.appendChild(h);
    halos[name] = h;
    const e = el("div", "char", '<i></i><i class="old"></i>');
    e.style.cssText = `position:absolute;pointer-events:auto;left:${c.rect[0]}px;top:${
      c.rect[1]
    }px;width:${c.fw}px;height:${c.fh}px`;
    e.dataset.name = name;
    layer.cast.appendChild(e);
    chars[name] = { e, a: e.children[0], b: e.children[1], st: null, pos: "", off: Object.keys(chars).length * 0.37 };
    for (const st of Object.values(c.sheets)) new Image().src = SF(st);
  }
  for (const key of ["desk", "front"]) {
    const L = ST.layers[key];
    if (!L) continue;
    const p = el("div", "piece");
    p.style.cssText = `position:absolute;left:${L.rect[0]}px;top:${L.rect[1]}px;width:${
      L.rect[2] - L.rect[0]
    }px;height:${L.rect[3] - L.rect[1]}px`;
    layer.fore.appendChild(p);
    layer[key] = p;
  }
  if (layer.front) layer.front.style.backgroundImage = `url(${SF(ST.layers.front.files["0"])})`;
  if (ST.layers.desk) {
    const r = ST.layers.desk.rect, g = el("div", "ring");
    g.style.cssText = `position:absolute;left:${r[0] + (r[2] - r[0]) * 0.8}px;top:${r[1] + (r[3] - r[1]) * 0.42}px`;
    layer.fore.appendChild(g);
    layer.ring = g;
  }
  const fit = () => {
    K = $("#stage").clientWidth / ST.w;
    world.style.transform = `scale(${K})`;
    if (D) tags();
  };
  new ResizeObserver(fit).observe($("#stage"));
  fit();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  setInterval(() => { // 캐릭터 프레임 넘기기. 화면이 가려지면 쉰다
    if (document.hidden) return;
    const t = performance.now() / 1000;
    for (const [name, ch] of Object.entries(chars)) {
      const c = ST.cast[name],
        n = c.states[ch.st] || 1,
        f = still ? 0 : Math.floor((t + ch.off) * FPS[ch.st]) % n,
        pos = `-${(f % c.cols) * c.fw}px -${Math.floor(f / c.cols) * c.fh}px`;
      if (pos !== ch.pos) {
        ch.pos = pos;
        ch.a.style.backgroundPosition = pos;
      }
    }
  }, 1000 / 12);
  world.addEventListener("click", (e) => {
    const c = e.target.closest(".char"), s = e.target.closest(".slot");
    if (c) pick(D.cast.find((x) => x.id === c.dataset.name));
    else if (s) pickSlot(s.dataset.kind, s.dataset.id);
  });
}
function setChar(name, st) {
  const ch = chars[name], c = ST.cast[name];
  if (!ch) return;
  if (!c.sheets[st]) st = c.sheets.idle ? "idle" : Object.keys(c.sheets)[0];
  if (ch.st === st) return;
  if (ch.st) {
    ch.b.style.backgroundImage = ch.a.style.backgroundImage;
    ch.b.style.backgroundPosition = ch.a.style.backgroundPosition;
    ch.b.classList.remove("old");
    void ch.b.offsetWidth;
    ch.b.classList.add("old");
  }
  ch.st = st;
  ch.pos = "";
  ch.a.style.backgroundImage = `url(${SF(c.sheets[st])})`;
  halos[name].className = "halo " + st;
}
function sync(kind, items) {
  const L = ST.layers[kind];
  if (!L) return;
  const map = slots[kind], asg = assign[kind], live = new Set(items.map((i) => i.id));
  for (const [id, e] of map) {
    if (!live.has(id)) {
      e.remove();
      map.delete(id);
      asg.delete(id);
    }
  }
  const used = new Set(asg.values());
  for (const it of items) {
    let i = asg.get(it.id);
    if (i == null) {
      const ord = ORDER[kind] || L.slots.map((_, n) => n);
      i = ord.find((n) => !used.has(n));
      if (i == null) continue;
      asg.set(it.id, i);
      used.add(i);
    }
    let e = map.get(it.id);
    if (!e) {
      const s = L.slots[i];
      e = el("div", "slot " + kind);
      e.style.cssText = `position:absolute;pointer-events:auto;left:${s[0]}px;top:${s[1]}px;width:${
        s[2] - s[0]
      }px;height:${s[3] - s[1]}px;background-position:${L.rect[0] - s[0]}px ${L.rect[1] - s[1]}px`;
      e.dataset.id = it.id;
      e.dataset.kind = kind;
      layer.back.appendChild(e);
      map.set(it.id, e);
    }
    if (e.dataset.st !== it.st) {
      e.dataset.st = it.st;
      e.className = `slot ${kind} ${it.st}`;
      e.style.backgroundImage = `url(${SF(L.files[it.st])})`;
    }
    e.title = it.title;
  }
}
const sessions = () =>
  D.lanes.filter((l) => !l.id.startsWith("order:") && !l.id.startsWith("manual:") && l.st !== "ended");
function tags() {
  const at = (p, cls, html) => `<div class="tag ${cls}" style="left:${p[0] * K}px;top:${p[1] * K}px">${html}</div>`;
  let h = "";
  for (const c of D.cast) {
    const a = ST.anchors[c.id];
    if (a) {
      h += at(
        [a[0], a[1] + 14],
        "",
        `<b class="${c.st}">${esc(c.name)}${c.role ? " <em>" + esc(c.role) + "</em>" : ""}</b><span>${
          esc(c.text)
        }</span>`,
      );
    }
  }
  const ses = sessions(), od = D.lanes.filter((l) => l.id.startsWith("order:"));
  const use = ["Claude", "GPT", "Gemini"].map((w) => D.usage.find((x) => x.w === w && x.win === "week")).filter(
    Boolean,
  );
  const old = use.length ? Math.max(...use.map((u) => Date.now() / 1000 - sec(u.at))) : 0;
  const useLine = use.length
    ? `<span${use.some((u) => u.pct >= 90) ? ' style="color:#C4301F"' : ""}>주간 ${
      use.map((u) => u.w + " " + Math.round(u.pct) + "%").join(", ")
    }${old > 900 ? " (" + ago(Date.now() / 1000 - old) + ")" : ""}</span>`
    : "";
  h += at(
    ST.anchors.clocks,
    "block",
    `<b>예약 ${schedOn().length}</b><span>${
      ((n) => n ? "실패 " + n : "모두 정상")(schedOn().filter((x) => x.st === "fail").length)
    }</span>`,
  ) + at(
    ST.layers.lap ? [(ST.layers.lap.rect[0] + ST.layers.lap.rect[2]) / 2, ST.layers.lap.rect[1] - 96] : ST.anchors.laps,
    "block",
    `<b>세션 ${ses.length}</b>${useLine}`,
  ) +
    at(
      ST.anchors.portico,
      "block",
      `<b>발주 ${od.length + (D.orders || []).filter((o) => !["done", "cancelled"].includes(o.st)).length}</b>`,
    );
  labels.innerHTML = h;
}
function stage() {
  for (const c of D.cast) setChar(c.id, c.st);
  const rank = { wait: 0, work: 1, asked: 2, idle: 3 };
  sync(
    "lap",
    sessions().sort((a, b) => rank[a.st] - rank[b.st] || b.last - a.last).slice(0, 20).map((l) => ({
      id: l.id,
      st: l.st,
      title: `${l.name}\n${ST_KO[l.st]}: ${l.text}`,
    })),
  );
  const nClock = ST.layers.clock ? ST.layers.clock.slots.length : 0; // 자명종은 예약 다섯 곳을 함께 놓는다. 자리가 모자라면 실패와 실행 중인 것부터
  sync(
    "clock",
    schedOn().sort((a, b) => SRANK[a.st] - SRANK[b.st] || a.name.localeCompare(b.name)).slice(0, nClock).map((x) => ({
      id: x.id,
      st: x.st === "fail" ? "bad" : x.st === "run" ? "run" : "ok",
      title: `${WHERE[x.src] || x.src}: ${x.name}\n${x.st === "fail" ? "실패" : x.st === "run" ? "실행 중" : "정상"}${
        x.when ? ", 예약 " + x.when : ""
      }`,
    })),
  );
  sync(
    "order",
    D.lanes.filter((l) => l.id.startsWith("order:")).map((l) => ({
      id: l.id,
      st: l.st === "fail" ? "fail" : l.st === "wait" ? "wait" : "work",
      title: `${l.name}\n${l.text}`,
    })),
  );
  const n = D.brief.wait, k = n >= 3 ? "3" : n ? "1" : "0";
  if (layer.desk && layer.desk.dataset.k !== k) {
    layer.desk.dataset.k = k;
    layer.desk.style.backgroundImage = `url(${SF(ST.layers.desk.files[k])})`;
  }
  if (layer.ring) layer.ring.classList.toggle("on", n > 0);
  tags();
}

// ---- 편지함과 상세
function head() {
  const b = D.brief;
  $("#brief").textContent = b.line;
  document.title = (b.wait ? `(${b.wait}) ` : "") + "관제실";
  $("#chips").innerHTML = [["wait", "기다림", b.wait], ["fail", "실패", b.fail], ["asked", "물어봄", b.asked], [
    "note",
    "보고",
    b.note,
  ], ["work", "일하는 중", b.work]].map(([k, t, n]) =>
    `<span class="chip ${k} ${n ? "hot" : ""}">${t}<b>${n}</b></span>`
  ).join("");
  $("#nInbox").textContent = D.inbox.length || "";
  $("#nHeld").textContent = D.held.length || "";
  const L = D.conn;
  $("#links").innerHTML = `<span><i class="dot ${L.slack ? "ok" : ""}"></i>슬랙</span><span><i class="dot ${
    L.vault.missing ? "" : "ok"
  }"></i>볼트 수집함 ${L.vault.n}</span><span><i class="dot ${L.orca && L.orca.running ? "ok" : ""}"></i>Orca${
    L.wt ? " 작업 폴더 " + L.wt.n + (L.wt.n >= 200 ? "+" : "") : ""
  }</span>${
    L.remote && L.remote.on
      ? `<span><i class="dot ok"></i>바깥 접속 켜짐${L.remote.devices ? " 기기 " + L.remote.devices : ""}</span>`
      : ""
  }${L.demo ? "<span>시연 모드(지어낸 자료)</span>" : L.dry ? "<span>시험 모드</span>" : ""}${
    SNAP
      ? `<span><i class="dot ${Date.now() / 1000 - D.now < 2700 ? "ok" : ""}"></i>${
        SNAP.send ? "" : "보기 전용, "
      }맥이 올린 때 ${when(D.now)}${Date.now() / 1000 - D.now < 2700 ? "" : " (맥이 꺼졌거나 자는 중)"}</span>${
        L.direct
          ? `<a class="btn sm" href="${esc(L.direct)}" target="_blank" rel="noopener noreferrer">실시간으로 열기</a>`
          : ""
      }${
        SNAP.send
          ? "<span>명령 켜짐</span>"
          : L.away && L.away.orders
          ? '<button class="btn sm" id="bPair">명령 열기</button>'
          : ""
      }`
      : L.away && (L.away.on || L.away.err)
      ? `<span><i class="dot ${L.away.err ? "" : "ok"}"></i>${
        L.away.err
          ? "바깥 판 오류: " + esc(L.away.err)
          : "바깥 판" + (L.away.last ? " " + when(L.away.last) + " 올림" : " 준비 중")
      }</span>${
        L.away.orders
          ? '<button class="btn sm" id="bPair">폰 연결</button>'
          : L.away.note
          ? "<span>" + esc(L.away.note) + "</span>"
          : ""
      }`
      : ""
  }${AWAY ? `<button class="btn sm" id="bOut">${SNAP ? "잠그기" : "로그아웃"}</button>` : ""}`;
}
function card(it, held) {
  const b = (a, t, x = "") => `<button class="btn sm" data-a="${a}" ${x}>${t}</button>`;
  let btn = "";
  if (held) btn = b("restore", "되살리기");
  else {
    if (it.acts.includes("rerun")) btn += b("rerun", "다시 실행", `data-full="${esc(it.full)}"`);
    if (it.acts.includes("log")) btn += b("log", "기록 보기", `data-full="${esc(it.full)}"`);
    if (it.acts.includes("open")) {
      btn += `<a class="btn sm" href="${esc(it.url)}" target="_blank" rel="noopener">${
        it.src === "site" ? "열기" : "깃허브에서 열기"
      }</a>`;
    }
    if (it.src === "deck") {
      if (it.acts.includes("send")) {
        btn += `<button class="btn sm primary" data-a="send">${it.kind === "fail" ? "다시 보내기" : "보내기"}</button>`;
      }
      if (it.acts.includes("revive")) btn += '<button class="btn sm primary" data-a="revive">다시 실행</button>';
      if (it.acts.includes("handoff")) {
        btn += `<button class="btn sm" data-a="handoff">${esc(D.names[it.sheet.out.handoff])}에게 넘기기</button>`;
      }
      if (it.acts.includes("approve")) {
        btn += `<button class="btn sm${it.acts.includes("revive") ? "" : " primary"}" data-a="approve">확인함</button>`;
      }
      if (it.acts.includes("answer")) btn += b("answer", "답하기");
      if (it.acts.includes("retry")) btn += b("retry", "다시 배정");
      if (it.acts.includes("owner")) {
        btn += `<select class="btn sm" data-a="owner" aria-label="담당 바꾸기">${
          Object.entries(D.names).map(([k, n]) =>
            `<option value="${k}" ${k === it.sheet.owner ? "selected" : ""}>${n}</option>`
          ).join("")
        }</select>`;
      }
      btn += b("cancel", "취소");
    } else btn += b("note", "메모") + b("snooze", "3시간 뒤") + b("done", "확인함");
  }
  const tail = held ? (it.hold === "snooze" ? when(it.until) + "까지 미룸" : "확인함") : age(it.since);
  return `<div class="card ${it.kind}" data-id="${esc(it.id)}" data-mark="${esc(it.mark)}" data-title="${
    esc(it.title)
  }"><div class="meta"><span class="k">${KIND[it.kind]}</span><span>${SRC[it.src]}${
    it.where && it.src === "session" ? ", " + esc(it.where) : ""
  }</span><span>${tail}</span></div><h4>${esc(it.title)}</h4><p>${esc(it.text)}${
    it.src === "session" && !held ? ' <span style="color:#5B6472">(답은 Claude 앱의 그 세션에서)</span>' : ""
  }</p>${it.sheet ? sheet(it.sheet) : ""}<div class="row">${btn}</div></div>`;
}
function sheet(s) {
  const eng = s.engine || s.plan,
    chain = D.names[s.owner] + (s.then && s.then !== "none" ? " 다음 " + D.names[s.then] : "");
  let h = `<dl class="sheet"><dt>명령</dt><dd>${esc(s.text)}</dd><dt>담당</dt><dd>${esc(chain)}${
    s.gate ? ", 검증 관문 붙음" : ""
  }</dd>${(s.out ? [] : s.rows).map((r) => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join("")}<dt>엔진</dt><dd>${
    eng ? esc(eng) : '<span class="bad">지금 쓸 엔진 없음. ' + esc(s.plan_why) + "</span>"
  }</dd>`;
  const o = s.out;
  if (o) {
    if (o.kind) {
      h += `<dt>종류</dt><dd>${esc(o.kind)}${o.confidence ? ", 확신 " + esc(o.confidence) : ""}${
        o.job ? ", " + esc(o.job) : ""
      }</dd>`;
    }
    if (o.evidence && o.evidence.length) h += `<dt>근거</dt><dd>${o.evidence.map(esc).join("<br>")}</dd>`;
    if (o.fix) h += `<dt>할 일</dt><dd>${esc(o.fix)}</dd>`;
    if (o.rerun) {
      h += `<dt>다시 실행</dt><dd>종료 코드 ${esc(o.rerun.code)}, ${o.rerun.secs}초${
        o.rerun.fresh.length ? ", 새로 쓴 파일 " + esc(o.rerun.fresh.join(", ")) : ""
      }</dd>`;
    }
    if (o.file) {
      const got = (D.drafts || []).some((x) => x.id === s.id);
      h += `<dt>글</dt><dd>${o.lines || ""}줄 ${
        got
          ? `<button class="btn sm primary" data-read="${esc(s.id)}">전체 글 보기</button>`
          : `<code>${esc(o.file)}</code>`
      }</dd><dt>자체 관문</dt><dd>린트 ${o.lint}건, 자료에 없는 숫자 ${
        o.unsourced.length ? esc(o.unsourced.join(", ")) : "0개"
      }${o.bounces ? ", 되돌려 보냄 " + o.bounces + "번" : ""}${
        o.lint_notes.length ? "<br>" + o.lint_notes.map(esc).join("<br>") : ""
      }</dd>`;
    }
    if (o.branch) {
      h += `<dt>브랜치</dt><dd><code>${esc(o.branch)}</code> ${esc(o.diffstat || "")}</dd><dt>시험</dt><dd>${
        esc(o.test || "")
      }</dd>`;
    }
  }
  if (s.verdict && s.verdict.skipped) h += `<dt>검증</dt><dd class="bad">${esc(s.verdict.skipped)}</dd>`;
  else if (s.verdict) {
    h += `<dt>검증</dt><dd>맞음 ${s.verdict.ok}, 틀림 ${s.verdict.bad}, 확인 못 함 ${s.verdict.unknown}${
      s.verdict.by ? " (" + esc(s.verdict.by) + ")" : ""
    }${(s.verdict.notes || []).map((n) => "<br>" + esc(n)).join("")}</dd>`;
  }
  return h + "</dl>";
}
function list() {
  let h = "";
  if (tab === "inbox") {
    h = D.inbox.map((it) => card(it)).join("") || '<div class="empty">지금 나를 기다리는 것도, 실패한 것도 없음</div>';
  } else if (tab === "held") {
    h = D.held.map((it) => card(it, true)).join("") || '<div class="empty">미뤄 두거나 확인한 것이 없음</div>';
  } else {
    h = (D.drafts || []).map((x) =>
      `<div class="act"><time>${when(x.at)}</time><span><b>글</b> ${esc(x.title)} <button class="btn sm" data-read="${
        esc(x.id)
      }">전체 글 보기</button></span></div>`
    ).join("");
    h += [...D.acts].reverse().map((a) =>
      `<div class="act ${a.ok ? "" : "bad"}"><time>${when(a.at)}</time><span><b>${esc(a.act)}</b> ${esc(a.target)}${
        a.result ? ", " + esc(a.result) : ""
      }</span></div>`
    ).join("") || '<div class="empty">이 화면에서 한 조작이 아직 없음</div>';
  }
  const s = tab + h.replace(/\d+(분|시간|일)째|방금/g, "");
  if (sig.list === s) return;
  sig.list = s;
  // 목록이 바뀔 때 전부 다시 그리면 보던 자리가 튀고 모든 카드가 다시 깜박인다. 보던 카드를 제자리에 두고 새 카드만 움직인다
  const box = $("#list"), cards = () => [...box.querySelectorAll("[data-id]")], same = sig.tab === tab;
  const inner = box.scrollHeight > box.clientHeight + 1 && getComputedStyle(box).overflowY !== "visible";
  const edge = inner ? box.getBoundingClientRect().top : $(".top").getBoundingClientRect().bottom;
  const moved = inner ? box.scrollTop > 0 : box.getBoundingClientRect().top < edge;
  const had = new Set(same ? cards().map((c) => c.dataset.id) : []);
  const hold = same && moved ? cards().find((c) => c.getBoundingClientRect().bottom > edge) : null;
  const at = hold ? hold.getBoundingClientRect().top : 0, id = hold ? hold.dataset.id : "";
  sig.tab = tab;
  box.innerHTML = h;
  for (const c of cards()) if (had.has(c.dataset.id)) c.classList.add("old");
  const now = id ? cards().find((c) => c.dataset.id === id) : null;
  if (!now) return;
  const d = now.getBoundingClientRect().top - at;
  if (inner) box.scrollTop += d;
  else if (d) scrollBy(0, d);
}
function detail() {
  const dot = (c) => `<i class="dot ${c}"></i>`,
    row = (id, inner) => `<div class="r ${hit === id ? "hit" : ""}" data-row="${esc(id)}">${inner}</div>`,
    ses = sessions();
  const box = (id, title, sub, rows) =>
    `<div class="box" id="box-${id}"><h3>${title}<small>${sub}</small></h3><div class="rows">${
      rows || '<div class="empty">없음</div>'
    }</div></div>`;
  const rank = { wait: 0, work: 1, asked: 2, idle: 3 };
  let h = "";
  h += box(
    "ses",
    "세션",
    `${ses.length}개, 일하는 중 ${D.brief.work}`,
    ses.sort((a, b) => rank[a.st] - rank[b.st] || b.last - a.last).map((l) =>
      row(
        l.id,
        `${dot(l.st)}<span class="n" title="${esc(l.text)}">${esc(l.name)}</span><span class="s">${
          esc(l.where)
        }</span><span class="s">${ST_KO[l.st]}${l.st === "idle" ? "" : " " + age(l.since)}</span>`,
      )
    ).join(""),
  );
  const so = [...D.sched].sort((a, b) =>
      SRANK[a.st] - SRANK[b.st] || a.src.localeCompare(b.src) || a.name.localeCompare(b.name)
    ),
    on = schedOn();
  const sub = (x) =>
    [
      x.on ? "" : "꺼 둠",
      x.when,
      x.last && x.when !== "상시" ? "마지막 " + when(x.last) : "",
      x.src === "orca" && x.bad ? `최근 ${x.n}번 중 ${x.bad}번 실패` : "",
      x.eng,
    ].filter(Boolean).join(", ");
  const tail = (x) =>
    !["cloud", "orca", "app"].includes(x.src)
      ? `<button class="btn sm" data-a="log" data-full="${esc(x.id)}">기록</button>${
        x.src === "mac" && x.st !== "run" // 이미 돌고 있는 것은 눌러도 아무 일이 없다
          ? `<button class="btn sm" data-a="rerun" data-full="${esc(x.id)}">실행</button>`
          : ""
      }`
      : x.url
      ? `<a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">열기</a>`
      : "";
  h += box(
    "sched",
    "예약",
    `${on.length}개(${
      Object.entries(D.sched_by).filter((e) => e[1]).map(([k, n]) => (WHERE[k] || k) + " " + n).join(", ")
    }), 실패 ${on.filter((x) => x.st === "fail").length}`,
    so.map((x) =>
      row(
        x.id,
        `${dot(x.st === "fail" ? "fail" : x.st === "run" ? "work" : x.st === "ok" ? "ok" : "")}<span class="n two"${
          x.on ? "" : ' style="opacity:.55"'
        }><span><em class="src">${WHERE[x.src] || x.src}</em>${esc(x.name)}</span><small>${esc(sub(x))}</small></span>${
          tail(x)
        }`,
      )
    ).join(""),
  );
  const od = D.orders || [],
    open = od.filter((o) => !["done", "cancelled"].includes(o.st)),
    out = D.lanes.filter((l) => l.id.startsWith("order:")); // 다른 도구가 넣은 발주. 무대의 발주 수와 같게 여기에도 보인다
  h += box(
    "orders",
    "발주 장부",
    `${od.length + out.length}건, 열린 것 ${open.length + out.length}`,
    out.map((l) =>
      row(
        l.id,
        `${dot(l.st)}<span class="n two"><span><em class="src">바깥</em>${esc(l.name)}</span><small>${
          esc([l.text, age(l.since)].filter(Boolean).join(", "))
        }</small></span>`,
      )
    ).join("") + od.map((o) =>
      row(
        "deck:" + o.id,
        `${
          dot(
            o.st === "running" || o.st === "routing" || o.st === "check"
              ? "work"
              : o.st === "failed" || o.st === "error" || o.st === "hold"
              ? "fail"
              : o.st === "draft" || o.st === "review" || o.st === "ask"
              ? "wait"
              : o.st === "done"
              ? "ok"
              : "",
          )
        }<span class="n two"><span>${
          o.owner
            ? '<em class="src">' + esc(D.names[o.owner]) + (o.then !== "none" ? " 다음 " + esc(D.names[o.then]) : "") +
              "</em>"
            : ""
        }${esc(o.title)}</span><small>${
          esc([o.st_ko, o.engine, when(o.last), o.cost ? "$" + o.cost : "", o.err].filter(Boolean).join(", "))
        }</small></span>`,
      )
    ).join(""),
  );
  h += box(
    "sites",
    "사이트",
    `${D.sites.filter((s) => s.web === "ok").length}곳 열림`,
    D.sites.map((s) => {
      const down = s.web === "down" || (s.expect && !s.up);
      const say = [
        !s.url
          ? "공개 주소 없음, 맥에서만" + (s.up ? "" : "(지금 꺼 둠)")
          : s.web === "down"
          ? "공개 주소가 열리지 않음" + (s.code ? " (" + s.code + ")" : "")
          : s.at
          ? when(s.at) + " 올라감" + (s.stale ? ", 한동안 갱신 없음" : "")
          : s.web === "ok"
          ? "열림"
          : "확인 중",
        s.expect && !s.up ? "맥 화면 꺼짐" : "",
      ].filter(Boolean).join(", ");
      return row(
        "site:" + s.name,
        `${
          dot(down ? "fail" : s.stale ? "wait" : s.web === "ok" || (!s.url && s.up) ? "ok" : "")
        }<span class="n two"><span>${esc(s.name)}</span><small>${esc(say)}</small></span>${
          s.up && !AWAY // 127.0.0.1 은 이 맥에서만 열린다
            ? `<a class="btn sm" href="http://127.0.0.1:${s.port}" target="_blank" rel="noopener">맥 화면</a>`
            : ""
        }${s.url ? `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">열기</a>` : ""}`,
      );
    }).join(""),
  );
  h += box(
    "use",
    "사용량",
    "",
    D.usage.map((u) =>
      row(
        "",
        `<span class="n">${esc(u.w)} ${u.win === "week" ? "주간" : "5시간"}</span><span class="bar ${
          u.pct >= 90 ? "hot" : ""
        }"><i style="width:${Math.min(100, u.pct)}%"></i></span><span class="s">${Math.round(u.pct)}%${
          Date.now() / 1000 - sec(u.at) > 900 ? ", " + ago(u.at) + " 값" : ""
        }${u.reset ? ", " + left(u.reset) + " 뒤 초기화" : ""}</span>`,
      )
    ).join(""),
  );
  const s = h.replace(/\d+(분|시간|일)째|방금/g, "");
  if (sig.detail === s) return;
  sig.detail = s;
  $("#detail").innerHTML = h;
}
function focus(box, row) {
  hit = row || null;
  sig.detail = "";
  detail();
  if (PHONE.matches) setTab("detail");
  const b = $("#box-" + box);
  if (!b) return;
  document.querySelectorAll(".box.sel").forEach((x) => x.classList.remove("sel"));
  b.classList.add("sel");
  b.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const r = b.querySelector(".r.hit");
  if (r) r.scrollIntoView({ block: "nearest" });
}
const PHONE = matchMedia("(max-width: 720px)");
const AWAY = !["127.0.0.1", "localhost"].includes(location.hostname); // 이 맥 밖에서 연 화면
function setTab(t) {
  // 폰에서는 상세(세션, 예약, 사용량)를 편지함 옆 탭 하나로 본다
  document.body.classList.toggle("m-detail", t === "detail");
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  if (t === "detail") return;
  tab = t;
  sig.list = "";
  list();
}
function pick(c) {
  if (!c) return;
  if (c.feed === "desk") {
    setTab("inbox");
    focus("orders");
  } else if (c.feed === "ops" || c.feed === "write" || c.feed === "code") focus("sched");
  else toast(c.name + ": " + c.text);
}
function pickSlot(kind, id) {
  if (kind === "lap") focus("ses", id);
  else if (kind === "clock") focus("sched", id);
  else setTab("inbox");
}
let WEB = "";
function update(d) {
  if (d.web && !WEB) WEB = d.web;
  if (d.web && d.web !== WEB && !$("#cmd").value && $("#pop").hidden) return location.reload(); // 화면 코드가 바뀜
  D = d;
  if (!ST) return;
  head();
  stage();
  list();
  detail();
  $("#live").classList.add("on");
  // 슬랙의 '글 전체' 주소(#o=발주 번호)로 들어왔으면 그 글을 연다. 아직 올라오지 않았으면 다음 현황에서 다시 본다
  const want = location.hash.match(/^#o=(\w+)$/);
  if (want && $("#pop").hidden && read(want[1])) history.replaceState(null, "", location.pathname);
}

// ---- 누르기
function shut() { // 창 닫기: 다음 창에 앞의 글이 남지 않게 읽기 칸도 접는다
  $("#pop").hidden = $("#popRead").hidden = true;
}
function note(title) {
  $("#popTitle").textContent = title ? "메모: " + title : "메모";
  $("#popText").hidden = false;
  $("#popText").value = "";
  $("#popPre").hidden = true;
  $("#popOk").hidden = false;
  $("#popOk").textContent = "수집함에 적기";
  $("#popOk").onclick = async () => {
    const t = $("#popText").value.trim();
    if (!t) return;
    shut();
    await act({ act: "note", text: t, title: title || "" });
  };
  $("#pop").hidden = false;
  $("#popText").focus();
}
// 글 전문: 제목, 목록, 표만 그린다. 글자는 모두 esc 를 거친다
function md(t) {
  const rows = t.split("\n"),
    out = [],
    cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => esc(c.trim()));
  for (let i = 0; i < rows.length; i++) {
    const l = rows[i], m = l.match(/^(\s*)- (.*)$/), k = l.match(/^#+ (.*)$/);
    if (l.trim().startsWith("|")) {
      let b = "";
      for (; i < rows.length && rows[i].trim().startsWith("|"); i++) {
        if (/^[\s|:-]+$/.test(rows[i])) continue;
        const g = b ? "td" : "th";
        b += "<tr>" + cells(rows[i]).map((c) => `<${g}>${c}</${g}>`).join("") + "</tr>";
      }
      i--;
      out.push(`<div class="tbl"><table>${b}</table></div>`);
    } else if (k) out.push(`<h4 class="h${l.match(/^#+/)[0].length}">${esc(k[1])}</h4>`);
    else if (m) out.push(`<p class="li" style="margin-left:${m[1].length * 6}px">${esc(m[2])}</p>`);
    else if (l.trim()) out.push(`<p>${esc(l)}</p>`);
  }
  return out.join("");
}
function read(id) {
  const x = (D.drafts || []).find((x) => x.id === id);
  if (!x) return false;
  $("#popTitle").textContent = x.title;
  $("#popText").hidden = $("#popPre").hidden = $("#popOk").hidden = true;
  $("#popRead").innerHTML = md(x.text);
  $("#popRead").hidden = $("#pop").hidden = false;
  $("#popRead").scrollTop = 0;
  return true;
}
async function showLog(full) {
  $("#popTitle").textContent = "기록: " + full;
  $("#popText").hidden = true;
  $("#popOk").hidden = true;
  $("#popPre").hidden = false;
  $("#popPre").textContent = "읽는 중";
  $("#pop").hidden = false;
  if (SNAP) return void ($("#popPre").textContent = "기록은 맥에서만 열림");
  try {
    $("#popPre").textContent = await (await fetch("/api/log?full=" + encodeURIComponent(full))).text();
  } catch (e) {
    $("#popPre").textContent = "읽지 못함";
  }
  const p = $("#popPre");
  p.scrollTop = p.scrollHeight;
}
document.addEventListener("click", (e) => {
  if (e.target.id === "bPair") return pair();
  if (e.target.dataset.read) return read(e.target.dataset.read);
  if (e.target.id === "bOut") {
    if (SNAP) return SNAP.lock();
    fetch("/api/logout", { method: "POST" }).finally(() => location.replace("/login.html"));
    return;
  }
  const b = e.target.closest("button[data-a]");
  if (!b) return;
  const a = b.dataset.a, c = b.closest(".card"), id = c && c.dataset.id;
  if (a === "rerun") arm(b, () => act({ act: "rerun", full: b.dataset.full }));
  else if (a === "log") showLog(b.dataset.full);
  else if (a === "note") note(c ? c.dataset.title : "");
  else if (a === "snooze") act({ act: "snooze", id, hours: 3 });
  else if (a === "done") act({ act: "done", id, mark: c.dataset.mark });
  else if (a === "restore") act({ act: "restore", id });
  else if (a === "send") arm(b, () => act({ act: "send", id }));
  else if (a === "approve") act({ act: "approve", id });
  else if (a === "revive") arm(b, () => act({ act: "revive", id }));
  else if (a === "handoff") act({ act: "handoff", id });
  else if (a === "cancel") arm(b, () => act({ act: "cancel", id }));
  else if (a === "retry") act({ act: "retry", id });
  else if (a === "answer") answer(id, c.dataset.title);
});
document.addEventListener("change", (e) => {
  const s = e.target.closest('select[data-a="owner"]');
  if (s) act({ act: "owner", id: s.closest(".card").dataset.id, owner: s.value });
});
async function pair() { // 폰 연결: 맥 화면에서는 코드를 보여 주고, 잠긴 판에서는 코드를 받는다
  $("#popOk").hidden = false;
  if (SNAP) {
    $("#popTitle").textContent = "명령 열기: 맥 화면의 '폰 연결'에서 받은 주소나 코드를 붙여 넣기";
    $("#popText").hidden = false;
    $("#popText").value = "";
    $("#popPre").hidden = true;
    $("#popOk").textContent = "이 기기에 심기";
    $("#popOk").onclick = () => {
      if (!SNAP.pair($("#popText").value)) toast("코드가 맞지 않음", true);
    };
    $("#pop").hidden = false;
    return $("#popText").focus();
  }
  const j = await act({ act: "pair" });
  if (!j || !j.link) return;
  $("#popTitle").textContent = "폰 연결: 이 주소를 폰에서 한 번 열면 그 폰에서 명령을 내릴 수 있음";
  $("#popText").hidden = true;
  $("#popPre").hidden = false;
  $("#popPre").textContent = j.link +
    "\n\n이 주소는 열쇠다. 남에게 보이거나 보내지 않는다. 폰을 잃어버리면 python3 server.py --new-pair";
  $("#popOk").textContent = "주소 복사";
  $("#popOk").onclick = () => navigator.clipboard.writeText(j.link).then(() => toast("복사함"));
  $("#pop").hidden = false;
}
function answer(id, title) {
  $("#popTitle").textContent = "답하기: " + title;
  $("#popText").hidden = false;
  $("#popText").value = "";
  $("#popPre").hidden = true;
  $("#popOk").hidden = false;
  $("#popOk").textContent = "답 보내기";
  $("#popOk").onclick = async () => {
    const t = $("#popText").value.trim();
    if (!t) return;
    shut();
    $("#popOk").textContent = "수집함에 적기";
    await act({ act: "answer", id, text: t });
  };
  $("#pop").hidden = false;
  $("#popText").focus();
}
$("#cmdForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const i = $("#cmd"), t = i.value.trim();
  if (!t) return;
  $("#cmdGo").disabled = true;
  const r = await act({ act: "order", text: t });
  $("#cmdGo").disabled = false;
  if (r && r.ok !== false) {
    i.value = "";
    setTab("inbox");
  }
});
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) setTab(b.dataset.t);
});
$("#popCancel").onclick = () => {
  shut();
};
$("#pop").addEventListener("click", (e) => {
  if (e.target.id === "pop") shut();
});
$("#bNote").onclick = () => note("");
$("#bSlack").onclick = (e) => arm(e.currentTarget, () => act({ act: "slack" }));
const wide = () => {
  const w = $("#grid").classList.toggle("wide");
  $("#bWide").textContent = w ? "나란히 보기" : "무대 크게";
};
$("#bWide").onclick = wide;
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT") return;
  if (e.key === "f" || e.key === "F") wide();
  if (e.key === "Escape") shut();
});

init().then(() => {
  if (SNAP) { // 잠긴 판: 올라온 현황을 1분마다 다시 받아 푼다
    const pull = () => SNAP.state().then(update).catch(() => $("#live").classList.remove("on"));
    pull();
    if (SNAP.send) document.body.classList.add("cmdok");
    SNAP.soon = () => { // 명령을 보낸 뒤 3분 동안은 15초마다 새 현황을 받는다
      let n = 12;
      const t = setInterval(() => {
        pull();
        if (--n <= 0) clearInterval(t);
      }, 15000);
    };
    setInterval(() => {
      if (!document.hidden) pull();
    }, 60000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) pull();
    });
    return;
  }
  let poll = null;
  const pull = () =>
    fetch("/api/state").then((r) => {
      if (r.status === 401) location.replace("/login.html"); // 맥 밖에서 들어왔고 로그인이 끝났거나 없음
      return r.json();
    }).then(update).catch(() => $("#live").classList.remove("on"));
  pull();
  const es = new EventSource("/api/stream");
  es.onmessage = (m) => {
    if (poll) {
      clearInterval(poll);
      poll = null;
    }
    update(JSON.parse(m.data));
  };
  es.onerror = () => {
    $("#live").classList.remove("on");
    if (!poll) poll = setInterval(pull, 5000);
  };
  setInterval(() => {
    if (D && !document.hidden) list();
  }, 30000);
});
