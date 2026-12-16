import nodemailer from "nodemailer";
import { config } from "./config.js";

const transport = config.smtp
  ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined })
  : null;

/** Sends an email through SMTP when configured; otherwise prints it to the server log (development). */
/** Messages sent while NODE_ENV=test, for assertions in the test suite. */
export const testOutbox: { to: string; subject: string; text: string }[] = [];

export async function sendMail(to: string, subject: string, text: string) {
  if (process.env.NODE_ENV === "test") {
    testOutbox.push({ to, subject, text });
    return;
  }
  if (!transport) {
    console.log(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: config.smtp!.from, to, subject, text });
}
