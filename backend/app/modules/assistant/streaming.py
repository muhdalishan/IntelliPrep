"""Reading one text field out of a JSON answer while the AI is still writing it.

Nova's answer is JSON ({"reply": "...", "speech": "...", "actions": [...], ...}). To show the
reply as it's written, `FieldReader` is fed the JSON text piece by piece and returns the new
characters of the chosen string field each time, with JSON escapes decoded. Pieces can split
anywhere, even in the middle of an escape such as \\n or \\u00e9.
"""

import json

_SIMPLE_ESCAPES = {
    '"': '"',
    "\\": "\\",
    "/": "/",
    "b": "\b",
    "f": "\f",
    "n": "\n",
    "r": "\r",
    "t": "\t",
}


class FieldReader:
    def __init__(self, field: str) -> None:
        self._key = json.dumps(field)  # '"reply"'
        self._buffer = ""
        self._pos = 0  # how far the buffer has been read
        self._state = "key"  # key -> colon -> open -> value -> done
        self.done = False

    def feed(self, piece: str) -> str:
        """Adds a piece of JSON text; returns the field's newly decoded characters (maybe '')."""
        self._buffer += piece
        out: list[str] = []
        while not self.done:
            if self._state == "key":
                found = self._buffer.find(self._key, self._pos)
                if found < 0:
                    # Keep the tail: the key may be split across pieces.
                    self._pos = max(self._pos, len(self._buffer) - len(self._key))
                    break
                self._pos = found + len(self._key)
                self._state = "colon"
            elif self._state in ("colon", "open"):
                while self._pos < len(self._buffer) and self._buffer[self._pos].isspace():
                    self._pos += 1
                if self._pos >= len(self._buffer):
                    break
                char = self._buffer[self._pos]
                expected = ":" if self._state == "colon" else '"'
                if char != expected:  # not the field after all (e.g. "reply" as a value)
                    self._state = "key"
                    continue
                self._pos += 1
                self._state = "open" if self._state == "colon" else "value"
            else:  # value
                if self._pos >= len(self._buffer):
                    break
                char = self._buffer[self._pos]
                if char == '"':
                    self.done = True
                    break
                if char != "\\":
                    out.append(char)
                    self._pos += 1
                    continue
                if self._pos + 1 >= len(self._buffer):
                    break  # wait for the rest of the escape
                code = self._buffer[self._pos + 1]
                if code in _SIMPLE_ESCAPES:
                    out.append(_SIMPLE_ESCAPES[code])
                    self._pos += 2
                elif code == "u":
                    if self._pos + 6 > len(self._buffer):
                        break
                    value = int(self._buffer[self._pos + 2 : self._pos + 6], 16)
                    # A surrogate pair (emoji) needs the second half before it can be shown.
                    if 0xD800 <= value < 0xDC00:
                        if self._pos + 12 > len(self._buffer):
                            break
                        low = int(self._buffer[self._pos + 8 : self._pos + 12], 16)
                        out.append(chr(0x10000 + ((value - 0xD800) << 10) + (low - 0xDC00)))
                        self._pos += 12
                    else:
                        out.append(chr(value))
                        self._pos += 6
                else:  # not valid JSON; show it as written
                    out.append(code)
                    self._pos += 2
        return "".join(out)
