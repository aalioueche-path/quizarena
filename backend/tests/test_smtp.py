import logging
import smtplib
import ssl

from app import core


def _set_smtp_env(monkeypatch, **overrides):
    defaults = {
        "SMTP_HOST": "smtp.gmail.com",
        "SMTP_PORT": "587",
        "SMTP_USER": "sender@gmail.com",
        "SMTP_PASSWORD": "abcdefghijklmnop",
        "SMTP_FROM": "sender@gmail.com",
        "SMTP_USE_TLS": "true",
        "SMTP_USE_SSL": "false",
        "SMTP_TIMEOUT_SECONDS": "15",
    }
    defaults.update(overrides)
    for key, value in defaults.items():
        monkeypatch.setenv(key, value)


def test_port_587_uses_smtp_starttls_sequence(monkeypatch):
    _set_smtp_env(monkeypatch)
    events = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            events.append(("connect", host, port, timeout))
            self.esmtp_features = {"auth": "LOGIN PLAIN"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            events.append(("ehlo",))
            return 250, b"ok"

        def starttls(self, context=None):
            assert isinstance(context, ssl.SSLContext)
            events.append(("starttls",))
            return 220, b"ready"

        def auth(self, mechanism, authobject):
            events.append(("auth", mechanism))
            assert authobject() == "\0sender@gmail.com\0abcdefghijklmnop"
            return 235, b"ok"

        def login(self, user, password):
            events.append(("login",))

        def send_message(self, msg):
            events.append(("send", msg["To"], msg["From"]))

    class FailSSL:
        def __init__(self, *args, **kwargs):
            raise AssertionError("SMTP_SSL must not be used on port 587")

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", FailSSL)

    ok = core.send_email("student@example.com", "Verify", "text", "<p>html</p>")
    assert ok is True
    assert events == [
        ("connect", "smtp.gmail.com", 587, 15),
        ("ehlo",),
        ("starttls",),
        ("ehlo",),
        ("auth", "PLAIN"),
        ("send", "student@example.com", "sender@gmail.com"),
    ]


def test_port_465_uses_smtp_ssl_with_default_context(monkeypatch):
    _set_smtp_env(
        monkeypatch,
        SMTP_PORT="465",
        SMTP_USE_SSL="true",
        SMTP_USE_TLS="false",
    )
    used_ssl = {}

    class FakeSMTPSSL:
        def __init__(self, host, port, timeout=None, context=None):
            used_ssl["host"] = host
            used_ssl["port"] = port
            used_ssl["timeout"] = timeout
            used_ssl["context"] = context
            self.esmtp_features = {"auth": "PLAIN"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return 250, b"ok"

        def auth(self, mechanism, authobject):
            return 235, b"ok"

        def send_message(self, msg):
            used_ssl["sent"] = True

    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTPSSL)
    assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is True
    assert used_ssl["port"] == 465
    assert used_ssl["timeout"] == 15
    assert isinstance(used_ssl["context"], ssl.SSLContext)
    assert used_ssl["sent"] is True


def test_conflicting_tls_settings_rejected(monkeypatch, caplog):
    _set_smtp_env(monkeypatch, SMTP_USE_SSL="true", SMTP_USE_TLS="true")
    with caplog.at_level(logging.ERROR, logger="quizarena"):
        assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is False
    assert "cannot both be true" in caplog.text.lower()

    caplog.clear()
    _set_smtp_env(
        monkeypatch,
        SMTP_PORT="587",
        SMTP_USE_SSL="true",
        SMTP_USE_TLS="false",
    )
    with caplog.at_level(logging.ERROR, logger="quizarena"):
        assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is False
    assert "requires starttls" in caplog.text.lower()


def test_auth_failure_logs_stage_and_code_without_secrets(monkeypatch, caplog):
    secret_pw = "supersecret-pw!!"
    _set_smtp_env(monkeypatch, SMTP_PASSWORD=secret_pw)

    class BadAuthSMTP:
        def __init__(self, *args, **kwargs):
            self.esmtp_features = {"auth": "PLAIN LOGIN"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return 250, b"ok"

        def starttls(self, context=None):
            return 220, b"ready"

        def auth(self, mechanism, authobject):
            raise smtplib.SMTPAuthenticationError(535, b"5.7.8 BadCredentials")

    monkeypatch.setattr(smtplib, "SMTP", BadAuthSMTP)
    with caplog.at_level(logging.WARNING, logger="quizarena"):
        assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is False
    assert "stage=authentication" in caplog.text
    assert "code=535" in caplog.text
    assert secret_pw not in caplog.text
    assert "sender@gmail.com" not in caplog.text


def test_stage_diagnostic_for_starttls_and_sending_failures(monkeypatch, caplog):
    _set_smtp_env(monkeypatch)

    class FailStartTLS:
        def __init__(self, *args, **kwargs):
            self.esmtp_features = {}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return 250, b"ok"

        def starttls(self, context=None):
            raise smtplib.SMTPServerDisconnected("closed")

    monkeypatch.setattr(smtplib, "SMTP", FailStartTLS)
    with caplog.at_level(logging.ERROR, logger="quizarena"):
        assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is False
    assert "stage=STARTTLS" in caplog.text

    caplog.clear()

    class FailSend:
        def __init__(self, *args, **kwargs):
            self.esmtp_features = {"auth": "PLAIN"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return 250, b"ok"

        def starttls(self, context=None):
            return 220, b"ready"

        def auth(self, mechanism, authobject):
            return 235, b"ok"

        def send_message(self, msg):
            raise smtplib.SMTPException("send failed")

    monkeypatch.setattr(smtplib, "SMTP", FailSend)
    with caplog.at_level(logging.ERROR, logger="quizarena"):
        assert core.send_email("u@example.com", "Test", "t", "<p>h</p>") is False
    assert "stage=sending" in caplog.text


def test_env_path_points_to_backend_dotenv():
    assert core.ENV_PATH.name == ".env"
    assert core.ENV_PATH.parent.name == "backend"
