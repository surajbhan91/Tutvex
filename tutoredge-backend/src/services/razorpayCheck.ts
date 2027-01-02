import crypto from "crypto";
import razorpayService from "./razorpay.service";

/*
 * Confirms that a Razorpay payment is real AND that it paid for the thing being claimed.
 *
 * A valid signature only proves that Razorpay took *some* payment for *some* order of ours. Before
 * this check existed, that was all the verify routes looked at, so the proof of one small payment
 * could be presented for a bigger purchase, or for another person's fee. Here the order and the
 * payment are read back from Razorpay, and the caller then compares what the order was created
 * for (its receipt and notes, which only this server writes) with what is being asked for.
 */

export class PaymentCheckError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type ConfirmedPayment = {
  orderId: string;
  paymentId: string;
  /** What the order was created for, in paise, as set by this server. */
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
};

const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;
const SIGNATURE = /^[a-f0-9]{64}$/;

function signatureMatches(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_SECRET!).update(`${orderId}|${paymentId}`).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export async function confirmPayment(orderId: unknown, paymentId: unknown, signature: unknown): Promise<ConfirmedPayment> {
  if (typeof orderId !== "string" || typeof paymentId !== "string" || typeof signature !== "string" ||
      !ORDER_ID.test(orderId) || !PAYMENT_ID.test(paymentId) || !SIGNATURE.test(signature)) {
    throw new PaymentCheckError("Invalid payment details.");
  }
  if (!signatureMatches(orderId, paymentId, signature)) {
    throw new PaymentCheckError("Payment verification failed.");
  }
  let order: any;
  let payment: any;
  try {
    [order, payment] = await Promise.all([razorpayService.getOrderDetails(orderId), razorpayService.getPaymentDetails(paymentId)]);
  } catch {
    // Not a "no": the money may well have been taken. The app keeps the proof and asks again.
    throw new PaymentCheckError("Could not confirm the payment with Razorpay right now. It will be checked again shortly.", 503);
  }
  const amount = Number(order?.amount);
  if (!order || !payment || payment.order_id !== orderId || !Number.isFinite(amount) || amount <= 0) {
    throw new PaymentCheckError("Payment verification failed.");
  }
  if (Number(payment.amount) !== amount || payment.currency !== "INR" || !["captured", "authorized"].includes(payment.status)) {
    throw new PaymentCheckError("This payment was not completed.");
  }
  const notes: Record<string, string> = {};
  if (order.notes && typeof order.notes === "object" && !Array.isArray(order.notes)) {
    for (const [key, value] of Object.entries(order.notes)) notes[key] = String(value);
  }
  return { orderId, paymentId, amountPaise: amount, receipt: String(order.receipt || ""), notes };
}
