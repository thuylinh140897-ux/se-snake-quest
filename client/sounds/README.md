# Thay nhạc và hiệu ứng

1. Đặt file vào thư mục này, đúng tên trong bảng. Dùng `.mp3`, `.ogg`, `.m4a` hoặc `.wav`; mỗi âm thanh chỉ một file.
2. Chạy `npm run build`.

Không cần sửa logic game. Chưa có file, hoặc file hỏng, thì game tự dùng bản tạm tổng hợp bằng Web Audio. Muốn đổi tên file, âm lượng hay âm thanh thay thế, sửa `client/sounds.ts`.

| File                | Dùng khi                                                    | Thời lượng đề xuất | Kiểu phát |
| ------------------- | ----------------------------------------------------------- | ------------------ | --------- |
| `lobby.mp3`         | Trang chủ, phòng chờ, bản đồ, bảng kết quả trạm và tổng kết | 60–90 giây         | Loop      |
| `gameplay.mp3`      | Câu chung, thử thách, phục hồi                              | 60–120 giây        | Loop      |
| `review.mp3`        | Giáo viên duyệt đáp án (tự phát nhỏ, khoảng 18%)            | 60–120 giây        | Loop      |
| `boss-battle.mp3`   | Đang trả lời câu Boss                                       | 45–90 giây         | Loop      |
| `station-start.mp3` | Bắt đầu mỗi trạm                                            | 2–4 giây           | One-shot  |
| `boss-intro.mp3`    | Boss xuất hiện (đồng hồ câu 1 đã chạy, nên giữ ngắn)        | 2–3 giây           | One-shot  |
| `victory.mp3`       | Thắng Boss, sau khi giáo viên xác nhận                      | 3–6 giây           | One-shot  |
| `defeat.mp3`        | Thua Boss, sau khi giáo viên xác nhận                       | 2–4 giây           | One-shot  |
| `game-awards.mp3`   | Vinh danh Vua rắn khi kết thúc game                         | 5–10 giây          | One-shot  |
| `correct.mp3`       | Trả lời đúng nhưng không được cộng đốt (máy học sinh)       | 0,3–0,6 giây       | One-shot  |
| `incorrect.mp3`     | Trả lời sai (máy học sinh)                                  | 0,3–0,6 giây       | One-shot  |
| `segment-gain.mp3`  | Tăng đốt                                                    | 0,5–1 giây         | One-shot  |
| `segment-loss.mp3`  | Mất đốt                                                     | 0,3–0,8 giây       | One-shot  |
| `boss-hit.mp3`      | Boss nhận sát thương                                        | 0,3–0,8 giây       | One-shot  |
| `countdown.mp3`     | Mỗi giây trong 5 giây cuối câu Boss                         | 0,1–0,3 giây       | One-shot  |
| `time-up.mp3`       | Hết giờ câu Boss                                            | 0,5–1 giây         | One-shot  |

Nhạc không lời, đầu và cuối file loop phải khớp nhau. Nên giữ mỗi file loop dưới 2 MB.
