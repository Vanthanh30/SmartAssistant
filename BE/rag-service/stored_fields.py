"""Read existing index manifests while using canonical fields in new RPC data."""
import json


def normalize_manifest(value):
    if isinstance(value, list):
        return [normalize_manifest(item) for item in value]
    if not isinstance(value, dict):
        return value
    aliases = {'owner': 'ma_nguoi_dung', 'course': 'ma_mon_hoc', 'document': 'ma_tai_lieu',
               'chunkId': 'ma_doan_tai_lieu', 'documentId': 'ma_tai_lieu',
               'pageFrom': 'trang_bat_dau', 'pageTo': 'trang_ket_thuc'}
    return {aliases.get(key, key): normalize_manifest(item)
            for key, item in value.items()
            if key not in aliases or aliases[key] not in value}


def decode_manifest(text):
    return normalize_manifest(json.loads(text))
