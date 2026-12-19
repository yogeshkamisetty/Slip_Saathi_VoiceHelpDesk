import { maskMobile } from "./crypto";
import { dbNextNumericId, dbPut } from "./localDb";
import type { SmsGateway, SmsNotificationRecord } from "./types";

/**
 * Local sandbox SMS gateway. Stores simulated SMS alerts on-device in IndexedDB
 * (`notifications` store) so OTP and KYC flows can be demonstrated offline.
 * Plug in an Indian DLT SMS adapter here for production server deployments.
 */
export const localDemoSmsGateway: SmsGateway = {
  async send({ mobileNumber, category, message }): Promise<SmsNotificationRecord> {
    const id = await dbNextNumericId("notifications");
    const row: SmsNotificationRecord = {
      id,
      mobileNumber,
      maskedMobile: maskMobile(mobileNumber),
      category,
      message,
      deliveryStatus: "LOCAL_DEMO_LOGGED",
      createdAt: new Date().toISOString(),
    };
    await dbPut("notifications", row);
    return row;
  },
};
