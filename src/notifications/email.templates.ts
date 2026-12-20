export interface EmailTemplateContent {
  subject: string;
  text: string;
  html: string;
}

export function renderBookingConfirmationEmail(params: {
  customerName: string;
  eventTitle: string;
  eventDate: Date;
  bookingId: string;
  quantity: number;
}): EmailTemplateContent {
  const formattedDate = params.eventDate.toISOString();
  return {
    subject: `Booking Confirmed: ${params.eventTitle}`,
    text: [
      `Hi ${params.customerName},`,
      '',
      `Your booking for "${params.eventTitle}" is confirmed.`,
      `Event Date: ${formattedDate}`,
      `Booking Reference: ${params.bookingId}`,
      `Ticket Quantity: ${params.quantity}`,
    ].join('\n'),
    html: `<p>Hi ${params.customerName},</p>
<p>Your booking for <strong>${params.eventTitle}</strong> is confirmed.</p>
<ul>
  <li><strong>Event Date:</strong> ${formattedDate}</li>
  <li><strong>Booking Reference:</strong> ${params.bookingId}</li>
  <li><strong>Ticket Quantity:</strong> ${params.quantity}</li>
</ul>`,
  };
}

export function renderEventUpdateEmail(params: {
  customerName: string;
  eventTitle: string;
  venue: string;
  startsAt: Date;
  endsAt: Date;
}): EmailTemplateContent {
  const starts = params.startsAt.toISOString();
  const ends = params.endsAt.toISOString();
  return {
    subject: `Event Updated: ${params.eventTitle}`,
    text: [
      `Hi ${params.customerName},`,
      '',
      `An event you booked ("${params.eventTitle}") has been updated.`,
      `Venue: ${params.venue}`,
      `Starts: ${starts}`,
      `Ends: ${ends}`,
    ].join('\n'),
    html: `<p>Hi ${params.customerName},</p>
<p>An event you booked (<strong>${params.eventTitle}</strong>) has been updated.</p>
<ul>
  <li><strong>Venue:</strong> ${params.venue}</li>
  <li><strong>Starts:</strong> ${starts}</li>
  <li><strong>Ends:</strong> ${ends}</li>
</ul>`,
  };
}
