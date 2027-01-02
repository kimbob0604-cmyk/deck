// 잠긴 판을 여는 문: 암호로 열쇠를 만들고, 잠긴 현황과 무대 그림을 이 브라우저 안에서 푼다.
// 암호와 열쇠는 어디로도 보내지 않는다. 열쇠는 이 기기에만 기억해 두고, "잠그기"를 누르면 지운다.
// 명령은 맥에서 받은 연결 코드(사이트 암호와 다른 열쇠)를 넣은 기기에서만 나간다. 연결 열쇠로 잠그고 꼬리표를 붙여
// 내 깃허브 비공개 저장소(우편함)에 댓글로 적으면 맥이 읽어 처리하고 답을 같은 열쇠로 잠가 돌려준다.
(async () => {
  const V = new URL(document.currentScript.src).searchParams.get("v") || "";
  const enc = new TextEncoder(), dec = new TextDecoder();
  const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const to64 = (u) => btoa(String.fromCharCode(...u));
  const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
  const unhex = (s) => Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));
  const bits = async (pass, salt, iterations, n) => {
    const base = await crypto.subtle.importKey("raw", pass, "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(
      await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, n),
    );
  };

  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;inset:0;z-index:99;background:#F4F5F7;display:flex;align-items:center;justify-content:center;padding:20px;font:15px/1.5 -apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#15181D";
  box.innerHTML =
    '<form style="box-sizing:border-box;width:100%;max-width:340px;background:#fff;border:1px solid #E3E6EA;border-radius:14px;padding:22px">' +
    '<h1 style="margin:0 0 4px;font-size:19px">관제실</h1>' +
    '<p id="snapMsg" style="margin:0 0 14px;color:#5B6470;font-size:13px">읽는 중</p>' +
    '<input id="snapPass" type="password" autocomplete="current-password" placeholder="암호" hidden style="box-sizing:border-box;width:100%;height:44px;padding:0 12px;border:1px solid #C9CED6;border-radius:10px;font-size:16px">' +
    '<button id="snapGo" hidden style="margin-top:10px;width:100%;height:44px;border:0;border-radius:10px;background:#15181D;color:#fff;font-size:15px;font-weight:600">열기</button></form>';
  document.body.appendChild(box);
  const msg = (t, bad) => {
    const m = box.querySelector("#snapMsg");
    m.textContent = t;
    m.style.color = bad ? "#C4301F" : "#5B6470";
  };

  let lock;
  try {
    lock = await (await fetch("lock.json", { cache: "no-store" })).json();
  } catch (e) {
    return msg("자료를 받지 못함. 연결을 확인하고 다시 열기", true);
  }
  const SLOT = "deck_away_" + lock.salt.slice(0, 12), LINK = "deck_link";
  const un64u = (t) => un64(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4));
  const readPair = (code) => { // 연결 코드: 연결 열쇠, 우편함 토큰, 우편함 저장소
    try {
      const j = JSON.parse(dec.decode(un64u(code.trim().replace(/^.*#pair=/, ""))));
      j.a = j.a || "https://api.github.com";
      const home = j.a === "https://api.github.com" || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(j.a);
      if (/^[0-9a-f]{128}$/.test(j.k) && /^[\w.-]+\/[\w.-]+$/.test(j.b) && j.g && home) return j;
    } catch (e) {}
    return null;
  };
  if (location.hash.startsWith("#pair=")) { // 연결 주소로 들어왔다. 코드를 이 기기에 심고 주소에서는 지운다
    if (readPair(location.hash)) localStorage.setItem(LINK, location.hash.slice(6));
    history.replaceState(null, "", location.pathname);
  }

  async function seal(raw, keys) { // 맥의 away.py 와 같은 꼴: Salted__ + 소금 + 잠근 글 + 꼬리표
    const salt = crypto.getRandomValues(new Uint8Array(8));
    const kv = await bits(enc.encode(hex(keys.subarray(0, 32))), salt, 1, 384);
    const k = await crypto.subtle.importKey("raw", kv.subarray(0, 32), "AES-CBC", false, ["encrypt"]);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: kv.subarray(32) }, k, raw));
    const body = new Uint8Array(16 + ct.length);
    body.set(enc.encode("Salted__"));
    body.set(salt, 8);
    body.set(ct, 16);
    const mk = await crypto.subtle.importKey("raw", keys.subarray(32), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
    ]);
    const out = new Uint8Array(body.length + 32);
    out.set(body);
    out.set(new Uint8Array(await crypto.subtle.sign("HMAC", mk, body)), body.length);
    return out;
  }
  async function open(buf, keys) { // 꼬리표를 먼저 확인하고 푼다
    const u = new Uint8Array(buf), body = u.subarray(0, u.length - 32), tag = u.subarray(u.length - 32);
    const mk = await crypto.subtle.importKey("raw", keys.subarray(32), { name: "HMAC", hash: "SHA-256" }, false, [
      "verify",
    ]);
    if (!(await crypto.subtle.verify("HMAC", mk, tag, body))) throw new Error("lock");
    const kv = await bits(enc.encode(hex(keys.subarray(0, 32))), body.subarray(8, 16), 1, 384);
    const k = await crypto.subtle.importKey("raw", kv.subarray(0, 32), "AES-CBC", false, ["decrypt"]);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv: kv.subarray(32) }, k, body.subarray(16)));
  }
  const right = async (keys) => {
    try {
      await open(un64(lock.check), keys);
      return true;
    } catch (e) {
      return false;
    }
  };

  let keys = null;
  try {
    const saved = localStorage.getItem(SLOT);
    if (saved && (await right(un64(saved)))) keys = un64(saved);
  } catch (e) {}
  if (!keys) {
    keys = await new Promise((done) => {
      const p = box.querySelector("#snapPass"), go = box.querySelector("#snapGo");
      p.hidden = go.hidden = false;
      msg("암호를 넣으면 이 기기에서 풀어 보여 준다");
      p.focus();
      box.querySelector("form").onsubmit = async (e) => {
        e.preventDefault();
        if (!p.value) return;
        go.disabled = true;
        msg("확인하는 중");
        const k = await bits(enc.encode(p.value), unhex(lock.salt), lock.iter, 512);
        if (await right(k)) {
          p.hidden = go.hidden = true;
          try {
            localStorage.setItem(SLOT, to64(k));
          } catch (e2) {}
          return done(k);
        }
        go.disabled = false;
        p.value = "";
        msg("암호가 다름", true);
      };
    });
  }

  msg("무대를 받는 중");
  const files = {};
  let stage;
  try {
    const raw = await open(await (await fetch(lock.stage)).arrayBuffer(), keys);
    const n = new DataView(raw.buffer, raw.byteOffset, 4).getUint32(0);
    for (const [name, at, size] of JSON.parse(dec.decode(raw.subarray(4, 4 + n)))) {
      const part = raw.subarray(4 + n + at, 4 + n + at + size);
      if (name === "stage.json") stage = JSON.parse(dec.decode(part));
      else {files[name] = URL.createObjectURL(
          new Blob([part], { type: name.endsWith(".png") ? "image/png" : "image/webp" }),
        );}
    }
  } catch (e) {
    return msg("무대를 받지 못함. 다시 열기", true);
  }

  const forget = () => {
    try {
      localStorage.removeItem(SLOT);
      localStorage.removeItem(LINK);
    } catch (e) {}
    location.reload();
  };
  let link = null;
  try {
    link = readPair(localStorage.getItem(LINK) || "");
  } catch (e) {}
  const big64 = (u) => {
    let t = "";
    for (let i = 0; i < u.length; i += 8190) t += String.fromCharCode(...u.subarray(i, i + 8190));
    return btoa(t);
  };
  async function send(body) { // 명령 하나를 잠가 우편함에 적고 맥의 답을 기다린다
    const ck = unhex(link.k), id = hex(crypto.getRandomValues(new Uint8Array(12)));
    const text = big64(await seal(enc.encode(JSON.stringify({ v: 1, id, ts: Date.now(), body })), ck));
    const url = `${link.a}/repos/${link.b}/issues/1/comments`;
    const head = { Authorization: "Bearer " + link.g, Accept: "application/vnd.github+json" };
    try {
      const r = await fetch(url, { method: "POST", headers: head, body: JSON.stringify({ body: "c:" + text }) });
      if (!r.ok) {
        return { ok: false, result: r.status === 401 ? "우편함 토큰이 만료됨. 다시 연결하기" : "우편함에 적지 못함" };
      }
    } catch (e) {
      return { ok: false, result: "연결이 안 됨" };
    }
    for (const end = Date.now() + 40000; Date.now() < end;) { // 맥이 적은 답 가운데 내 것을 찾는다
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const list = await (await fetch(url + "?per_page=100&t=" + Date.now(), { headers: head, cache: "no-store" }))
          .json();
        for (const c of list) {
          if (!String(c.body).startsWith("r:")) continue;
          try {
            const r = JSON.parse(dec.decode(await open(un64(c.body.slice(2)), ck)));
            if (r.id === id) return r;
          } catch (e) {}
        }
      } catch (e) {}
    }
    return { ok: false, result: "맥이 답하지 않음(꺼졌거나 자는 중)" };
  }
  window.DECK_SNAP = {
    stage,
    url: (f) => files[f] || "",
    lock: forget,
    send: link ? send : null,
    pair: (code) => { // 연결 코드를 이 기기에 심는다
      if (!readPair(code)) return false;
      localStorage.setItem(LINK, code.trim().replace(/^.*#pair=/, ""));
      location.reload();
      return true;
    },
    state: async () => {
      const r = await fetch("state.enc?t=" + Date.now(), { cache: "no-store" });
      try {
        return JSON.parse(dec.decode(await open(await r.arrayBuffer(), keys)));
      } catch (e) {
        if (e.message === "lock") forget(); // 맥에서 암호를 바꿨다. 다시 묻는다
        throw e;
      }
    },
  };
  const s = document.createElement("script");
  s.src = "room.js?v=" + V;
  s.onload = () => box.remove();
  document.body.appendChild(s);
})();
