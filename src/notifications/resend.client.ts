import { Resend } from 'resend';
import { z } from 'zod';
import { Env } from '../config/env.js';

export interface EmailSendRequest {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}

export interface EmailSender {
  send(req: EmailSendRequest): Promise<{ providerMessageId: string }>;
}

const emailValidator = z.string().email();

export function createResendEmailSender(env: Env): EmailSender {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new Error('RESEND_API_KEY and EMAIL_FROM are required to send emails');
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const from = env.EMAIL_FROM;

  return {
    async send(req: EmailSendRequest): Promise<{ providerMessageId: string }> {
      const parsedEmail = emailValidator.safeParse(req.to);
      if (!parsedEmail.success) {
        throw new Error(`Invalid recipient email address: ${req.to}`);
      }

      const { data, error } = await resend.emails.send(
        {
          from,
          to: req.to,
          subject: req.subject,
          text: req.text,
          html: req.html,
        },
        { idempotencyKey: req.idempotencyKey }
      );

      if (error || !data?.id) {
        throw new Error(error?.message || 'Resend failed to accept email');
      }

      return { providerMessageId: data.id };
    },
  };
}
