import type { InstallmentResult } from "./calculate-installment";

export const ESCROW_CONTROL_DATE = "2027-06-30";

export type PaymentScheduleItem = {
  id: string;
  date: string;
  type: "initial" | "regular-first" | "top-up" | "regular-second" | "final";
  label: string;
  amount: number;
  cumulativeAmount: number;
};

export const INSTALLMENT_TERM_MONTHS = 24;

export function addMonthsIso(dateString: string, months: number) {
  const source = new Date(`${dateString}T00:00:00Z`);
  const targetYear = source.getUTCFullYear();
  const targetMonth = source.getUTCMonth() + months;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const targetDay = Math.min(source.getUTCDate(), lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, targetMonth, targetDay))
    .toISOString()
    .slice(0, 10);
}

export function getInstallmentDates(transactionDate: string) {
  const finalDate = addMonthsIso(transactionDate, INSTALLMENT_TERM_MONTHS);
  // A new deal after the deadline must reach 50% on signing, never backdate a payment.
  const controlDate = transactionDate > ESCROW_CONTROL_DATE
    ? transactionDate
    : finalDate < ESCROW_CONTROL_DATE ? finalDate : ESCROW_CONTROL_DATE;
  const regularDates = Array.from({ length: INSTALLMENT_TERM_MONTHS - 1 },
    (_, index) => addMonthsIso(transactionDate, index + 1));
  return {
    controlDate, finalDate,
    firstPeriodPaymentDates: regularDates.filter(date => date <= controlDate),
    secondPeriodPaymentDates: regularDates.filter(date => date > controlDate),
  };
}

export function getFirstPeriodPaymentDates(transactionDate: string) {
  return getInstallmentDates(transactionDate).firstPeriodPaymentDates;
}

export function buildPaymentSchedule(
  transactionDate: string,
  installment: InstallmentResult,
  firstPeriodPaymentDates: string[],
): PaymentScheduleItem[] {
  const { controlDate, finalDate, secondPeriodPaymentDates } = getInstallmentDates(transactionDate);
  let cumulativeAmount = 0;
  const schedule: PaymentScheduleItem[] = [];

  const addPayment = (
    id: string,
    date: string,
    type: PaymentScheduleItem["type"],
    label: string,
    amount: number,
  ) => {
    cumulativeAmount = Math.round((cumulativeAmount + amount) * 100) / 100;
    schedule.push({ id, date, type, label, amount, cumulativeAmount });
  };

  addPayment(
    "initial",
    transactionDate,
    "initial",
    "Первоначальный взнос",
    installment.initialPayment,
  );

  firstPeriodPaymentDates.forEach((paymentDate, index) => {
    addPayment(
      `first-${index + 1}`,
      paymentDate,
      "regular-first",
      `Регулярный платёж ${index + 1}/${firstPeriodPaymentDates.length}`,
      installment.monthlyPayment,
    );
  });

  addPayment(
    "top-up",
    controlDate,
    "top-up",
    transactionDate > ESCROW_CONTROL_DATE ? "Довнос до 50% при сделке" : "Контрольный довнос до 50%",
    installment.topUpPayment,
  );

  secondPeriodPaymentDates.forEach((paymentDate, index) => {
    addPayment(
      `second-${index + 1}`,
      paymentDate,
      "regular-second",
      `Регулярный платёж второго периода ${index + 1}/${secondPeriodPaymentDates.length}`,
      installment.monthlyPayment,
    );
  });

  addPayment(
    "final",
    finalDate,
    "final",
    "Финальный платёж",
    installment.finalPayment,
  );

  return schedule;
}

