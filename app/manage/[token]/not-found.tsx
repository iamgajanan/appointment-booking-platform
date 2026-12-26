import { StatusPage } from "@/components/status-page";

export default function ManageAppointmentNotFound() {
  return (
    <StatusPage
      title="Appointment not found"
      message="This link isn't valid. Open the link in your latest email again, or contact the business."
    />
  );
}
