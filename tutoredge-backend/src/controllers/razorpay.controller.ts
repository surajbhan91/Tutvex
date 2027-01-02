import { FastifyRequest, FastifyReply } from "fastify";
import crypto from "crypto";
import razorpay from "../services/razorpay.service";
import { createMonthlyPayment } from "../services/payment.service";
import Payment from "../models/Payment"; // ✅ exact filename
import { Types } from "mongoose";
import { confirmPayment, PaymentCheckError } from "../services/razorpayCheck";

/* ======================================================
   1️⃣ CREATE RAZORPAY ORDER
====================================================== */
export const createRazorpayOrder = async (
  req: FastifyRequest,
  reply: FastifyReply
) => {
  try {
    const parentId = (req.user as any).id;
    const { paymentId } = req.body as any;

    if (!paymentId) {
      return reply.status(400).send({
        success: false,
        message: "paymentId is required",
      });
    }

    const payment = await Payment.findById(paymentId);

    if (!payment) {
      return reply.status(400).send({
        success: false,
        message: "Invalid payment",
      });
    }

    if (payment.parent.toString() !== parentId) {
      throw new Error("Unauthorized");
    }

    // Paying twice for the same month must not be possible.
    if (payment.status === "paid") {
      return reply.status(409).send({ success: false, message: "This fee is already paid." });
    }

  const order = await razorpay.getInstance().orders.create({
  amount: Math.round(payment.amount * 100),
  currency: "INR",
  receipt: String(payment._id), // ✅ FIXED (Type-safe)
});

    return reply.send({
      success: true,
      data: {
        order: {
          id: order.id,
          amount: order.amount,
        },
        key: process.env.RAZORPAY_KEY,
      },
    });
  } catch (err: any) {
    return reply.status(400).send({
      success: false,
      message: err.message,
    });
  }
};

/* ======================================================
   2️⃣ VERIFY RAZORPAY PAYMENT
====================================================== */
export const verifyRazorpayPayment = async (
  req: FastifyRequest,
  reply: FastifyReply
) => {
  try {
    const parentId = (req.user as any).id;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentId } = (req.body || {}) as any;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !paymentId || !Types.ObjectId.isValid(String(paymentId))) {
      return reply.status(400).send({ success: false, message: "Invalid payment payload" });
    }

    const fee = await Payment.findOne({ _id: paymentId, parent: parentId });
    if (!fee) {
      return reply.status(404).send({ success: false, message: "Payment not found" });
    }

    // The Razorpay payment must be real and must be the one made for THIS fee: the order's receipt
    // is the fee's id and its amount is the fee's amount, both written by this server.
    const paid = await confirmPayment(razorpay_order_id, razorpay_payment_id, razorpay_signature);
    if (paid.receipt !== String(fee._id) || paid.amountPaise !== Math.round(fee.amount * 100)) {
      return reply.status(400).send({ success: false, message: "This payment was not made for this fee." });
    }

    // Asking again after it is already recorded is a success, not an error (the app retries when
    // it never heard the first answer).
    const payment =
      fee.status === "paid"
        ? fee
        : (await Payment.findOneAndUpdate({ _id: fee._id, parent: parentId, status: "pending" }, { status: "paid" }, { new: true })) || fee;

    return reply.send({ success: true, message: "Payment verified & updated", data: payment });
  } catch (err: any) {
    if (err instanceof PaymentCheckError) {
      return reply.status(err.status).send({ success: false, message: err.message });
    }
    req.log.error({ err }, "fee payment verification failed");
    return reply.status(500).send({ success: false, message: "Could not verify the payment." });
  }
};
