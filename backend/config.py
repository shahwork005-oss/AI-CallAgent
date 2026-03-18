import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    omnidim_api_key: str = os.getenv("OMNIDIM_API_KEY", "")
    omnidim_agent_id: int = int(os.getenv("OMNIDIM_AGENT_ID", "0")) if os.getenv("OMNIDIM_AGENT_ID") else None
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./tuljai.db")

settings = Settings()
