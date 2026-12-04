import asyncio
import json
import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT.parent / ".env")
load_dotenv(ROOT / ".env", override=True)
STORAGE = ROOT / "storage"
DATA = Path(os.getenv("BPJS_DATA_DIR", str(ROOT.parent / "data" / "bpjs")))
PROFILE = "UC001-v1"
PROVIDER_TIMEOUT = 20
RUN_TIMEOUT = 90


class ProviderError(Exception):
    pass


@dataclass(frozen=True)
class Provider:
    name: str
    base: str
    model: str
    key: str

    @classmethod
    def from_env(cls, prefix, name):
        return cls(name, os.getenv(f"{prefix}_BASE_URL", "").rstrip("/"),
                   os.getenv(f"{prefix}_MODEL", ""), os.getenv(f"{prefix}_API_KEY", ""))

    @property
    def configured(self):
        return bool(self.base and self.model)

    @property
    def api_root(self):
        if self.base.endswith("/chat/completions"):
            return self.base.removesuffix("/chat/completions")
        return self.base if urlparse(self.base).path else f"{self.base}/v1"

    @property
    def headers(self):
        hdrs = {"Authorization": f"Bearer {self.key}"} if self.key else {}
        if "opencode.ai" in self.base:
            hdrs["x-opencode-session"] = "bpjs-claim-verifier-demo"
            hdrs["x-opencode-client"] = "bpjs-demo"
        return hdrs

    @property
    def host(self):
        host = urlparse(self.base).hostname or ""
        if host == "openrouter.ai":
            return "openrouter"
        if host == "opencode.ai":
            return "opencode-go"
        return host

    async def reachable(self):
        if not self.configured:
            return False
        try:
            async with asyncio.timeout(2), httpx.AsyncClient() as client:
                response = await client.get(f"{self.api_root}/models", headers=self.headers)
            return response.is_success
        except (httpx.HTTPError, TimeoutError):
            return False

    async def complete(self, client, system, user, *, max_tokens=1300):
        if not self.configured:
            raise ProviderError(f"{self.name}: konfigurasi belum tersedia")
        try:
            async with asyncio.timeout(PROVIDER_TIMEOUT):
                response = await client.post(
                    f"{self.api_root}/chat/completions", headers=self.headers, timeout=PROVIDER_TIMEOUT,
                    json={
                        "model": self.model, "temperature": 0, "max_tokens": max_tokens,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "system", "content": system},
                                     {"role": "user", "content": user}],
                    },
                )
                response.raise_for_status()
                raw = response.json()["choices"][0]["message"]["content"].strip()
                if raw.startswith("```"):
                    raw = raw.split("\n", 1)[1].rsplit("```", 1)[0].strip()
                result = json.loads(raw)
                if not isinstance(result, dict):
                    raise ValueError("expected JSON object")
                return result
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"{self.name}: HTTP {exc.response.status_code}") from None
        except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, IndexError) as exc:
            raise ProviderError(f"{self.name}: {type(exc).__name__}") from None

    async def complete_text(self, client, user, *, system=None, max_tokens=2048, timeout=30):
        if not self.configured:
            raise ProviderError(f"{self.name}: konfigurasi belum tersedia")
        messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": user}]
        try:
            async with asyncio.timeout(timeout):
                response = await client.post(
                    f"{self.api_root}/chat/completions", headers=self.headers, timeout=timeout,
                    json={"model": self.model, "temperature": 0, "max_tokens": max_tokens, "messages": messages},
                )
                response.raise_for_status()
                text = response.json()["choices"][0]["message"]["content"]
                if not isinstance(text, str) or not text.strip():
                    raise ValueError("empty OCR text")
                return text.strip()
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"{self.name}: HTTP {exc.response.status_code}") from None
        except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, IndexError) as exc:
            raise ProviderError(f"{self.name}: {type(exc).__name__}") from None


def _opencode_fallback(prefix, name):
    p = Provider.from_env(prefix, name)
    if not p.key and os.getenv("opencode_key"):
        return Provider(name, p.base or "https://opencode.ai/inference/go/openai/v1",
                        p.model or "minimax-m3.1-flash", os.getenv("opencode_key", ""))
    return p


LLM = _opencode_fallback("LLM", "LLM")
VLM = _opencode_fallback("VLM", "VLM")
XIAOMI = Provider.from_env("XIAOMI_OCR", "Xiaomi OCR 0")
