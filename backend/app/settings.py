"""Runtime settings, read from environment variables (or a local .env file).

Scoring thresholds will NOT live here; they go in app/config.py (week 2).
This file is only for deployment-level settings.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Dev-only default credentials. Real deployments must override this.
    database_url: str = "postgresql+psycopg://vitals:vitals@localhost:5432/vitals"
    # Protects the API from one giant request.
    max_batch_size: int = 500


settings = Settings()
