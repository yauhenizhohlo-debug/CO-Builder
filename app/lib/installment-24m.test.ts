import test from "node:test";
import assert from "node:assert/strict";
import { getInstallmentDates, buildPaymentSchedule, ESCROW_CONTROL_DATE } from "./build-payment-schedule.ts";
import { calculateInstallment } from "./calculate-installment.ts";
import { calculateOnePage, type OnePageDraft } from "./one-page.ts";
import { scheduleTotalErrors } from "./media-inventory.ts";

function model(start: string, initialPaymentPercent = 15, monthlyPayment = 150_000, price = 17_304_000, discountPercent = 1) {
  const dates = getInstallmentDates(start);
  const result = calculateInstallment({
    price, initialPaymentPercent, monthlyPayment, discount: { mode: "percent", value: discountPercent },
    firstPeriodPaymentCount: dates.firstPeriodPaymentDates.length,
    secondPeriodPaymentCount: dates.secondPeriodPaymentDates.length,
  });
  const schedule = buildPaymentSchedule(start, result, dates.firstPeriodPaymentDates);
  return { dates, result, schedule };
}
function asDraft(schedule: ReturnType<typeof model>["schedule"], initialPaymentValue: number): OnePageDraft {
  return {
    room: {roomNumber:"626",floor:6,area:30.9,price:17_304_000,pricePerSqm:560_000,layoutId:"",renderSetId:""},
    basePrice:17_304_000,individualPrice:null,discount:{mode:"percent",value:1},
    initialPaymentMode:"percent",initialPaymentValue,paymentMode:"calculated",calculatedSchedule:schedule,customPayments:[],
    specialConditions:"",guaranteedIncome:null,guaranteedIncomeSource:"",managerName:"",managerPhone:"",
    scenarioLabel:"Рассрочка",template:"ivory",format:"a4",layoutPath:null,renderPaths:[],projectRenderPaths:[],
  };
}
test("December deal ends December 2028; fixed escrow cutoff remains June 2027", () => {
  const {dates,result,schedule} = model("2026-12-20");
  assert.equal(dates.finalDate, "2028-12-20");
  assert.equal(dates.controlDate, ESCROW_CONTROL_DATE);
  assert.equal(result.firstPeriodPaymentCount, 6);
  assert.equal(result.secondPeriodPaymentCount, 17);
  assert.equal(schedule.find(p=>p.type==="top-up")?.cumulativeAmount, 8_565_480);
  assert.equal(schedule.at(-1)?.amount, 6_015_480);
  assert.equal(schedule.at(-1)?.cumulativeAmount, 17_130_960);
  assert.deepEqual(scheduleTotalErrors(schedule,result.discountedPrice), []);
});
for (const [percent,monthly,discount] of [[15,150000,1],[20,100000,2],[25,50000,3],[50,50000,0],[30,100000,0]]) {
  for (const date of ["2026-12-20","2027-01-31","2027-06-30","2027-07-01","2028-02-29"]) {
    test(`PВ ${percent}% from ${date}: escrow and balance`, () => {
      const {dates,result,schedule} = model(date,percent,monthly,17_304_000,discount);
      assert.equal(result.firstPeriodPaymentCount+result.secondPeriodPaymentCount,23);
      assert.ok(schedule.find(p=>p.type==="top-up")!.cumulativeAmount >= result.targetEscrow);
      assert.equal(schedule.at(-1)?.date,dates.finalDate);
      assert.deepEqual(scheduleTotalErrors(schedule,result.discountedPrice), []);
      assert.equal(schedule.at(-1)?.cumulativeAmount,result.discountedPrice);
      if (date>ESCROW_CONTROL_DATE) assert.equal(dates.controlDate,date);
    });
  }
}
test("month-end and leap dates preserve purchase-day anchor", () => {
  const {dates} = model("2026-12-31");
  assert.equal(dates.finalDate,"2028-12-31");
  assert.equal(dates.firstPeriodPaymentDates[1],"2027-02-28");
  assert.equal(dates.firstPeriodPaymentDates[2],"2027-03-31");
  assert.equal(model("2028-02-29").dates.finalDate,"2030-02-28");
});
test("50% down has no top-up; all money already paid reduces the final amount", () => {
  const {result}=model("2026-12-20",50,50_000,17_304_000,0);
  assert.equal(result.topUpPayment,0);
  assert.equal(result.finalPayment,7_502_000);
});
test("zero monthly and fractional rubles remain balanced", () => {
  const {schedule,result}=model("2026-12-31",30,0,10_000_000.01,0);
  assert.equal(result.targetEscrow,5_000_000.01);
  assert.equal(schedule.at(-1)?.cumulativeAmount,10_000_000.01);
  assert.deepEqual(scheduleTotalErrors(schedule,result.discountedPrice),[]);
});
test("overpayment is rejected, not hidden by a zero final amount", () => {
  const {schedule,result}=model("2026-12-20",99,150_000,17_304_000,0);
  assert.notEqual(scheduleTotalErrors(schedule,result.discountedPrice).length,0);
});
test("One Page keeps 24-month dates and recalculates both balance and escrow at a new price", () => {
  const {schedule,result}=model("2026-12-20");
  const draft=asDraft(schedule,15);
  const original=calculateOnePage(draft);
  assert.equal(original.isBalanced,true);
  assert.deepEqual(original.payments.map(p=>p.amount),schedule.map(p=>p.amount));
  draft.individualPrice=16_000_000;
  draft.initialPaymentValue=50;
  const repriced=calculateOnePage(draft);
  assert.equal(repriced.isBalanced,true);
  assert.equal(repriced.payments.find(p=>p.type==="top-up")?.amount,0);
  assert.equal(repriced.payments.at(-1)?.date,"2028-12-20");
  assert.equal(repriced.payments.at(-1)?.amount,7_920_000-23*150_000);
  assert.equal(repriced.scheduledTotal,repriced.dealPrice);
  assert.equal(original.dealPrice,result.discountedPrice);
});
