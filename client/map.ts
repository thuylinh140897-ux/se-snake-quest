import "./map.css";
import { studyButton } from "./study.ts";

export type StationMap = {
  playing?: boolean;
  stations: {
    index: number;
    id: string;
    title: string;
    subject: number;
    status: "available" | "current" | "completed" | "locked";
    won?: boolean;
  }[];
  completed: number;
  total: number;
  playable?: number;
};
const esc = (value: unknown) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icons = ["⚡", "⚗️", "🌿"];
export function mapHTML(map: StationMap, role: string, lobby: boolean) {
  const host = role === "host",
    available = map.stations.filter((s) => s.status === "available").length;
  const playable =
    map.playable ?? map.stations.filter((s) => s.status !== "locked").length;
  const title = lobby ? "Các trạm đang chờ cả lớp" : "Bản đồ trạm khoa học";
  return `<section class="station-map" aria-label="Bản đồ trạm khoa học"><div class="map-heading"><div><small>SE SNAKE QUEST · HÀNH TRÌNH KHOA HỌC</small><h2>${title}</h2><p>${lobby ? "Sau khi bắt đầu, cô chọn một trạm để cả lớp cùng chơi." : available ? (host ? "Bấm Chơi trạm này ở trạm cô muốn mở cho cả lớp." : "Cùng ôn tập và chinh phục Boss của từng trạm.") : "Cả lớp đã chơi hết các trạm đang mở. Cùng xem lại thành tích nhé!"}</p></div><div class="map-progress"><b>${map.completed}<span> / ${map.total}</span></b><small>trạm đã hoàn thành</small></div></div><p class="map-availability">${playable} trạm đang mở${map.total > playable ? ` · ${map.total - playable} trạm chờ bổ sung câu hỏi` : ""}</p><progress class="map-progress-bar" value="${map.completed}" max="${Math.max(1, map.total)}" aria-label="Tiến độ bản đồ"></progress><div class="map-actions">${host && !lobby ? `${map.completed ? `<button type="button" class="${available ? "map-stop" : "map-main"}" data-map-op="finish-stations">${available ? "Khép lại buổi chơi" : "Xem tổng kết buổi chơi"}</button>${studyButton()}` : ""}` : `<p class="map-wait">${lobby ? (host ? "Chờ học sinh vào phòng, sau đó bấm Bắt đầu và chọn trạm." : "Em đã sẵn sàng. Chờ cô bắt đầu và chọn trạm nhé!") : host ? "" : "Chờ cô chọn trạm cho cả lớp."}</p>`}</div><div class="map-grid">${map.stations.map((s, i) => `<article class="map-station ${s.status} subject-${s.subject}" data-station-id="${esc(s.id)}" data-map-status="${s.status}"><div class="map-card-top"><span class="map-number">${String(i + 1).padStart(2, "0")}</span><span class="map-state">${s.status === "completed" ? "✓ Đã chơi" : s.status === "current" ? "Đang chơi" : s.status === "locked" ? "Chưa có câu hỏi" : "Chưa chơi"}</span></div><span class="map-icon" aria-hidden="true">${icons[s.subject] ?? "🔬"}</span><h3>${esc(s.title)}</h3><p>${s.status === "completed" ? (s.won ? "🏆 Đã đánh bại Boss" : "🛡️ Đã hoàn thành lượt ôn tập") : s.status === "current" ? "Cả lớp đang cùng chinh phục" : s.status === "locked" ? "Trạm sẽ mở khi cô bổ sung bộ câu hỏi." : "Bộ câu hỏi và Boss riêng"}</p>${host && !lobby && s.status === "available" ? `<button type="button" class="map-pick" data-map-op="map:pick" data-map-target="${s.index}" aria-label="Chơi trạm ${esc(s.title)}">▶ Chơi trạm này</button>` : ""}</article>`).join("")}</div><p class="map-footnote">Mỗi trạm chỉ chơi một lần trong phiên này. Số đốt rắn được giữ khi sang trạm mới.</p></section>`;
}
export function bindMap(
  root: HTMLElement,
  send: (data: object, done: () => void) => void,
) {
  root.querySelectorAll<HTMLButtonElement>("[data-map-op]").forEach(
    (button) =>
      (button.onclick = () => {
        button.disabled = true;
        const target = button.dataset.mapTarget;
        send(
          {
            op: button.dataset.mapOp,
            ...(target === undefined ? {} : { target: Number(target) }),
          },
          () => (button.disabled = false),
        );
      }),
  );
}
