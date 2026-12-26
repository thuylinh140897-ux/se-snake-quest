import "./style.css";
import { setupQuiz } from "./quiz.ts";
import "./quiz.css";
import { Arena, appearance } from "./arena.ts";
import { setMusic } from "./audio.ts";
import { follow, rebase } from "./effects.ts";
import "./howto.ts";
import { setupStudy, studyButton } from "./study.ts";
import { io } from "socket.io-client";
import { drawInvite, inviteButton, setupRoom } from "./room.ts";
import "./party.css";
import { colors, stations, type QuizView, type State } from "../shared.ts";
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const main = $("main");
const role =
  location.pathname === "/host"
    ? "host"
    : location.pathname === "/display"
      ? "display"
      : "player";
const host = role === "host",
  display = role === "display";
const params = new URLSearchParams(location.search);
let code = params.get("room") || "";
const key = () => role + ":" + code;
if (display && location.hash) {
  sessionStorage.setItem(key(), location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
}
$("#role").textContent = host
  ? "GIÁO VIÊN"
  : display
    ? "MÀN CHIẾU"
    : "HỌC SINH";
/** Chỗ ngồi đã lưu trên máy, để quét lại QR không tạo thêm người chơi. */
const seat = {
  key: (room: string) => "se-seat:" + room,
  read(room: string): { token: string; name: string } | undefined {
    try {
      return (
        JSON.parse(localStorage.getItem(this.key(room)) || "null") || undefined
      );
    } catch {
      return undefined;
    }
  },
  save(room: string, value: { token: string; name: string }) {
    try {
      localStorage.setItem(this.key(room), JSON.stringify(value));
    } catch {}
  },
  drop(room: string, token: string | null) {
    try {
      if (this.read(room)?.token === token)
        localStorage.removeItem(this.key(room));
    } catch {}
  },
};
const names = ["Bạc hà", "Nắng", "Đại dương", "Dâu", "Nho", "Cam"];
const tell = (message: string) => ($("#status").textContent = message);
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (letter) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        letter
      ]!,
  );
