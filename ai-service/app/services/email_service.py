import asyncio
import smtplib
from email.message import EmailMessage

from app.config.settings import settings
from app.utils.security import ApiError


def _send_smtp_sync(to_email: str, full_name: str, reset_url: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = "Reset Your AI Mock Interview System Password"
    msg["From"] = settings.email_from
    msg["To"] = to_email
    msg.set_content(
        f"Hello {full_name or 'Candidate'},\n\n"
        f"Reset your password using this link (expires in 30 minutes):\n{reset_url}\n"
    )
    msg.add_alternative(
        f"""
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto;">
          <h2>Password Reset Request</h2>
          <p>Hello {full_name or 'Candidate'},</p>
          <p>We received a request to reset your password for the AI Mock Interview System.</p>
          <p><a href="{reset_url}" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px;">Reset Password</a></p>
          <p>This link will expire in 30 minutes. If you did not request this, you can safely ignore this email.</p>
        </div>
        """,
        subtype="html",
    )

    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.login(settings.smtp_user, settings.smtp_pass)
            server.send_message(msg)
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            server.login(settings.smtp_user, settings.smtp_pass)
            server.send_message(msg)


async def send_password_reset_email(to_email: str, full_name: str, reset_url: str) -> None:
    if not (settings.smtp_host.strip() and settings.smtp_user.strip() and settings.smtp_pass.strip()):
        raise ApiError(
            "Email service (SMTP_HOST, SMTP_USER, SMTP_PASS) is not configured. "
            "Configure SMTP credentials in ai-service/.env to send password reset emails.",
            503,
            "EMAIL_SERVICE_UNCONFIGURED",
        )
    await asyncio.to_thread(_send_smtp_sync, to_email, full_name, reset_url)
