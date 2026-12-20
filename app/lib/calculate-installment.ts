import { calculateDiscount, type DiscountInput } from "./calculate-discount.ts";
import { INSTALLMENT_TERM_MONTHS } from "./build-payment-schedule.ts";

export type InstallmentInput = {
  price: number;
  initialPaymentPercent: number;
  monthlyPayment: number;
  discount: DiscountInput;
  firstPeriodPaymentCount: number;
  secondPeriodPaymentCount?: number;
};

export type InstallmentResult = {
  listPrice: number;
  discountPercent: number;
  discountAmount: number;
  discountedPrice: number;
  initialPaymentPercent: number;
  initialPayment: number;
  monthlyPayment: number;
  firstPeriodPaymentCount: number;
  paymentsBeforeTopUp: number;
  topUpPayment: number;
  targetEscrow: number;
  secondPeriodPaymentCount: number;
  secondPeriodPayments: number;
  finalPayment: number;
};

const cents = (rubles: number) => Math.round(rubles * 100);

// Shared by the standard schedule and One Page re-pricing. All arithmetic
// on payment totals is in integer kopecks, including the 50% threshold.
export function installmentBalances(price: number, initial: number, before: number, after: number, hasTopUp = true) {
  const total = cents(price);
  const target = Math.ceil(total / 2);
  const topUp = hasTopUp ? Math.max(0, target - cents(initial) - cents(before)) : 0;
  return {
    targetEscrow: target / 100,
    topUpPayment: topUp / 100,
    finalPayment: Math.max(0, total - cents(initial) - cents(before) - topUp - cents(after)) / 100,
  };
}

export function calculateInstallment({
  price,
  initialPaymentPercent,
  monthlyPayment,
  discount,
  firstPeriodPaymentCount,
  secondPeriodPaymentCount = Math.max(0, INSTALLMENT_TERM_MONTHS - 1 - firstPeriodPaymentCount),
}: InstallmentInput): InstallmentResult {
  const { discountPercent, discountedPrice: rawDiscountedPrice } = calculateDiscount(
    price,
    discount,
  );
  const discountedPrice = cents(rawDiscountedPrice) / 100;
  const discountAmount = (cents(price) - cents(discountedPrice)) / 100;
  const initialPayment = Math.round(cents(discountedPrice) * initialPaymentPercent / 100) / 100;
  monthlyPayment = cents(monthlyPayment) / 100;
  const paymentsBeforeTopUp = cents(monthlyPayment) * firstPeriodPaymentCount / 100;
  const secondPeriodPayments = cents(monthlyPayment) * secondPeriodPaymentCount / 100;
  const { targetEscrow, topUpPayment, finalPayment } = installmentBalances(
    discountedPrice, initialPayment, paymentsBeforeTopUp, secondPeriodPayments,
  );

  return {
    listPrice: price,
    discountPercent,
    discountAmount,
    discountedPrice,
    initialPaymentPercent,
    initialPayment,
    monthlyPayment,
    firstPeriodPaymentCount,
    paymentsBeforeTopUp,
    topUpPayment,
    targetEscrow,
    secondPeriodPaymentCount,
    secondPeriodPayments,
    finalPayment,
  };
}

