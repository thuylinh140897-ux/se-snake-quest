import { gunzipSync } from "node:zlib";
import { validate, type Game } from "./bank.ts";
/** Teacher answers stay in private server configuration. */
export function configuredGame(
  value = process.env.SE_GAME_B64GZ,
): Game | undefined {
  if (!value) return;
  if (value.length > 2000000) throw Error("Bộ câu hỏi cấu hình vượt giới hạn.");
  const encoded = value.trim();
  if (
    !encoded ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  )
    throw Error("Không đọc được bộ câu hỏi cấu hình.");
  let game: Game;
  try {
    game = JSON.parse(
      gunzipSync(Buffer.from(encoded, "base64"), {
        maxOutputLength: 4 * 1024 * 1024,
      }).toString("utf8"),
    ) as Game;
  } catch {
    throw Error("Không đọc được bộ câu hỏi cấu hình.");
  }
  const error = validate(game, true);
  if (error) throw Error("Bộ câu hỏi cấu hình không hợp lệ. " + error);
  return game;
}
