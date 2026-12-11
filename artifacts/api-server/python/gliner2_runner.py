import json
import os
import sys
from contextlib import redirect_stdout

from gliner2 import GLiNER2

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


def normalize_result(result):
    if isinstance(result, dict):
        if isinstance(result.get("entities"), dict):
            items = []
            for label, values in result["entities"].items():
                for value in values or []:
                    if isinstance(value, dict):
                        items.append({**value, "label": value.get("label") or label})
                    else:
                        items.append({"text": str(value), "label": label})
            return items
        if isinstance(result.get("entities"), list):
            return result["entities"]
    if isinstance(result, list):
        return result
    return []


def main():
    payload = json.loads(sys.stdin.read() or "{}")
    text = str(payload.get("text") or "")
    labels = [str(label) for label in payload.get("labels") or [] if str(label).strip()]
    model_name = str(payload.get("model") or os.environ.get("XANANODE_GLINER2_MODEL") or "fastino/gliner2-base-v1")
    threshold = float(payload.get("threshold") or os.environ.get("XANANODE_GLINER2_THRESHOLD") or 0.45)

    if not text.strip() or not labels:
        print(json.dumps({"entities": []}))
        return

    with redirect_stdout(sys.stderr):
        extractor = GLiNER2.from_pretrained(model_name)
        schema = extractor.create_schema().entities(labels)
        relation_types = payload.get("relation_types") or []
        if relation_types:
            schema.relations(relation_types)
        raw = extractor.extract(text, schema, threshold=threshold, include_confidence=True, include_spans=True)
    entities = []
    search_from = 0

    for item in normalize_result(raw):
        span_text = str(item.get("text") or item.get("span") or item.get("entity") or "").strip()
        label = str(item.get("label") or item.get("type") or "").strip()
        score = item.get("score", item.get("confidence"))
        try:
            confidence = float(score)
        except (TypeError, ValueError):
            continue
        if not span_text or not label or confidence < threshold:
            continue

        start = item.get("start", item.get("start_char"))
        end = item.get("end", item.get("end_char"))
        if not isinstance(start, int) or not isinstance(end, int):
            found = text.find(span_text, search_from)
            if found < 0:
                found = text.find(span_text)
            if found >= 0:
                start = found
                end = found + len(span_text)
                search_from = end
            else:
                start = None
                end = None

        entities.append({
            "text": span_text,
            "label": label,
            "start": len(text[:start].encode("utf-16-le")) // 2 if start is not None else None,
            "end": len(text[:end].encode("utf-16-le")) // 2 if end is not None else None,
            "confidence": confidence,
        })

    relations = []
    for relation_type, pairs in raw.get("relation_extraction", {}).items():
        for pair in pairs:
            if not isinstance(pair, dict):
                continue
            endpoints = []
            for name in ("head", "tail"):
                endpoint = pair.get(name)
                if not isinstance(endpoint, dict):
                    break
                start, end = endpoint.get("start"), endpoint.get("end")
                value = endpoint.get("text", "")
                confidence = endpoint.get("confidence")
                if not isinstance(start, int) or not isinstance(end, int) or text[start:end] != value or not isinstance(confidence, (int, float)):
                    break
                endpoints.append(dict(text=value, confidence=confidence,
                    start=len(text[:start].encode("utf-16-le"))//2,
                    end=len(text[:end].encode("utf-16-le"))//2))
            if len(endpoints) == 2:
                relations.append(dict(type=relation_type, head=endpoints[0], tail=endpoints[1]))
    print(json.dumps({"model": model_name, "offset_unit": "UTF-16 code units", "entities": entities, "relations": relations}, ensure_ascii=False))


if __name__ == "__main__":
    main()
