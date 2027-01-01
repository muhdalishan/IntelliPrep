"""Recognising pictures and lecture recordings by their content, not their name."""

AUDIO_SUFFIXES = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
}


def audio_type(data: bytes, filename: str) -> str | None:
    """The recording's MIME type, or None if the bytes don't look like audio we can transcribe."""
    head = data[:16]
    name = filename.lower()
    frame_sync = len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0
    if head.startswith(b"ID3") or (frame_sync and (head[1] >> 1) & 0x03 == 0b01):
        return "audio/mpeg"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        return "audio/wav"
    if head.startswith(b"OggS"):
        return "audio/ogg"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if head[4:8] == b"ftyp":  # MP4 family: only when named as audio or a recording
        return AUDIO_SUFFIXES.get(name[name.rfind(".") :]) if "." in name else None
    return None


def image_type(data: bytes) -> str | None:
    """The image's MIME type from its first bytes, or None if it isn't a supported image."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None