function snake(i: number) {
  return `<svg viewBox="0 0 120 88" aria-hidden="true"><path d="M7 45Q8 74 37 67T66 42L76 32" stroke="#091333" stroke-width="27" fill="none" stroke-linecap="round"/><path d="M7 45Q8 74 37 67T66 42L76 32" stroke="${colors[i]}" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M14 55Q35 78 57 47" stroke="#142343" opacity=".3" stroke-width="13" stroke-dasharray="5 10" fill="none"/><path d="M96 39l14 7 7-4m-7 4 2 8" stroke="#ff6284" stroke-width="4" fill="none"/><rect x="53" y="7" width="52" height="43" rx="18" fill="${colors[i]}" stroke="#091333" stroke-width="5"/><g fill="white"><circle cx="72" cy="24" r="9"/><circle cx="93" cy="24" r="9"/></g><circle cx="75" cy="25" r="5"/><circle cx="96" cy="25" r="5"/><path d="M79 37q6 7 12 0" fill="none" stroke="#091333" stroke-width="3"/></svg>`;
}
function join() {
  if (display) {
    main.textContent = "Hãy mở liên kết màn chiếu do giáo viên cung cấp.";
    return;
  }
  setMusic("lobby");
  main.className = "entry";
  main.innerHTML = `<section class="intro"><small>SE · KHOA HỌC THCS</small><h1>Đấu trường<br><em>Rắn</em></h1><div class="hero">${snake(0)}</div><p>Vật lí &nbsp; • &nbsp; Hóa học &nbsp; • &nbsp; Sinh học</p></section>
 <form><h2>${host ? "Tạo phòng chơi" : "Vào phòng chơi"}</h2>
 ${
   host
     ? `<label>PIN giáo viên<input name="pin" type="password" required placeholder="Nhập PIN của trung tâm"></label><label>Bộ nội dung<select name="grade"><option value="9">KHTN 9</option><option value="7">KHTN 7</option></select></label><fieldset><legend>Số đốt khởi đầu</legend><div class="segment-choice"><label><input type="radio" name="initial" value="1"> 1 đốt</label><label><input type="radio" name="initial" value="3" checked> 3 đốt</label></div></fieldset><details class="advanced"><summary>Cài đặt nâng cao</summary><p>Cô tự chọn trạm trên bản đồ. Chơi xong trở về bản đồ để chọn trạm mới.</p><input type="hidden" name="preset" value="default"><fieldset><legend>Thời lượng bộ mẫu (phút)</legend><div class="minutes">${["Vật lí", "Hóa học", "Sinh học"].map((s, i) => "<label>" + s + '<input type="number" required min="1" max="120" name="time' + i + '" value="15"></label>').join("")}</div></fieldset><label class="practice"><input type="checkbox" name="practice"> Thử hoạt ảnh với 3 rắn mẫu</label><a href="/bank" class="bank-link">Ngân hàng câu hỏi · Bộ game →</a></details>`
     : `
 <label>Mã phòng<input name="code" required maxlength="6" minlength="6" placeholder="6 ký tự" autocapitalize="characters"></label>
 <label>Tên của em<input name="name" maxlength="20" required placeholder="Nhập biệt danh"></label>
 <fieldset><legend>Chọn rắn của em</legend><div class="skins">${names.map((n, i) => `<label title="${n}"><input type="radio" name="skin" value="${i}" aria-label="${n}" ${i ? "" : "checked"}>${snake(i)}</label>`).join("")}</div></fieldset>`
 }
 <button>${host ? "Tạo phòng" : "Tham gia"} &nbsp; →</button><a class="switch" href="${host ? "/play" : "/host"}">${host ? "Vào với tư cách học sinh" : "Dành cho giáo viên"}</a><p class="howto-line"><button type="button" data-howto>📖 Xem cách chơi</button></p></form>`;
  const form = document.querySelector("form")!;
  if (!host) {
    const input = form.elements.namedItem("code") as HTMLInputElement;
    input.value = params.get("code")?.slice(0, 6) || "";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "rejoin";
    const offer = () => {
      const room = input.value.trim().toUpperCase(),
        saved = seat.read(room);
      back.remove();
      if (!saved) return;
      form.querySelector("h2")!.after(back);
      back.textContent = "Vào lại với tên " + saved.name;
      back.onclick = () => {
        sessionStorage.setItem("player:" + room, saved.token);
        location.replace("/play?room=" + room);
      };
    };
    input.addEventListener("input", offer);
    offer();
  }
  form.onchange = () => {
    if (!host)
      $(".hero").innerHTML = snake(Number(new FormData(form).get("skin")));
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const joining = String(data.code ?? "")
      .trim()
      .toUpperCase();
    if (!host && sessionStorage.getItem("left:" + joining))
      return tell(
        "Em đã thoát lượt chơi ở phòng này. Hãy chờ phòng mới để chơi lại từ đầu.",
      );
    const button = form.querySelector<HTMLButtonElement>(
      "button:not([type=button])",
    )!;
    button.disabled = true;
    try {
      const res = await fetch(host ? "/api/rooms" : "/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          legacy: true,
          practice: data.practice === "on",
          minutes: [0, 1, 2].map((i) => Number(data["time" + i])),
          initial: host ? Number(data.initial) : undefined,
          skin: Number(data.skin),
          code: String(data.code).trim().toUpperCase(),
        }),
      });
      if (res.status === 429)
        return tell("Quá nhiều yêu cầu. Hãy thử lại sau một phút.");
      const out = await res.json();
      if (!res.ok) return tell(out.error);
      code = out.code;
      sessionStorage.setItem(key(), out.token);
      if (host)
        sessionStorage.setItem(
          "facts:" + code,
          JSON.stringify([
            "Khoa học tự nhiên " + data.grade,
            "Khởi đầu " + data.initial + " đốt",
          ]),
        );
      else
        seat.save(code, { token: out.token, name: String(data.name).trim() });
      location.replace("/" + (host ? "host" : "play") + "?room=" + code);
    } catch {
      tell("Chưa vào được phòng. Kiểm tra kết nối và quyền lưu phiên.");
    } finally {
      button.disabled = false;
    }
  };
}
function connect(token: string) {
  const arena = new Arena();
  let muted = false;
  const socket = io({ auth: { role, code, token } });
  const roster = setupQuiz(socket, role, tell);
  if (host) setupStudy(socket, code);
  let me = "",
    base = location.origin,
    addresses: string[] = [],
    phase = "";
  let latestQuiz: QuizView | undefined;
  const tools = host
    ? setupRoom({
        code,
        url: joinUrl,
        close: () => command("close"),
        end: (skip, done) =>
          socket
            .timeout(5000)
            .emit(
              "quiz:action",
              { op: "game:end", skip, revision: latestQuiz?.revision },
              (err: Error | null, msg: string) =>
                done(err ? "Chưa nhận xác nhận. Kiểm tra kết nối." : msg),
            ),
      })
    : undefined;
  const refreshTools = () =>
    tools?.({
      quiz: latestQuiz,
      playing: phase === "playing" && !lastState?.practice,
      closed: phase === "closed",
    });
  let receivedAt = Date.now();
  let leaving = false;
  function quizLayout(q: QuizView) {
    latestQuiz = q;
    refreshTools();
    receivedAt = Date.now();
    if (phase !== "playing") return;
    const stage = q.reviewing
      ? "review"
      : q.map
        ? "map"
        : q.stationResult
          ? "ceremony"
          : q.step === "done"
            ? "summary"
            : q.stationTask
              ? "station"
              : q.battle || q.step === "boss"
                ? "boss"
                : "station";
    main.dataset.phase = stage;
    follow(q);
    main.dataset.stationPhase = q.stationTask?.phase || q.step;
    const title = main.querySelector("#station-title");
    if (title)
      title.textContent =
        stage === "map"
          ? "Bản đồ khoa học"
          : (["⚡ ", "🧪 ", "🌿 "][q.stationSubject ?? q.station] || "🔬 ") +
            (q.stationTitle ?? stations[q.station] ?? "Tổng kết");
    const stageLabel = main.querySelector("#station-label");
    if (stageLabel)
      stageLabel.textContent =
        stage === "map"
          ? "CHỌN TRẠM TIẾP THEO"
          : stage === "boss"
            ? "BOSS BATTLE"
            : stage === "ceremony"
              ? "KẾT QUẢ TRẠM"
              : stage === "summary"
                ? "HOÀN THÀNH"
                : "TRẠM " + (q.station + 1) + " / " + (q.stationCount ?? 3);
    const status = main.querySelector("#arena-status");
    if (status)
      status.textContent =
        q.stationTask?.phase === "working"
          ? "Cả lớp đang làm bài"
          : q.stationTask?.phase === "review"
            ? "Cùng chữa bài"
            : stage === "ceremony"
              ? q.stationResult?.won
                ? "Đã tiêu diệt được Boss"
                : "Chưa tiêu diệt được Boss"
              : "Sẵn sàng cho thử thách";
    updateClock();
    if (lastState) renderArena(lastState);
  }
  window.addEventListener("se:quiz", (event) =>
    quizLayout((event as CustomEvent<QuizView>).detail),
  );
  window.addEventListener("se:quiz-rendered", () => {
    if (!host) return;
    const slot = main.querySelector<HTMLElement>("#station-primary-slot");
    if (!slot) return;
    const primary = main.querySelector<HTMLButtonElement>(
      "#quiz .station-main",
    );
    const ceremonyActions = main.querySelector<HTMLElement>(
      "#quiz .ceremony-actions",
    );
    // Lúc chữa bài, câu hỏi nằm trên sân rắn nên nút chính ở lại cùng phần duyệt.
    const reviewingNow = ["review", "scored"].includes(
      latestQuiz?.stationTask?.phase ?? "",
    );
    if (ceremonyActions) slot.replaceChildren(ceremonyActions);
    else if (primary && !reviewingNow) {
      // Nút cộng giờ đi cùng nút chính, ngay cạnh đồng hồ của giáo viên.
      const extend = main.querySelector("#quiz .station-extend");
      slot.replaceChildren(...(extend ? [extend] : []), primary);
      primary.classList.add("station-primary");
    } else slot.replaceChildren();
  });
  function updateClock() {
    const clock = main.querySelector("#arena-clock");
    if (!clock || !latestQuiz) return;
    const task = latestQuiz.stationTask;
    const remaining =
      task?.phase === "working"
        ? Math.max(
            0,
            Math.ceil(
              (task.end - (Date.now() + latestQuiz.now - receivedAt)) / 1000,
            ),
          )
        : 0;
    clock.textContent =
      task?.phase === "working"
        ? Math.floor(remaining / 60) +
          ":" +
          String(remaining % 60).padStart(2, "0")
        : "";
  }
  window.setInterval(updateClock, 1000);
  const offline = () => {
    tell("Mất kết nối · Đang kết nối lại…");
    main.inert = true;
  };
  socket.on("disconnect", () => {
    rebase();
    if (phase !== "closed" && !leaving) offline();
  });
  socket.on("connect_error", (err) => {
    if (err.message !== "expired") return offline();
    arena.stop();
    phase = "closed";
    refreshTools();
    seat.drop(code, sessionStorage.getItem(key()));
    sessionStorage.removeItem(key());
    main.inert = false;
    tell("");
    main.innerHTML =
      '<section><h2>Phiên đã hết hạn</h2><a href="/' +
      (host ? "host" : "play") +
      '">Về trang chính</a></section>';
  });
  socket.on("session", (s) => {
    me = s.id;
    if (display)
      base = s.addresses[Number(params.get("network"))] || location.origin;
    if (host) {
      addresses = s.addresses;
      if (!addresses.includes(base)) base = addresses[0];
    }
  });
  function command(action: string | object) {
    socket
      .timeout(5000)
      .emit("command", action, (err: Error | null, msg: string) => {
        if (phase !== "closed")
          tell(err ? "Chưa nhận phản hồi từ máy chủ." : msg);
      });
  }
  /** Môn, lớp và số đốt khởi đầu, chỉ có trên máy đã tạo phòng. */
  function roomFacts() {
    const facts: string[] = JSON.parse(
      sessionStorage.getItem("facts:" + code) || "[]",
    );
    return facts.length
      ? '<div class="room-facts">' +
          facts.map((fact) => "<span>" + escape(fact) + "</span>").join("") +
          "</div>"
      : "";
  }
  function joinUrl() {
    return base + "/play?code=" + code;
  }
  function links() {
    $("#url").textContent = joinUrl();
    drawInvite($("#roomQR") as HTMLCanvasElement, joinUrl());
  }
  function layout(s: State) {
    if (phase === "closed") {
      arena.stop();
      seat.drop(code, sessionStorage.getItem(key()));
      sessionStorage.removeItem(key());
      main.innerHTML =
        '<section><h2>Phòng đã đóng</h2><a href="/' +
        (host ? "host" : "play") +
        '">Về trang chính</a></section>';
      return;
    }
    const playing = phase === "playing";
    main.dataset.roomPhase = phase;
    if (!playing) setMusic("lobby");
    else if (s.practice) setMusic("gameplay");
    main.className = "room " + role + (playing ? " live" : "");
    main.dataset.phase = "station";
    main.dataset.view = "single";
    main.innerHTML = `<section class="info"><small id="station-label">${playing ? "TRẠM KHOA HỌC" : "SẢNH CHỜ"}</small>
 <h2 id="station-title">${playing ? "Sẵn sàng" : "Mã phòng"}</h2><strong>${code}</strong>
 ${playing ? "" : roomFacts()}
 ${playing ? "" : role === "player" ? "<p>Đợi giáo viên bắt đầu nhé!</p>" : '<canvas id="roomQR"></canvas><p id="url"></p>'}
 ${playing ? "" : '<p class="howto-line"><button type="button" data-howto>📖 Xem cách chơi</button></p>'}
 <div id="self"></div>
 ${role === "player" ? '<button type="button" id="leave-player">Thoát lượt chơi</button>' : ""}
 ${s.practice ? "<small>PHÒNG THỬ HOẠT ẢNH</small>" : ""}
 ${
   host && s.practice
     ? `<div class="tools"><label>Rắn mẫu<select id="target">${s.players.map((p) => `<option value="${p.id}">${p.name}</option>`).join("")}</select></label>
 <label>Số đốt (1–20)<input id="amount" type="number" min="1" max="20" value="2"></label>
 <div><button id="minus">− Bớt</button><button id="plus">+ Thêm</button></div></div>`
     : ""
 }
 ${
   host
     ? `${playing && !s.practice ? inviteButton() : ""}${playing ? '<details id="room-controls"><summary>Điều khiển phòng</summary>' : '<button id="start">' + (s.practice ? "Bắt đầu" : "Bắt đầu và chọn trạm") + '</button><p id="hint"></p><details id="room-controls"><summary>Điều khiển phòng</summary>'}
 ${s.practice ? "" : studyButton()}<button id="close">Đóng phòng</button></details>`
     : ""
 }
 </section><section class="board">${playing ? `${!s.practice ? '<div id="quiz"></div>' : ""}${role === "player" && !s.practice ? '<details id="arena-panel"><summary>🐍 Xem sân rắn của lớp</summary>' : '<div id="arena-panel">'}<div class="arena-top"><div><h2>Sân rắn <span id="count"></span></h2><p id="arena-status">Cả lớp đã sẵn sàng</p></div><div class="arena-actions"><div id="arena-clock" role="timer"></div>${host && !s.practice ? '<div id="station-primary-slot"></div>' : ""}</div></div><canvas id="shared-arena" aria-label="Đấu trường chung của tất cả học sinh"></canvas><div id="list" class="arena-legend"></div>${role === "player" && !s.practice ? "</details>" : "</div>"}` : '<h2>Người chơi <span id="count"></span></h2><div id="list"></div><div id="quiz" class="lobby-map"></div>'}</section>`;
    if (host && playing) {
      const arenaPanel = main.querySelector("#arena-panel"),
        quizPanel = main.querySelector("#quiz");
      if (arenaPanel && quizPanel) quizPanel.before(arenaPanel);
    }
    const leaveButton = main.querySelector<HTMLButtonElement>("#leave-player");
    if (leaveButton)
      leaveButton.onclick = () => {
        if (
          !confirm(
            "Thoát lượt chơi sẽ xóa số đốt tích lũy của phiên này. Em cần vào phòng mới để chơi lại từ đầu. Em muốn thoát?",
          )
        )
          return;
        leaving = true;
        leaveButton.disabled = true;
        socket
          .timeout(5000)
          .emit("player:leave", (err: Error | null, msg: string) => {
            if (err || msg) {
              leaving = false;
              leaveButton.disabled = false;
              tell(
                err ? "Chưa xác nhận được việc thoát. Em hãy thử lại." : msg,
              );
              return;
            }
            phase = "closed";
            socket.disconnect();
            sessionStorage.setItem("left:" + code, "1");
            seat.drop(code, sessionStorage.getItem(key()));
            sessionStorage.removeItem(key());
            location.replace("/play");
          });
      };
    if (host) {
      $("#close").onclick = () => {
        if (confirm("Đóng phòng cho tất cả thiết bị?")) command("close");
      };
      if (!playing)
        $("#start").onclick = () => {
          command("start");
        };
      else {
        if (document.querySelector("#mute"))
          $("#mute").onclick = () => {
            command({ type: "mute", value: !muted });
          };
        if (s.practice)
          for (const [id, sign] of [
            ["plus", 1],
            ["minus", -1],
          ] as const) {
            $("#" + id).onclick = () => {
              const amount = $("#amount") as HTMLInputElement;
              if (!amount.reportValidity() || !amount.value)
                return tell("Nhập từ 1 đến 20 đốt.");
              command({
                type: "adjust",
                id: ($("#target") as HTMLSelectElement).value,
                delta: sign * amount.valueAsNumber,
              });
            };
          }
      }
    }
    if (!playing && (display || host)) links();
    if (latestQuiz && playing) quizLayout(latestQuiz);
  }
  let lastState: State | undefined;
  function renderArena(state: State) {
    const defeated = latestQuiz?.battle?.defeated ?? [];
    for (const p of state.players) {
      const card = document.getElementById("card-" + p.id);
      if (!card) continue;
      card.dataset.defeated = String(defeated.includes(p.id));
      if (defeated.includes(p.id)) {
        card.dataset.body = String(p.length);
        card.dataset.stage = "defeated";
        card.querySelector("span")!.textContent =
          "✕ Bị hạ · " + p.length + " đốt";
      } else
        card.querySelector("span")!.textContent =
          (p.online ? "" : "Mất kết nối · ") + p.length + " đốt";
    }
    arena.update(
      defeated.length
        ? {
            ...state,
            players: state.players.filter((p) => !defeated.includes(p.id)),
          }
        : state,
      host,
    );
  }
  socket.on("battle:loss", (mid: Record<string, number>) => {
    if (lastState)
      renderArena({
        ...lastState,
        players: lastState.players.map((p) => ({
          ...p,
          length: mid[p.id] ?? p.length,
        })),
      });
  });
  socket.on("state", (s: State) => {
    lastState = s;
    roster(s.players);
    main.inert = false;
    tell("");
    if (s.phase !== phase) {
      phase = s.phase;
      layout(s);
    }
    refreshTools();
    if (phase === "closed") return;
    const n = s.players.filter((p) => p.online).length;
    $("#count").textContent = n + "/" + s.players.length + " trực tuyến";
    if (s.practice) $("#count").textContent = "3 rắn mẫu";
    muted = s.muted;
    if (host && phase === "playing" && document.querySelector("#mute"))
      $("#mute").textContent = muted ? "Bật âm thanh" : "Tắt âm thanh";
    if (host && phase === "lobby") {
      ($("#start") as HTMLButtonElement).disabled = n < 1;
      $("#hint").textContent =
        n < 1 ? "Cần 1 học sinh trực tuyến để bắt đầu" : "Đã đủ người chơi";
    }
    const own = s.players.find((p) => p.id === me);
    if (own)
      $("#self").innerHTML =
        snake(own.skin) +
        "<h2>" +
        escape(own.name) +
        "</h2><span>" +
        own.score +
        ' điểm · <span class="self-length">' +
        own.length +
        " đốt</span></span>";
    if (phase === "playing") {
      const active = new Set(s.players.map((player) => "card-" + player.id));
      main
        .querySelectorAll<HTMLElement>(".arena-legend article")
        .forEach((card) => {
          if (!active.has(card.id)) card.remove();
        });
      for (const [index, p] of s.players.entries()) {
        let card = document.getElementById("card-" + p.id);
        if (!card) {
          card = document.createElement("article");
          card.id = "card-" + p.id;
          const look = appearance(s.players, index);
          card.style.setProperty("--ink", look.color);
          card.dataset.pattern = String(look.pattern);
          card.innerHTML = `<b><i class="snake-swatch" aria-hidden="true"></i>${escape(p.name)}${p.id === me ? " (em)" : ""}</b><span></span>`;
          $("#list").append(card);
        }
        card.querySelector("span")!.textContent =
          (p.online ? "" : "Mất kết nối · ") + p.length + " đốt";
      }
      renderArena(s);
      return;
    }
    $("#list").innerHTML =
      s.players
        .map(
          (p) =>
            `<article class="${p.online ? "" : "away"}" style="--ink:${colors[p.skin]}"><div>${snake(p.skin)}<b>${escape(p.name)}${p.id === me ? " (em)" : ""}</b></div><span>${!p.online ? "Mất kết nối" : "● Sẵn sàng"}</span></article>`,
        )
        .join("") ||
      "<p>Chưa có học sinh. Hãy chia sẻ mã phòng hoặc mã QR.</p>";
  });
}
const token = sessionStorage.getItem(key());
// Quét lại QR trong cùng tab: vào thẳng chỗ ngồi đang có.
const scanned = params.get("code") || "";
if (role === "player" && !code && sessionStorage.getItem("player:" + scanned))
  location.replace("/play?room=" + scanned);
else if (location.pathname === "/bank")
  import("./library.ts").then((m) => m.start());
else if (token && /^[A-Z2-9]{6}$/.test(code)) connect(token);
else join();
