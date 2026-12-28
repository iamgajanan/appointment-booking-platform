import { getManageUrl } from "@/lib/booking/manage-link";
import { sendAppointmentEmail } from "@/lib/notifications/email";
import type { NotificationSettings } from "@/lib/notifications/settings";
import { sendAppointmentSms } from "@/lib/notifications/sms";
import { sendAppointmentWhatsApp, type WhatsAppBusiness } from "@/lib/notifications/whatsapp";

type Message = {
  settings: NotificationSettings;
  business: WhatsAppBusiness;
  appointment: { id: string; start_at: string; end_at: string };
  customer: { name: string; phone?: string | null; email?: string | null };
  /** The service, or the customer's own reason. */
  serviceName: string | null;
  status: string;
  request: Request;
  /** The assistant has just told them in the chat, so only email adds anything. */
  answeredInChat?: boolean;
};

/** Tells a customer about their booking on every channel the business uses. Says which ones worked. Never throws. */
export async function notifyCustomer({ settings, business, appointment, customer, serviceName, status, request, answeredInChat = false }: Message) {
  const wanted = status === "confirmed" ? settings.email_booking_confirmation : settings.email_status_updates;
  const details = { customerName: customer.name, serviceName, startAt: appointment.start_at, status };
  const [email, sms, whatsApp] = await Promise.all([
    wanted && settings.send_email && customer.email
      ? sendAppointmentEmail({ ...details, customerEmail: customer.email, businessName: business.name, endAt: appointment.end_at, timezone: business.timezone, manageUrl: getManageUrl(appointment.id, request) })
      : null,
    wanted && settings.send_sms && !answeredInChat ? sendAppointmentSms({ ...details, business, customerPhone: customer.phone, request }) : false,
    wanted && settings.send_whatsapp && !answeredInChat ? sendAppointmentWhatsApp({ ...details, business, customerPhone: customer.phone, request }) : null,
  ]);
  return { emailSent: email?.sent ?? false, smsSent: sms, whatsAppSent: whatsApp?.sent ?? false };
}
