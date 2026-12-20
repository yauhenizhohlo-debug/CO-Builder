import test from "node:test";
import assert from "node:assert/strict";
import { getMediaRoom, parseMediaRoom, scheduleTotalErrors, MEDIA_INVENTORY_ORIGIN } from "./media-inventory.ts";
const unit = { building: "1", number: "626", area: 30.9, floor: 6, price: 17304000, rate: 560000, status: "В продаже" };
const fixture = (...units: unknown[]) => ({ state: { units }, revision: 5 });
test("live price overrides legacy and preserves matching room assets", () => {
  const result = parseMediaRoom(fixture({...unit, price: 16531500, rate: 535000}), "1", "626");
  assert.deepEqual(result, { revision: 5, room: { roomNumber: "626", floor: 6, area: 30.9, price: 16531500, pricePerSqm: 535000, layoutId: "page-37", renderSetId: "room-30-9" } });
});
test("reject unavailable, incomplete, duplicate, wrong building and unknown rooms", () => {
  for (const data of [fixture({...unit,status:"Резерв"}),fixture({...unit,price:null}),fixture({...unit,area:null}),fixture(unit,unit),fixture({...unit,building:"2"}),fixture({...unit,number:"627"})]) assert.throws(()=>parseMediaRoom(data,"1","626"));
  assert.throws(()=>parseMediaRoom(fixture(unit),"2","626"));
});
test("changed geometry does not accidentally reuse an old floorplan", () => {
  assert.equal(parseMediaRoom(fixture({...unit,area:31}),"1","626").room.layoutId,"");
});
test("fresh data is read from the fixed API without cache and errors never fall back", async () => {
  let count = 0;
  const mock: typeof fetch = async (input, init) => {
    assert.equal(input, MEDIA_INVENTORY_ORIGIN+"/api/inventory");
    assert.equal(init?.cache,"no-store"); count++;
    return Response.json(fixture({...unit,price:unit.price+count}));
  };
  assert.equal((await getMediaRoom("1","626",mock)).room.price,unit.price+1);
  assert.equal((await getMediaRoom("1","626",mock)).room.price,unit.price+2);
  await assert.rejects(getMediaRoom("1","626",async()=>new Response(null,{status:503})));
});
test("balanced dates and total guard", () => {
  assert.deepEqual(scheduleTotalErrors([{date:"2026-12-20",amount:40},{date:"2027-01-20",amount:60}],100),[]);
  assert.notEqual(scheduleTotalErrors([{date:"2026-12-20",amount:101}],100).length,0);
  assert.notEqual(scheduleTotalErrors([{date:"2027-01-20",amount:40},{date:"2026-12-20",amount:60}],100).length,0);
});
