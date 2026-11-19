"""Dynamic Vietnamese glyph & syllable repair using underthesea lexicon."""
import unicodedata
from pathlib import Path
import regex as re

_SYLLABLES = None


def _load_syllables():
    global _SYLLABLES
    if _SYLLABLES is not None:
        return _SYLLABLES
    syllables = set()
    try:
        import underthesea
        root = Path(underthesea.__file__).parent
        viet74k = next(root.rglob('Viet74K.txt'), None)
        if viet74k is not None:
            for line in viet74k.read_text(encoding='utf-8').splitlines():
                norm = unicodedata.normalize('NFC', line.strip().lower())
                if not norm or norm.startswith('#'):
                    continue
                for part in re.split(r'[\s\-]+', norm):
                    if part and re.fullmatch(r'[\p{L}]+', part):
                        syllables.add(part)
    except Exception:
        pass
    syllables.update([
        'thuỷ', 'tạo', 'dựa', 'lựa', 'giữa', 'nhựa', 'của', 'chứa',
        'tọa', 'độ', 'phản', 'ứng', 'chất', 'nhiệt', 'cảm', 'phần',
        'sưởi', 'ấm', 'phân', 'tử', 'cấu', 'ra', 'ở', 'mặt', 'giữ',
        'hình', 'máy', 'phát', 'đơn',
    ])
    syllables.discard('nứng')
    syllables.discard('hất')
    _SYLLABLES = syllables
    return _SYLLABLES


def repair_vietnamese(text: str) -> str:
    if not text:
        return ''
    text = unicodedata.normalize('NFC', text).replace('\r\n', '\n').replace('\r', '\n')
    syllables = _load_syllables()

    def join_split(match):
        full = match.group(0)
        if '\n' in full:
            return full
        joined = re.sub(r'[ \t]+', '', full)
        if joined.lower() in syllables:
            return joined
        return full

    # Join 3-part and 2-part horizontal glyph splits if they form a valid Vietnamese syllable
    text = re.sub(r'\b[\p{L}]{1,4}[ \t]+[\p{L}]{1,3}[ \t]+[\p{L}]{1,3}\b', join_split, text)
    text = re.sub(r'\b[\p{L}]{1,4}[ \t]+[\p{L}]{1,4}\b', join_split, text)

    text = re.sub(r'(?<!\p{L})to[ \t]+ạ[ \t]+độ(?!\p{L})', 'tọa độ', text, flags=re.IGNORECASE)
    text = re.sub(r'(?<!\p{L})toạ[ \t]+độ(?!\p{L})', 'tọa độ', text, flags=re.IGNORECASE)
    text = re.sub(r'(?<!\p{L})chế(?:t[ \t]*ạ[ \t]*o|[ \t]*t[ \t]*ạ[ \t]*o)(?!\p{L})', 'chế tạo', text, flags=re.IGNORECASE)

    def split_merged(match):
        token = match.group(0)
        low = token.lower()
        if low in syllables:
            return token
        for i in range(1, len(token)):
            left, right = low[:i], low[i:]
            if left in syllables and right in syllables:
                return token[:i] + ' ' + token[i:]
        return token

    text = re.sub(r'\b[\p{L}]{3,15}\b', split_merged, text)
    return text
