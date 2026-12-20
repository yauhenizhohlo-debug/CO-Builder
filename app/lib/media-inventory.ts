import { rooms, type Room } from "../data/rooms.ts";

export const MEDIA_INVENTORY_ORIGIN = "https://cosmos-black-sea-media.yauhenizhohlo.chatgpt.site";
export type MediaRoom = { room: Room; revision: number | null };
const asRecord = (x: unknown): Record<string, unknown> | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? x as Record<string, unknown> : null;
const positive = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const assetKey = (x: string) => x.replace(/^№\s*/, "").replace(/п$/i, "").trim();
export function parseMediaRoom(payload: unknown, building: string, unit: string): MediaRoom {
  if (building !== "1" || !/^\d{1,5}[\p{L}]?$/u.test(unit)) throw Error("Неверный номер или корпус");
  const root = asRecord(payload);
  const state = asRecord(root?.state);
  if (!state || !Array.isArray(state.units)) throw Error("Шахматка временно недоступна");
  const candidates = state.units.map(asRecord).filter(u => u?.building === building && u?.number === unit);
  if (candidates.length !== 1) throw Error("Номер не найден однозначно в шахматке");
  const row = candidates[0]!;
  if (row.status !== "В продаже") throw Error("Номер больше не находится в продаже");
  if (!positive(row.price) || !positive(row.rate) || !positive(row.area)
    || typeof row.floor !== "number" || !Number.isInteger(row.floor) || row.floor < 1 || row.floor > 100) {
    throw Error("У номера отсутствуют корректные цена, площадь или этаж");
  }
  // Existing assets are only assigned when the room and geometry match;
  // never use the legacy catalog price.
  const floor = row.floor; const area = row.area;
  const assets = rooms.filter(r => assetKey(r.roomNumber) === assetKey(unit)
    && r.floor === floor && Math.abs(r.area - area) < 0.001);
  return {
    room: { roomNumber: unit, floor, area, price: row.price, pricePerSqm: row.rate,
      layoutId: assets.length === 1 ? assets[0].layoutId : "",
      renderSetId: assets.length === 1 ? assets[0].renderSetId : "" },
    revision: typeof root?.revision === "number" && Number.isSafeInteger(root.revision) ? root.revision : null,
  };
}
export async function getMediaRoom(building: string, unit: string, fetcher: typeof fetch = fetch) {
  if (building !== "1" || !/^\d{1,5}[\p{L}]?$/u.test(unit)) throw Error("Неверный номер или корпус");
  const response = await fetcher(MEDIA_INVENTORY_ORIGIN + "/api/inventory", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Шахматка временно недоступна");
  return parseMediaRoom(await response.json(), building, unit);
}

export function scheduleTotalErrors(rows: { amount: number; date: string }[], expected: number): string[] {
  const valid = rows.length > 0 && rows.every((r,i) =>
    Number.isFinite(r.amount) && r.amount >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
      && (i === 0 || r.date >= rows[i-1].date));
  if (!valid) return ["Проверьте суммы и даты графика платежей."];
  const total = rows.reduce((acc,r) => acc + Math.round(r.amount * 100), 0);
  return Math.abs(total - Math.round(expected * 100)) <= 1 ? []
    : ["Сумма графика не совпадает с ценой сделки. Выберите другой или согласованный свободный график."];
}
