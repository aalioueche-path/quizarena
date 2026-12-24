import os

os.environ["JWT_SECRET"] = "t" * 32
os.environ.setdefault("TEST_DATABASE_URL", "sqlite:///./test.db")
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
